import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const api = spawn(process.execPath, ['server/index.js'], { cwd: rootDir, env: { ...process.env, DEV_SERVER: 'true' }, stdio: 'inherit' });
const vite = spawn(process.execPath, [path.join(rootDir, 'node_modules/vite/bin/vite.js'), '--host', '0.0.0.0'], { cwd: rootDir, stdio: 'inherit' });
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  api.kill('SIGTERM');
  vite.kill('SIGTERM');
  process.exitCode = code;
}

api.on('exit', code => {
  if (!stopping && code) stop(code);
});
vite.on('exit', code => {
  if (!stopping && code) stop(code);
});
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
