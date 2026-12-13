const { spawn, spawnSync } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const windows = process.platform === 'win32';
const root = path.resolve(__dirname, '..');
const children = new Set();
let closing = false;

function run(binary, args, separateWindowsConsole = false) {
  const child = spawn(binary, args, { cwd: root, stdio: separateWindowsConsole ? 'ignore' : 'inherit', detached: !windows || separateWindowsConsole });
  children.add(child);
  child.on('error', (error) => { console.error(error.message); stop(1); });
  child.on('exit', (code) => {
    if (child === desktop) children.delete(child);
    stop(code ?? 1);
  });
  return child;
}

let desktop, desktopBinary;
async function stop(code) {
  if (closing) return;
  closing = true;
  if (windows && desktop && desktop.exitCode === null) {
    const exited = new Promise(resolve => desktop.once('exit', resolve));
    const request = spawn(desktopBinary, [root, '--curtain-quit'], { windowsHide: true, stdio: 'ignore' });
    request.on('error', error => console.error(error.message));
    await Promise.race([exited, delay(32000)]);
  }
  for (const child of children) {
    if (!child.pid) continue;
    if (windows) {
      spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
        ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
    } else {
      try { process.kill(-child.pid, 'SIGTERM'); } catch (error) {
        if (error.code !== 'ESRCH') console.error(error.message);
      }
    }
  }
  process.exit(code);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

async function getPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function start() {
  const port = await getPort();
  run(process.execPath, [
    require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(port),
  ]);
  const deadline = Date.now() + 120_000;
  const url = 'http://127.0.0.1:' + port + '/';
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      await response.body?.cancel();
      if (response.ok) {
        desktopBinary = require('electron');
        desktop = run(desktopBinary, [root, '--curtain-dev-port=' + port], windows);
        return;
      }
    } catch {
      // The Next.js development server is starting or compiling.
    }
    await delay(300);
  }
  throw new Error('Next.js 개발 서버가 응답하지 않습니다.');
}

start().catch((error) => { console.error(error.message); stop(1); });
