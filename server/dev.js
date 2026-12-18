import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const server = spawn(process.execPath, ['--watch', 'server/index.js'], {
  stdio: 'inherit',
  env: process.env,
});

const client = spawn(npmCmd, ['run', 'dev:client'], {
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
