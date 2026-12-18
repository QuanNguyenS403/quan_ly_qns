import { spawn } from 'node:child_process';
import path from 'node:path';

const viteBin = path.join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');

const server = spawn(process.execPath, ['--watch', 'server/index.js'], {
  stdio: 'inherit',
  env: process.env,
});

const client = spawn(process.execPath, [viteBin], {
  stdio: 'inherit',
  env: process.env,
});

function shutdown() {
  server.kill();
  client.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
