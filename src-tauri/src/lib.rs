mod ytm_web;

use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager, RunEvent, State};
use tauri_plugin_opener::OpenerExt;

use ytm_web::{Bounds, YtmWebManager, YtmWebState};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

struct BackendRuntime {
    token: String,
    origin: Mutex<Option<String>>,
    ready: Condvar,
    child: Mutex<Option<Child>>,
}

impl BackendRuntime {
    fn spawn(app: &AppHandle) -> Result<Arc<Self>, String> {
        let mut raw = [0u8; 24];
        getrandom::fill(&mut raw).map_err(|e| e.to_string())?;
        let token: String = raw.iter().map(|b| format!("{b:02x}")).collect();

        let data_dir = app
            .path()
            .app_config_dir()
            .map_err(|e| e.to_string())?;
        let _ = std::fs::create_dir_all(&data_dir);

        let (node_exe, server_js) = resolve_backend_paths(app)?;

        let mut cmd = Command::new(&node_exe);
        cmd.arg(&server_js)
            .arg("--data-dir")
            .arg(&data_dir)
            .arg("--token")
            .arg(&token)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit());

        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to start Pulse backend ({}): {e}", node_exe.display()))?;

        let stdout = child.stdout.take();
        let rt = Arc::new(Self {
            token,
            origin: Mutex::new(None),
            ready: Condvar::new(),
            child: Mutex::new(Some(child)),
        });

        if let Some(stdout) = stdout {
            let rt_bg = rt.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(stdout);
                for line in reader.lines().map_while(Result::ok) {
                    if let Some(origin) = line.strip_prefix("PULSE_BACKEND_READY ") {
                        let mut guard = rt_bg.origin.lock().unwrap();
                        *guard = Some(origin.trim().to_string());
                        rt_bg.ready.notify_all();
                        break;
                    }
                }
            });
        }

        Ok(rt)
    }

    fn wait_origin(&self) -> Result<String, String> {
        let guard = self.origin.lock().unwrap();
        if let Some(ref origin) = *guard {
            return Ok(origin.clone());
        }
        let (guard, _) = self
            .ready
            .wait_timeout_while(guard, Duration::from_secs(10), |o| o.is_none())
            .unwrap();
        guard
            .clone()
            .ok_or_else(|| "Pulse local backend did not start in time.".to_string())
    }

    fn shutdown(&self) {
        if let Some(mut child) = self.child.lock().unwrap().take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

impl Drop for BackendRuntime {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn resolve_backend_paths(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
    if let Ok(res_dir) = app.path().resource_dir() {
        let bundled_node = res_dir.join("resources").join("backend").join("node.exe");
        let bundled_srv = res_dir.join("resources").join("backend").join("server.cjs");
        if bundled_node.exists() && bundled_srv.exists() {
            return Ok((bundled_node, bundled_srv));
        }
        let direct_node = res_dir.join("backend").join("node.exe");
        let direct_srv = res_dir.join("backend").join("server.cjs");
        if direct_node.exists() && direct_srv.exists() {
            return Ok((direct_node, direct_srv));
        }
    }
    // Dev fallback
    let dev_srv = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("src")
        .join("backendServer.js");
    if dev_srv.exists() {
        return Ok((PathBuf::from("node"), dev_srv));
    }
    Err("Could not locate Pulse backend server.".into())
}

struct PulseState {
    backend: Arc<BackendRuntime>,
    ytm_web: Arc<YtmWebManager>,
}

#[derive(Serialize)]
struct BackendInfo {
    origin: String,
    token: String,
}

#[derive(Serialize)]
struct AppInfo {
    name: &'static str,
    version: &'static str,
    electron: &'static str,
    chrome: &'static str,
    node: &'static str,
    platform: &'static str,
    arch: &'static str,
}

#[tauri::command]
fn backend_info(s: State<'_, PulseState>) -> Result<BackendInfo, String> {
    let origin = s.backend.wait_origin()?;
    Ok(BackendInfo {
        origin,
        token: s.backend.token.clone(),
    })
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        name: "Pulse",
        version: env!("CARGO_PKG_VERSION"),
        electron: "Tauri 2 · WebView2",
        chrome: "WebView2",
        node: "Bundled",
        platform: if cfg!(windows) {
            "win32"
        } else if cfg!(target_os = "macos") {
            "darwin"
        } else {
            "linux"
        },
        arch: std::env::consts::ARCH,
    }
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) -> Result<bool, String> {
    if url.starts_with("https://") || url.starts_with("http://") {
        app.opener()
            .open_url(&url, None::<&str>)
            .map_err(|e| e.to_string())?;
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
fn open_settings_folder(app: AppHandle) -> Result<String, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    let _ = std::fs::create_dir_all(&dir);
    let s = dir.to_string_lossy().to_string();
    app.opener()
        .open_path(&s, None::<&str>)
        .map_err(|e| e.to_string())?;
    Ok(s)
}

#[tauri::command]
fn ytm_web_show(
    s: State<'_, PulseState>,
    bounds: Bounds,
    open_sign_in: Option<bool>,
) -> Result<YtmWebState, String> {
    s.ytm_web.show(bounds, open_sign_in.unwrap_or(false))
}

#[tauri::command]
fn ytm_web_set_bounds(s: State<'_, PulseState>, bounds: Bounds) -> bool {
    s.ytm_web.set_bounds(bounds)
}

#[tauri::command]
fn ytm_web_hide(s: State<'_, PulseState>) -> YtmWebState {
    s.ytm_web.hide()
}

#[tauri::command]
fn ytm_web_close(s: State<'_, PulseState>) -> YtmWebState {
    s.ytm_web.close()
}

#[tauri::command]
fn ytm_web_set_muted(s: State<'_, PulseState>, muted: bool) -> YtmWebState {
    s.ytm_web.set_muted(muted)
}

#[tauri::command]
fn ytm_web_pause(s: State<'_, PulseState>) -> bool {
    s.ytm_web.pause()
}

#[tauri::command]
fn ytm_web_control(s: State<'_, PulseState>, cmd: String) -> bool {
    s.ytm_web.control(&cmd)
}

#[tauri::command]
fn ytm_web_nav(s: State<'_, PulseState>, action: String) -> YtmWebState {
    s.ytm_web.nav(&action)
}

#[tauri::command]
fn ytm_web_sign_out(s: State<'_, PulseState>) -> Result<YtmWebState, String> {
    s.ytm_web.sign_out()
}

#[tauri::command]
fn ytm_web_get_state(s: State<'_, PulseState>) -> YtmWebState {
    s.ytm_web.snapshot()
}

#[tauri::command]
fn apply_eq(s: State<'_, PulseState>, eq_config: serde_json::Value) -> serde_json::Value {
    let ok = s.ytm_web.apply_eq(&eq_config.to_string());
    serde_json::json!({ "applied": ok })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let backend = BackendRuntime::spawn(&handle)
                .map_err(|e| std::io::Error::other(e))?;
            let local_data = app
                .path()
                .app_local_data_dir()
                .map_err(|e| std::io::Error::other(e.to_string()))?;
            let ytm_web = YtmWebManager::new(handle, local_data);
            app.manage(PulseState { backend, ytm_web });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            backend_info,
            app_info,
            open_external,
            open_settings_folder,
            ytm_web_show,
            ytm_web_set_bounds,
            ytm_web_hide,
            ytm_web_close,
            ytm_web_set_muted,
            ytm_web_pause,
            ytm_web_control,
            ytm_web_nav,
            ytm_web_sign_out,
            ytm_web_get_state,
            apply_eq,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Pulse");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = handle.try_state::<PulseState>() {
                state.backend.shutdown();
            }
        }
    });
}
