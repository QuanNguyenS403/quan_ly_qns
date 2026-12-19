import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';

const viteBin = path.join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
const DEV_URL = 'http://localhost:5173';
const API_PORT = Number(process.env.PORT || 3001);

function isPortListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

function openChrome(url) {
  if (process.env.NO_OPEN === '1') return;

  if (process.platform === 'win32') {
    const child = spawn('cmd', ['/c', 'start', 'chrome', url], {
      detached: true,
      stdio: 'ignore',
    });
    child.on('exit', (code) => {
      if (code !== 0) {
        spawn('cmd', ['/c', 'start', '', url], {
          detached: true,
          stdio: 'ignore',
        }).unref();
      }
    });
    child.unref();
    return;
  }

  const cmd = process.platform === 'darwin' ? 'open' : 'google-chrome';
  const args = process.platform === 'darwin' ? ['-a', 'Google Chrome', url] : [url];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
}

async function waitForViteAndOpen(url) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) {
        openChrome(url);
        return;
      }
    } catch {
      // Vite not ready yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

const backendAlreadyRunning = await isPortListening(API_PORT);
let server = null;

if (backendAlreadyRunning) {
  console.log(`[QNS Dev] Backend đã chạy sẵn trên cổng ${API_PORT} (ví dụ PM2). Dùng lại backend hiện có cho Vite proxy.`);
} else {
  server = spawn(process.execPath, ['--watch', 'server/index.js'], {
    stdio: 'inherit',
    env: process.env,
  });
}

const client = spawn(process.execPath, [viteBin], {
  stdio: 'inherit',
  env: process.env,
});

waitForViteAndOpen(DEV_URL);

function shutdown() {
  if (server) server.kill();
  client.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
