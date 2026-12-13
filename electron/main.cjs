const { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, net,
  protocol, screen, Tray } = require('electron');
const fs = require('node:fs');
const { createWallpaperSession } = require('./wallpaper.cjs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'out');
const icon = path.join(root, 'public', 'curtain.png');
const devUrl = process.argv.find((arg) => /^--curtain-dev-port=\d+$/.test(arg));
const base = devUrl ? 'http://127.0.0.1:' + devUrl.split('=')[1] : 'curtain://app';
const shortcut = 'Control+Alt+L';

let overlay, tray;
let bounds, nativeMenu;
let theme = 'teal';
let preferenceFile;
let setWallpaper;
let restoredForExit = false;

function sendTheme() {
  send(overlay, { type: 'theme', theme });
}

function chooseTheme(value) {
  const temporary = preferenceFile + '.tmp';
  try {
    fs.writeFileSync(temporary, value, 'utf8');
    fs.renameSync(temporary, preferenceFile);
  } catch (error) {
    console.error(error);
    dialog.showErrorBox('커튼 설정', '이번 실행에만 선택한 색상이 적용됩니다.');
  }
  theme = value;
  sendTheme();
}

let expanded = false, shuttingDown = false;
let escapeRegistered = false;
let handleActive = false;
let recovering = false;

protocol.registerSchemesAsPrivileged([
  { scheme: 'curtain', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function page(view) {
  return new URL('/?view=' + view, base).href;
}

function configureProtocol() {
  protocol.handle('curtain', (request) => {
    const url = new URL(request.url);
    if (url.hostname !== 'app' || request.method !== 'GET') return new Response(null, { status: 404 });
    try {
      const pathname = decodeURIComponent(url.pathname);
      const file = path.resolve(out, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(out + path.sep)) return new Response(null, { status: 404 });
      return net.fetch(pathToFileURL(file).href);
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

function send(window, message) {
  if (window && !window.isDestroyed() && !window.webContents.isDestroyed())
    window.webContents.send('curtain:event', message);
}

// A small native window in standby keeps the rest of the desktop clickable.
function windowBounds(display) {
  if (expanded) return display;
  return {
    x: display.x + display.width - 60,
    y: display.y + Math.floor((display.height - 100) / 2),
    width: 60,
    height: 100,
  };
}

function placeWindow() {
  bounds = screen.getPrimaryDisplay().bounds;
  overlay.setBounds(windowBounds(bounds));
  send(overlay, { type: 'display', width: bounds.width });
}

function setMouseInput() {
  overlay.setIgnoreMouseEvents(recovering || (expanded && !handleActive),
    { forward: expanded && !recovering });
}

function resetOverlay() {
  handleActive = false;
  send(overlay, { type: 'reset' });
  setExpanded(false);
}

function setExpanded(full) {
  expanded = full;
  setMouseInput();
  placeWindow();
  if (full && !escapeRegistered) {
    escapeRegistered = globalShortcut.register('Escape', resetOverlay);
  } else if (!full && escapeRegistered) {
    globalShortcut.unregister('Escape');
    escapeRegistered = false;
  }
}

function setupIpc() {
  ipcMain.on('curtain:command', (event, command) => {
    if (event.sender !== overlay.webContents ||
        event.senderFrame !== overlay.webContents.mainFrame ||
        event.senderFrame.url !== page('overlay')) return;
    if (recovering) return;
    switch (command) {
      case 'ready':
        sendTheme();
        handleActive = false;
        setExpanded(false);
        overlay.showInactive();
        break;
      case 'expand':
        setExpanded(true);
        break;
      case 'collapse':
        setExpanded(false);
        break;
      case 'handle-enter':
      case 'handle-leave':
        handleActive = command === 'handle-enter';
        setMouseInput();
        break;
      case 'menu':
        nativeMenu.popup({ window: overlay });
        break;
    }
  });
}

function makeWindow() {
  const window = new BrowserWindow({
    ...windowBounds(screen.getPrimaryDisplay().bounds),
    show: false, transparent: true, backgroundColor: '#00000000', frame: false,
    resizable: false, movable: false, fullscreenable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true, nodeIntegration: false, contextIsolation: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.on('blur', () => {
    handleActive = false;
    setMouseInput();
  });
  window.on('unresponsive', () => {
    recovering = true;
    setMouseInput();
    window.hide();
    resetOverlay();
  });
  window.on('responsive', () => {
    if (!recovering) return;
    recovering = false;
    resetOverlay();
    window.showInactive();
  });
  window.webContents.on('render-process-gone', () => app.quit());
  return window;
}

function toggle() {
  send(overlay, { type: 'toggle' });
}

async function launch() {
  if (!devUrl && !fs.existsSync(path.join(out, 'index.html'))) {
    dialog.showErrorBox('커튼', 'npm run build를 실행한 후 npm start를 실행해 주세요.');
    app.quit();
    return;
  }
  if (!devUrl) configureProtocol();
  const dataDirectory = app.getPath('userData');
  fs.mkdirSync(dataDirectory, { recursive: true });
  setWallpaper = createWallpaperSession(dataDirectory, path.join(root, 'public'), error => {
    console.error(error);
    const details = String(error.stderr || error.message);
    const message = details.includes('CURTAIN_DYNAMIC_WALLPAPER')
      ? 'Windows 슬라이드 쇼 또는 추천 배경을 사용 중입니다. 원래 설정을 보존하기 위해 그대로 둡니다.'
      : details.includes('CURTAIN_ORIGINAL_UNAVAILABLE')
        ? '현재 배경 원본 파일을 찾지 못해 Windows 배경을 그대로 둡니다.'
        : 'Windows 배경 변경 또는 복원에 실패했습니다.';
    if (!shuttingDown) dialog.showErrorBox('배경화면', message);
  });
  void setWallpaper('original');
  preferenceFile = path.join(dataDirectory, 'curtain-color.txt');
  try {
    if (fs.readFileSync(preferenceFile, 'utf8').trim() === 'red') theme = 'red';
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(error);
  }
  setupIpc();
  overlay = makeWindow();
  placeWindow();
  for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) {
    screen.on(event, placeWindow);
  }
  const shortcutRegistered = globalShortcut.register(shortcut, toggle);
  nativeMenu = Menu.buildFromTemplate([
    { label: '설정', submenu: [
      { label: '커튼 색상', enabled: false },
      { label: '주홍색', type: 'radio', checked: theme === 'red', click: () => chooseTheme('red') },
      { label: '청록색', type: 'radio', checked: theme === 'teal', click: () => chooseTheme('teal') },
      { type: 'separator' },
      { label: '배경화면', submenu: [
        { label: '사용자 배경으로 돌아가기', click: () => setWallpaper('original') },
        { label: '센과 치히로 배경화면 적용하기 1 (강변)', click: () => setWallpaper('day') },
        { label: '센과 치히로 배경화면 적용하기 2 (실내)', click: () => setWallpaper('hall') },
      ] },
    ] },
    { label: '커튼 미리보기', click: () => send(overlay, { type: 'preview' }) },
    {
      label: '커튼 닫기 / 열기',
      sublabel: shortcutRegistered ? 'Ctrl + Alt + L' : '단축키 등록 실패',
      click: toggle,
    },
    { type: 'separator' },
    { label: '종료', click: () => app.quit() },
  ]);
  tray = new Tray(icon);
  tray.setToolTip('커튼 · 손잡이를 당겨 닫기 / 열기');
  tray.setContextMenu(nativeMenu);
  tray.on('click', toggle);
  try {
    await overlay.loadURL(page('overlay'));
  } catch (error) {
    console.error(error);
    dialog.showErrorBox('커튼', '커튼 화면을 불러오지 못했습니다.');
    app.quit();
    return;
  }

}

if (!app.requestSingleInstanceLock() || process.argv.includes('--curtain-quit')) {
  app.quit();
} else {
  app.on('second-instance', (_, argv) => {
    if (argv.includes('--curtain-quit')) app.quit();
    else overlay?.moveTop();
  });
  app.on('before-quit', (event) => {
    if (setWallpaper && !restoredForExit) {
      event.preventDefault();
      if (!shuttingDown) {
        shuttingDown = true;
        overlay?.hide();
        void setWallpaper('original').finally(() => {
          restoredForExit = true;
          app.quit();
        });
      }
      return;
    }
    shuttingDown = true;
    globalShortcut.unregisterAll();
    tray?.destroy();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(launch).catch((error) => {
    console.error(error);
    app.exit(1);
  });
}

