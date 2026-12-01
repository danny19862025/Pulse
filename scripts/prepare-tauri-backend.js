const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT, 'src-tauri', 'resources', 'backend');
const ICONS_DIR = path.join(ROOT, 'src-tauri', 'icons');

async function main() {
  fs.mkdirSync(BACKEND_DIR, { recursive: true });
  fs.mkdirSync(ICONS_DIR, { recursive: true });

  // 1. Bundle backendServer.js + yt-search (including Browserify external deps) into one standalone server.cjs
  const ytSearchBundlePlugin = {
    name: 'yt-search-browserify-externals',
    setup(build) {
      build.onLoad({ filter: /yt-search[\\/]dist[\\/]yt-search\.js$/ }, (args) => {
        const raw = fs.readFileSync(args.path, 'utf-8');
        const patched = raw.replace(
          /"function"==typeof require&&require/g,
          '((id) => (__ytSearchDeps[id] ? __ytSearchDeps[id]() : __origRequire(id)))'
        );
        const header = `
const __origRequire = require;
const __ytSearchDeps = {
  'async.parallellimit': () => require('async.parallellimit'),
  'cheerio': () => require('cheerio'),
  'dasu': () => require('dasu'),
  'boolstring': () => require('boolstring'),
  'human-time': () => require('human-time'),
  'jsonpath-plus': () => require('jsonpath-plus'),
  'minimist': () => require('minimist'),
};
`;
        return { contents: header + patched, loader: 'js' };
      });
    },
  };

  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'backendServer.js')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    outfile: path.join(BACKEND_DIR, 'server.cjs'),
    plugins: [ytSearchBundlePlugin],
    minify: true,
  });
  console.log('[prepare-tauri] Bundled src-tauri/resources/backend/server.cjs');

  // 2. Copy current Node runtime alongside server.cjs so the Windows app is fully self-contained
  const nodeDest = path.join(BACKEND_DIR, 'node.exe');
  fs.copyFileSync(process.execPath, nodeDest);
  console.log(`[prepare-tauri] Copied ${process.execPath} -> ${nodeDest}`);

  // 3. Copy/generate Tauri icons from assets/pulse.ico & assets/pulse.png
  const srcIco = path.join(ROOT, 'assets', 'pulse.ico');
  const srcPng = path.join(ROOT, 'assets', 'pulse.png');
  if (fs.existsSync(srcIco)) {
    fs.copyFileSync(srcIco, path.join(ICONS_DIR, 'icon.ico'));
  }
  if (fs.existsSync(srcPng)) {
    fs.copyFileSync(srcPng, path.join(ICONS_DIR, '128x128@2x.png'));
    if (process.platform === 'win32') {
      const ps = `
      Add-Type -AssemblyName System.Drawing
      $src = [System.Drawing.Image]::FromFile('${srcPng.replace(/'/g, "''")}')
      foreach ($sz in @(32, 128)) {
        $bmp = New-Object System.Drawing.Bitmap($sz, $sz, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.Clear([System.Drawing.Color]::Transparent)
        $g.DrawImage($src, 0, 0, $sz, $sz)
        $g.Dispose()
        $out = Join-Path '${ICONS_DIR.replace(/'/g, "''")}' "$($sz)x$($sz).png"
        $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
        $bmp.Dispose()
      }
      $src.Dispose()
    `;
      execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'inherit' });
    }
  }
  console.log('[prepare-tauri] Prepared icons in src-tauri/icons/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
