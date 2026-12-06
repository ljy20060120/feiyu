// 小鱼管家：把现有控制台（127.0.0.1:3790）包进一个桌面窗口
// 只做外壳：不改 console.js、不动 Hub / NapCat 的任何逻辑
const { app, BrowserWindow, Tray, Menu, shell, nativeImage, Notification, ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const PRELOAD_JS = path.join(__dirname, 'preload.js');

const ROOT = 'D:\\QQ大肥鱼';
const CONSOLE_JS = path.join(ROOT, 'console.js');
const CONSOLE_URL = 'http://127.0.0.1:3790';
const LAUNCH_PS1 = path.join(ROOT, 'codex-qq-bot', 'scripts', 'launch-all.ps1');
const NAPCAT_WEBUI = path.join(ROOT, 'NapCat', 'NapCat.52230.Shell', 'versions', '9.9.33-52230', 'resources', 'app', 'napcat', 'config', 'webui.json');
const DIARY_DIR = path.join(ROOT, '日记');
const TEMP_DIR = path.join(ROOT, 'runtime', 'temp');
const APP_LOG = path.join(ROOT, 'logs', 'app.log');
const NODE_DIR = (process.env.NODE_DIR || '');
const NODE_CANDIDATES = [
  path.join(NODE_DIR, 'node.exe'),
  process.execPath
];

let win = null;
let tray = null;
let consoleProc = null;
let quitting = false;

function nodeExe() {
  for (const p of NODE_CANDIDATES) {
    try { if (fs.existsSync(p)) return p; } catch {}
  }
  return 'node';
}

function probeConsole(timeoutMs = 2500) {
  return new Promise((resolve) => {
    const req = http.get(CONSOLE_URL + '/api/media/state', { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

async function ensureConsole() {
  if (await probeConsole()) return true;
  if (!fs.existsSync(CONSOLE_JS)) return false;
  try {
    consoleProc = spawn(nodeExe(), [CONSOLE_JS], {
      cwd: ROOT,
      windowsHide: true,
      detached: false,
      stdio: 'ignore',
      env: Object.assign({}, process.env, { XIAOYU_NO_BROWSER: '1' })
    });
  } catch {
    return false;
  }
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await probeConsole(1200)) return true;
  }
  return false;
}

const ICON_PNG = path.join(__dirname, 'assets', 'tray.png');
const ICON_ICO = path.join(__dirname, 'assets', 'xiaoyu.ico');

function trayIcon() {
  // 用真实 PNG，Electron 的 nativeImage 不认 SVG data URL（会拿到空图，托盘显示黑块）
  try {
    if (fs.existsSync(ICON_PNG)) {
      const img = nativeImage.createFromPath(ICON_PNG);
      if (!img.isEmpty()) return img;
    }
  } catch {}
  return nativeImage.createEmpty();
}

// 窗口/任务栏图标用多尺寸 ico，缩小时更清楚
function windowIcon() {
  try {
    if (fs.existsSync(ICON_ICO)) {
      const img = nativeImage.createFromPath(ICON_ICO);
      if (!img.isEmpty()) return img;
    }
  } catch {}
  return trayIcon();
}

async function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    title: '小鱼管家',
    backgroundColor: '#0b1117',
    autoHideMenuBar: true,
    icon: windowIcon(),
    webPreferences: { contextIsolation: true, nodeIntegration: false, preload: PRELOAD_JS }
  });

  // 页面加载完后贴一条悬浮按钮条（只加 DOM，不改控制台自己的任何代码）
  win.webContents.on('did-finish-load', () => { injectHud(); });

  const ok = await ensureConsole();
  if (ok) {
    win.loadURL(CONSOLE_URL);
  } else {
    win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
      '<body style="background:#0b1117;color:#e6edf3;font-family:system-ui;padding:40px">'
      + '<h2>控制台没起来</h2><p>找不到 ' + CONSOLE_JS + '，或者启动失败了。</p>'
      + '<p>可以先用原来的「打开控制台.bat」跑起来，再回来打开这个窗口。</p></body>'));
  }

  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); win.hide(); }
  });
}

function openInBrowser() { shell.openExternal(CONSOLE_URL); }

function openDiary() {
  // 只打开文件夹，不启动任何进程
  try { shell.openPath(DIARY_DIR); } catch {}
}

function logLine(text) {
  try {
    fs.mkdirSync(path.dirname(APP_LOG), { recursive: true });
    fs.appendFileSync(APP_LOG, '[' + new Date().toISOString() + '] ' + text + '\n', 'utf8');
  } catch {}
}

// 端口探活（纯 TCP，不请求业务接口）
function probePort(port, timeoutMs = 1500) {
  const net = require('node:net');
  return new Promise((resolve) => {
    const sock = new net.Socket();
    let done = false;
    const finish = (v) => { if (!done) { done = true; try { sock.destroy(); } catch {} resolve(v); } };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => finish(true));
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
    sock.connect(port, '127.0.0.1');
  });
}

// 一键上线：和「大肥鱼启动.bat」走同一条路（launch-all.ps1），只是换成由本程序触发
let onlineProc = null;
let onlineBusyUntil = 0;

// 两个网页由小鱼管家自己托管成窗口：
// 第一次点就打开，之后再点只把已有窗口拉到前台，不会再开新页。
let pageWins = { webui: null, hub: null };

function webuiUrl() {
  let token = "";
  try {
    const j = JSON.parse(fs.readFileSync(NAPCAT_WEBUI, "utf8"));
    token = String(j.token || "");
  } catch (e) {}
  return "http://127.0.0.1:6099/webui" + (token ? "?token=" + encodeURIComponent(token) : "");
}

function managedPage(kind) {
  const old = pageWins[kind];
  if (old && !old.isDestroyed()) {
    try {
      if (old.isMinimized()) old.restore();
      old.show();
      old.focus();
    } catch (e) {}
    return "focus";
  }
  const url = kind === "webui" ? webuiUrl() : "http://127.0.0.1:3789/";
  // 错开一点摆，避免整块盖住控制台；一前一后错位，切起来也认得出来
  let origin = { x: 80, y: 80 };
  try { if (win && !win.isDestroyed()) { const b = win.getBounds(); origin = { x: b.x + (kind === "webui" ? 36 : 72), y: b.y + (kind === "webui" ? 36 : 72) }; } } catch (e) {}
  const w = new BrowserWindow({
    x: origin.x,
    y: origin.y,
    width: 1020,
    height: 840,
    title: kind === "webui" ? "NapCat WebUI" : "大肥鱼 Hub",
    icon: windowIcon(),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  w.loadURL(url);
  w.on("closed", () => { pageWins[kind] = null; });
  pageWins[kind] = w;
  return "open";
}

function openManagedPages() {
  // 先 Hub 后扫码页：这样最后停在扫码页上，需要扫码时一眼就看到
  const r2 = managedPage("hub");
  const r1 = managedPage("webui");
  const last = pageWins.webui;
  if (last && !last.isDestroyed()) { try { last.show(); last.focus(); } catch (e) {} }
  return "webui=" + r1 + " hub=" + r2;
}

// 等端口起来再开窗口：Hub 先开，扫码页等 6099 就绪再开，最后把扫码页切到前面
async function openPagesWhenReady() {
  let hubOk = false;
  for (let i = 0; i < 40; i += 1) {
    if (await probePort(3789)) { hubOk = true; break; }
    await new Promise((r) => setTimeout(r, 1000));
  }
  managedPage("hub");

  let webUiOk = false;
  for (let i = 0; i < 60; i += 1) {
    if (await probePort(6099)) { webUiOk = true; break; }
    await new Promise((r) => setTimeout(r, 1000));
  }
  managedPage("webui");
  const last = pageWins.webui;
  if (last && !last.isDestroyed()) { try { last.show(); last.focus(); } catch (e) {} }
  const r = "hub=" + (hubOk ? "up" : "timeout") + " webui=" + (webUiOk ? "up" : "timeout");
  logLine("上线后打开网页窗口：" + r);
  return r;
}

async function goOnline() {
  // 已经有实例在跑（含刚点过）→ 不重复拉起
  if (onlineProc || Date.now() < onlineBusyUntil) {
    notify('小鱼管家', '正在上线中，别重复点，等这一轮跑完');
    hudStatus('正在上线，稍等', 'info');
    return;
  }
  // 已经在线（Hub + 协议端都在）→ 不再拉起脚本，只把两个页面窗口拉到前台
  const hubNow = await probePort(3789);
  const obNow = await probePort(3000);
  if (hubNow && obNow) {
    const r = openManagedPages();
    logLine('一键上线：已在线，切回网页窗口 ' + r);
    notify('小鱼管家', '已经在线，已切回之前打开的两个网页');
    hudStatus('已在线 · 已切回网页', 'ok');
    return;
  }
  if (!fs.existsSync(LAUNCH_PS1)) {
    notify('小鱼管家', '找不到 launch-all.ps1，上线失败');
    hudStatus('找不到 launch-all.ps1', 'warn');
    return;
  }
  onlineBusyUntil = Date.now() + 90_000;
  hudStatus('启动中…（按钮已锁）', 'info');
  try { fs.mkdirSync(TEMP_DIR, { recursive: true }); } catch {}
  const env = Object.assign({}, process.env, {
    TEMP: TEMP_DIR, TMP: TEMP_DIR, TMPDIR: TEMP_DIR,
    PATH: NODE_DIR + ';' + (process.env.PATH || ''),
    XIAOYU_MANAGED_PAGES: '1'
  });
  logLine('一键上线：开始执行 launch-all.ps1（两个网页由小鱼管家自己开窗口托管）');
  try {
    onlineProc = spawn('powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', LAUNCH_PS1],
      { cwd: ROOT, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    logLine('一键上线：启动失败 ' + e.message);
    notify('小鱼管家', '上线启动失败，详情见 logs\\app.log');
    hudStatus('启动失败，见 logs\\app.log', 'warn');
    onlineBusyUntil = 0;
    return;
  }
  onlineProc.stdout.on('data', (d) => logLine('[ps] ' + String(d).trim()));
  onlineProc.stderr.on('data', (d) => logLine('[ps:err] ' + String(d).trim()));
  onlineProc.on('exit', (code) => {
    logLine('一键上线：脚本退出 code=' + code);
    onlineProc = null;
  });
  notify('小鱼管家', '已触发上线，Hub / NapCat 正在启动（约 10-20 秒）');
  openPagesWhenReady();

  setTimeout(async () => {
    const hub = await probePort(3789);
    const onebot = await probePort(3000);
    logLine('上线检查：Hub(3789)=' + hub + ' OneBot(3000)=' + onebot);
    notify('小鱼管家', hub && onebot ? '上线成功，小鱼已经在线' : ('上线未完成：Hub=' + hub + ' OneBot=' + onebot));
    hudStatus(hub && onebot ? '已上线' : ('未完成：Hub ' + (hub ? '✓' : '✗') + ' / OneBot ' + (onebot ? '✓' : '✗')), hub && onebot ? 'ok' : 'warn');
  }, 20000);
}

function notify(title, body) {
  try { if (Notification.isSupported()) new Notification({ title, body }).show(); } catch {}
}

function hudStatus(text, tone) {
  try {
    if (win && !win.isDestroyed()) win.webContents.send('hud:status', { text: text, tone: tone || 'info' });
  } catch {}
}

// 往控制台页面右下角贴一条悬浮按钮条：一键上线 / 打开日记
const HUD_JS = `(() => {
  try {
    if (document.getElementById('xy-hud')) return 'exists';
    if (!('xiaoyuHud' in window)) return 'no-api';
    const bar = document.createElement('div');
    bar.id = 'xy-hud';
    bar.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483000;display:flex;gap:8px;align-items:center;padding:8px;border-radius:12px;background:rgba(13,17,23,.92);box-shadow:0 6px 18px rgba(0,0,0,.45);font-family:system-ui;';
    const mk = (label, id) => {
      const b = document.createElement('button');
      b.id = id; b.textContent = label;
      b.style.cssText = 'all:unset;cursor:pointer;padding:7px 14px;border-radius:8px;background:#1f6feb;color:#fff;font-size:13px;line-height:1;';
      return b;
    };
    const btnOnline = mk('一键上线', 'xy-hud-online');
    const btnWebui = mk('扫码页', 'xy-hud-webui');
    const btnHub = mk('Hub', 'xy-hud-hub');
    const btnDiary = mk('打开日记', 'xy-hud-diary');
    btnWebui.style.background = '#2f3a45';
    btnHub.style.background = '#2f3a45';
    btnDiary.style.background = '#2f3a45';
    const status = document.createElement('span');
    status.id = 'xy-hud-status';
    status.style.cssText = 'color:#9aa7b4;font-size:12px;';
    let busyTimer = null;
    const lockBtn = (ms) => {
      btnOnline.style.opacity = '0.45';
      btnOnline.style.pointerEvents = 'none';
      btnOnline.textContent = '上线中…';
      clearTimeout(busyTimer);
      busyTimer = setTimeout(() => {
        btnOnline.style.opacity = '1';
        btnOnline.style.pointerEvents = 'auto';
        btnOnline.textContent = '一键上线';
      }, ms || 90000);
    };
    btnOnline.onclick = () => {
      if (btnOnline.textContent === '上线中…') return;
      lockBtn(90000);
      window.xiaoyuHud.goOnline();
    };
    btnWebui.onclick = () => window.xiaoyuHud.focusPage('webui');
    btnHub.onclick = () => window.xiaoyuHud.focusPage('hub');
    btnDiary.onclick = () => window.xiaoyuHud.openDiary();
    window.xiaoyuHud.onStatus((p) => {
      if (!p || typeof p.text !== 'string') return;
      status.textContent = p.text;
      status.style.color = p.tone === 'ok' ? '#3fb950' : (p.tone === 'warn' ? '#d29922' : '#9aa7b4');
      if (p.tone === 'ok' || p.tone === 'warn') {
        clearTimeout(busyTimer);
        btnOnline.style.opacity = '1';
        btnOnline.style.pointerEvents = 'auto';
        btnOnline.textContent = '一键上线';
      }
    });
    bar.appendChild(btnOnline); bar.appendChild(btnWebui); bar.appendChild(btnHub); bar.appendChild(btnDiary); bar.appendChild(status);
    document.body.appendChild(bar);
    return 'injected';
  } catch (e) { return 'err:' + e.message; }
})();`;

function injectHud() {
  try {
    if (!win || win.isDestroyed()) return;
    if (!String(win.webContents.getURL()).startsWith(CONSOLE_URL)) return;
    win.webContents.executeJavaScript(HUD_JS, true)
      .then((r) => logLine('界面按钮条：' + r))
      .catch((e) => logLine('界面按钮条失败：' + e.message));
  } catch (e) {
    logLine('界面按钮条异常：' + e.message);
  }
}

ipcMain.on('hud:go-online', () => goOnline());
ipcMain.on('hud:open-diary', () => { openDiary(); hudStatus('已打开日记文件夹', 'ok'); });
ipcMain.on('hud:page', (_e, kind) => {
  const k = kind === 'webui' ? 'webui' : 'hub';
  const r = managedPage(k);
  if (r === 'focus') { hudStatus(k === 'webui' ? '已切到扫码页' : '已切到 Hub', 'ok'); }
  else { hudStatus(k === 'webui' ? '已打开扫码页' : '已打开 Hub', 'ok'); }
});

async function restartConsole() {
  try { if (consoleProc) { consoleProc.kill(); consoleProc = null; } } catch {}
  // 只结束 node.exe 里命令行同时包含项目路径与 console.js 的进程，避免误杀
  try {
    const { execFileSync } = require('node:child_process');
    const ps = [
      "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\"",
      "| Where-Object { $_.CommandLine -and $_.CommandLine -like '*D:\\QQ大肥鱼*' -and $_.CommandLine -like '*console.js*' }",
      "| ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
    ].join(' ');
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true });
  } catch {}
  await new Promise((r) => setTimeout(r, 800));
  const ok = await ensureConsole();
  if (win) win.loadURL(CONSOLE_URL);
  if (Notification.isSupported()) {
    new Notification({ title: '小鱼管家', body: ok ? '控制台已重启' : '控制台重启失败' }).show();
  }
}

function buildTray() {
  const icon = trayIcon();
  logLine('托盘图标：' + (icon.isEmpty() ? '空图（会显示黑块）' : '已加载 assets/tray.png'));
  tray = new Tray(icon);
  tray.setToolTip('小鱼管家');
  const menu = Menu.buildFromTemplate([
    { label: '打开面板', click: () => { if (win) { win.show(); win.focus(); } } },
    { label: '在浏览器打开', click: openInBrowser },
    { type: 'separator' },
    { label: '重启控制台', click: restartConsole },
    { type: 'separator' },
    { label: '退出小鱼管家', click: () => { quitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', () => { if (win) { win.show(); win.focus(); } });
}

// 单实例：拿不到锁就立刻退出，绝不再开第二个窗口
const GOT_LOCK = app.requestSingleInstanceLock();
if (!GOT_LOCK) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
  app.whenReady().then(async () => {
    buildTray();
    await createWindow();
  });
}

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', (e) => { e.preventDefault(); });
