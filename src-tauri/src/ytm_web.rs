//! Embedded official YouTube Music Web App hosted in an isolated Windows WebView2 child view.
//! Uses Microsoft Edge's native WebView2 engine directly (zero User-Agent spoofing),
//! so Google Account sign-in works seamlessly inside Pulse.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, Webview, WebviewBuilder,
    WebviewUrl,
};
use tauri_plugin_opener::OpenerExt;
use url::Url;

const YTM_LABEL: &str = "webapp-youtube-music";
const YTM_HOME: &str = "https://music.youtube.com/";

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Bounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmWebState {
    pub open: bool,
    pub visible: bool,
    pub playing: bool,
    pub muted: bool,
    pub signed_in: bool,
    pub url: String,
    pub can_go_back: bool,
    pub can_go_forward: bool,
}

impl Default for YtmWebState {
    fn default() -> Self {
        Self {
            open: false,
            visible: false,
            playing: false,
            muted: false,
            signed_in: false,
            url: YTM_HOME.to_string(),
            can_go_back: false,
            can_go_forward: false,
        }
    }
}

pub fn navigation_allowed(url: &Url) -> bool {
    if matches!(url.scheme(), "about" | "blob" | "data") {
        return true;
    }
    if url.scheme() != "https" {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let host = host.to_ascii_lowercase();
    let allowed = [
        "youtube.com",
        "google.com",
        "gstatic.com",
        "googleapis.com",
        "googleusercontent.com",
        "youtube-nocookie.com",
        "ytimg.com",
    ];
    if allowed.iter().any(|d| host == *d || host.ends_with(&format!(".{d}"))) {
        return true;
    }
    is_google_country_domain(&host)
}

fn is_google_country_domain(host: &str) -> bool {
    let labels: Vec<&str> = host.split('.').collect();
    let Some(i) = labels.iter().position(|l| *l == "google") else {
        return false;
    };
    match &labels[i + 1..] {
        [cc] => cc.len() == 2,
        ["com" | "co", cc] => cc.len() == 2,
        _ => false,
    }
}

pub struct YtmWebManager {
    app: AppHandle,
    state: Mutex<YtmWebState>,
    profile_dir: PathBuf,
}

impl YtmWebManager {
    pub fn new(app: AppHandle, data_root: PathBuf) -> Arc<Self> {
        let profile_dir = data_root.join("webapps").join("youtube-music");
        Arc::new(Self {
            app,
            state: Mutex::new(YtmWebState::default()),
            profile_dir,
        })
    }

    pub fn snapshot(&self) -> YtmWebState {
        self.state.lock().unwrap().clone()
    }

    fn update(&self, f: impl FnOnce(&mut YtmWebState)) -> YtmWebState {
        let st = {
            let mut s = self.state.lock().unwrap();
            f(&mut s);
            s.clone()
        };
        let _ = self.app.emit("ytmWeb://state", &st);
        st
    }

    fn webview(&self) -> Option<Webview> {
        self.app.get_webview(YTM_LABEL)
    }

    pub fn show(self: &Arc<Self>, bounds: Bounds, open_sign_in: bool) -> Result<YtmWebState, String> {
        let pos = LogicalPosition::new(bounds.x.max(0.0), bounds.y.max(0.0));
        let size = LogicalSize::new(bounds.width.max(1.0), bounds.height.max(1.0));

        if let Some(wv) = self.webview() {
            wv.set_bounds(Rect {
                position: pos.into(),
                size: size.into(),
            })
            .map_err(|e| e.to_string())?;
            wv.show().map_err(|e| e.to_string())?;
            if self.snapshot().muted {
                self.set_muted(false);
            }
            if open_sign_in {
                let _ = wv.navigate(
                    "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F"
                        .parse()
                        .unwrap(),
                );
            }
            return Ok(self.update(|s| s.visible = true));
        }

        let main = self.app.get_window("main").ok_or("main window not found")?;
        let nav_app = self.app.clone();
        let popup_app = self.app.clone();
        let me_load = self.clone();

        let start_url: Url = if open_sign_in {
            "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F"
                .parse()
                .unwrap()
        } else {
            YTM_HOME.parse().unwrap()
        };

        let _ = std::fs::create_dir_all(&self.profile_dir);

        let builder = WebviewBuilder::new(YTM_LABEL, WebviewUrl::External(start_url))
            .data_directory(self.profile_dir.clone())
            .on_navigation(move |url| {
                let ok = navigation_allowed(url);
                if !ok && url.scheme() == "https" {
                    let _ = nav_app.opener().open_url(url.as_str(), None::<&str>);
                }
                ok
            })
            .on_new_window(move |url, _| {
                if navigation_allowed(&url) {
                    tauri::webview::NewWindowResponse::Allow
                } else {
                    if url.scheme() == "https" {
                        let _ = popup_app.opener().open_url(url.as_str(), None::<&str>);
                    }
                    tauri::webview::NewWindowResponse::Deny
                }
            })
            .on_page_load(move |wv, payload| {
                let url_str = payload.url().to_string();
                me_load.update(|s| {
                    s.url = url_str.clone();
                    s.can_go_back = true;
                });
                if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                    if payload.url().host_str() == Some("music.youtube.com") {
                        let me_cookie = me_load.clone();
                        platform::check_signed_in(&wv, move |signed_in| {
                            let prev = me_cookie.snapshot().signed_in;
                            me_cookie.update(|s| s.signed_in = signed_in);
                            if signed_in != prev {
                                let payload = if signed_in {
                                    serde_json::json!({
                                        "signedIn": true,
                                        "mode": "web",
                                        "name": "YouTube Music",
                                        "handle": "Signed in via YouTube Music Web",
                                        "avatar": ""
                                    })
                                } else {
                                    serde_json::json!({ "signedIn": false })
                                };
                                let _ = me_cookie.app.emit("auth://updated", payload);
                            }
                        });
                    }
                }
            });

        let wv = main.add_child(builder, pos, size).map_err(|e| e.to_string())?;
        let st = self.update(|s| {
            s.open = true;
            s.visible = true;
            s.playing = false;
            s.muted = false;
        });

        let me_audio = self.clone();
        platform::watch_audio(&wv, move |playing| {
            me_audio.update(|s| s.playing = playing);
        });

        Ok(st)
    }

    pub fn set_bounds(&self, bounds: Bounds) -> bool {
        let Some(wv) = self.webview() else {
            return false;
        };
        if !self.snapshot().visible {
            return false;
        }
        let pos = LogicalPosition::new(bounds.x.max(0.0), bounds.y.max(0.0));
        let size = LogicalSize::new(bounds.width.max(1.0), bounds.height.max(1.0));
        wv.set_bounds(Rect {
            position: pos.into(),
            size: size.into(),
        })
        .is_ok()
    }

    pub fn hide(&self) -> YtmWebState {
        if let Some(wv) = self.webview() {
            let _ = wv.hide();
        }
        self.update(|s| s.visible = false)
    }

    pub fn close(&self) -> YtmWebState {
        if let Some(wv) = self.webview() {
            let _ = wv.close();
        }
        let signed = self.snapshot().signed_in;
        self.update(|s| {
            *s = YtmWebState {
                signed_in: signed,
                ..YtmWebState::default()
            };
        })
    }

    pub fn set_muted(&self, muted: bool) -> YtmWebState {
        if let Some(wv) = self.webview() {
            platform::set_muted(&wv, muted);
        }
        self.update(|s| s.muted = muted)
    }

    pub fn pause(&self) -> bool {
        let Some(wv) = self.webview() else {
            return false;
        };
        let _ = wv.eval(
            "(() => { const v = document.querySelector('video'); if (v && !v.paused) v.pause(); })()",
        );
        true
    }

    pub fn control(&self, cmd: &str) -> bool {
        let Some(wv) = self.webview() else {
            return false;
        };
        let script = match cmd {
            "toggle" => {
                "(() => { const b = document.querySelector('#play-pause-button, button.play-pause-button'); if (b) { b.click(); return; } const v = document.querySelector('video'); if (v) { if (v.paused) v.play(); else v.pause(); } })()"
            }
            "next" => "(() => { const b = document.querySelector('.next-button'); if (b) b.click(); })()",
            "prev" => "(() => { const b = document.querySelector('.previous-button'); if (b) b.click(); })()",
            _ => return false,
        };
        wv.eval(script).is_ok()
    }

    pub fn nav(&self, action: &str) -> YtmWebState {
        if let Some(wv) = self.webview() {
            match action {
                "back" => {
                    let _ = wv.eval("history.back()");
                }
                "forward" => {
                    let _ = wv.eval("history.forward()");
                }
                "reload" => {
                    let _ = wv.eval("location.reload()");
                }
                "home" => {
                    let _ = wv.navigate(YTM_HOME.parse().unwrap());
                }
                "signin" => {
                    let _ = wv.navigate(
                        "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F"
                            .parse()
                            .unwrap(),
                    );
                }
                _ => {}
            }
        }
        self.snapshot()
    }

    pub fn apply_eq(&self, eq_json: &str) -> bool {
        let Some(wv) = self.webview() else {
            return false;
        };
        if !self.snapshot().url.starts_with("https://music.youtube.com") {
            return false;
        }
        let script = format!(
            r#"(() => {{
                const cfg = {eq_json};
                const FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
                const video = document.querySelector('video');
                if (!video) return;
                if (!window.__pulseEQ && !cfg.enabled) return;
                try {{
                    if (!window.__pulseEQ || window.__pulseEQ.video !== video) {{
                        const AudioCtx = window.AudioContext || window.webkitAudioContext;
                        const ctx = window.__pulseEQ ? window.__pulseEQ.ctx : new AudioCtx();
                        const source = ctx.createMediaElementSource(video);
                        const preamp = ctx.createGain();
                        const filters = FREQS.map((freq, idx) => {{
                            const f = ctx.createBiquadFilter();
                            f.type = idx === 0 ? 'lowshelf' : idx === FREQS.length - 1 ? 'highshelf' : 'peaking';
                            f.frequency.value = freq;
                            f.Q.value = 1.4;
                            f.gain.value = 0;
                            return f;
                        }});
                        const limiter = ctx.createDynamicsCompressor();
                        limiter.threshold.value = -1.5;
                        limiter.knee.value = 12;
                        limiter.ratio.value = 8;
                        limiter.attack.value = 0.003;
                        limiter.release.value = 0.15;
                        let node = source;
                        node.connect(preamp);
                        node = preamp;
                        for (const f of filters) {{ node.connect(f); node = f; }}
                        node.connect(limiter);
                        limiter.connect(ctx.destination);
                        window.__pulseEQ = {{ ctx, video, source, preamp, filters, limiter }};
                    }}
                    const eq = window.__pulseEQ;
                    if (eq.ctx.state === 'suspended') eq.ctx.resume().catch(() => {{}});
                    const now = eq.ctx.currentTime;
                    const linearPreamp = cfg.enabled ? Math.pow(10, Math.max(-12, Math.min(12, Number(cfg.preamp) || 0)) / 20) : 1;
                    eq.preamp.gain.setTargetAtTime(linearPreamp, now, 0.02);
                    eq.filters.forEach((f, i) => {{
                        const g = cfg.enabled ? (Number((cfg.gains || [])[i]) || 0) : 0;
                        f.gain.setTargetAtTime(Math.max(-12, Math.min(12, g)), now, 0.02);
                    }});
                }} catch {{}}
            }})()"#
        );
        wv.eval(&script).is_ok()
    }

    pub fn sign_out(&self) -> Result<YtmWebState, String> {
        self.close();
        for _ in 0..20 {
            match std::fs::remove_dir_all(&self.profile_dir) {
                Ok(()) => break,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => break,
                Err(_) => std::thread::sleep(std::time::Duration::from_millis(120)),
            }
        }
        let st = self.update(|s| {
            *s = YtmWebState::default();
        });
        let _ = self.app.emit("auth://updated", serde_json::json!({ "signedIn": false }));
        Ok(st)
    }
}

#[cfg(windows)]
mod platform {
    use tauri::Webview;
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_2, ICoreWebView2_8,
    };
    use webview2_com::{
        GetCookiesCompletedHandler, IsDocumentPlayingAudioChangedEventHandler,
    };
    use windows::core::{BOOL, HSTRING, Interface, PWSTR};

    fn core8(wv: &tauri::webview::PlatformWebview) -> Option<ICoreWebView2_8> {
        unsafe { wv.controller().CoreWebView2().ok()?.cast::<ICoreWebView2_8>().ok() }
    }

    fn core2(wv: &tauri::webview::PlatformWebview) -> Option<ICoreWebView2_2> {
        unsafe { wv.controller().CoreWebView2().ok()?.cast::<ICoreWebView2_2>().ok() }
    }

    pub fn set_muted(wv: &Webview, muted: bool) {
        let _ = wv.with_webview(move |pw| {
            if let Some(c) = core8(&pw) {
                unsafe {
                    let _ = c.SetIsMuted(muted);
                }
            }
        });
    }

    pub fn watch_audio(wv: &Webview, on_change: impl Fn(bool) + Send + 'static) {
        let _ = wv.with_webview(move |pw| {
            let Some(c) = core8(&pw) else {
                return;
            };
            let handler =
                IsDocumentPlayingAudioChangedEventHandler::create(Box::new(move |sender, _| {
                    if let Some(s) = sender.and_then(|s| s.cast::<ICoreWebView2_8>().ok()) {
                        let mut playing = BOOL::default();
                        unsafe { s.IsDocumentPlayingAudio(&mut playing)? };
                        on_change(playing.as_bool());
                    }
                    Ok(())
                }));
            let mut token = 0i64;
            unsafe {
                let _ = c.add_IsDocumentPlayingAudioChanged(&handler, &mut token);
            }
        });
    }

    pub fn check_signed_in(wv: &Webview, on_result: impl FnOnce(bool) + Send + 'static) {
        let cb = std::sync::Mutex::new(Some(on_result));
        let _ = wv.with_webview(move |pw| {
            let Some(c2) = core2(&pw) else {
                return;
            };
            let Ok(mgr) = (unsafe { c2.CookieManager() }) else {
                return;
            };
            let uri = HSTRING::from("https://music.youtube.com");
            let handler = GetCookiesCompletedHandler::create(Box::new(move |_hr, list| {
                let mut found = false;
                if let Some(list) = list {
                    let mut count = 0u32;
                    if unsafe { list.Count(&mut count) }.is_ok() {
                        for i in 0..count {
                            if let Ok(cookie) = unsafe { list.GetValueAtIndex(i) } {
                                let mut name_ptr = PWSTR::null();
                                if unsafe { cookie.Name(&mut name_ptr) }.is_ok() {
                                    let name = unsafe { name_ptr.to_string().unwrap_or_default() };
                                    if matches!(
                                        name.as_str(),
                                        "SAPISID" | "__Secure-3PAPISID" | "SID"
                                    ) {
                                        found = true;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
                if let Some(f) = cb.lock().unwrap().take() {
                    f(found);
                }
                Ok(())
            }));
            unsafe {
                let _ = mgr.GetCookies(&uri, &handler);
            }
        });
    }
}

#[cfg(not(windows))]
mod platform {
    use tauri::Webview;
    pub fn set_muted(_: &Webview, _: bool) {}
    pub fn watch_audio(_: &Webview, _: impl Fn(bool) + Send + 'static) {}
    pub fn check_signed_in(_: &Webview, _: impl FnOnce(bool) + Send + 'static) {}
}
