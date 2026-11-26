'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const {
  ROOT_DIR,
  BACKEND_URL,
  checkUrl,
  checkHealth,
  spawnServer,
  waitForHealth,
} = require('./ensure-server.cjs');

const APP_DIR = path.join(ROOT_DIR, 'app');
const VITE_URL = 'http://127.0.0.1:5173';
const VITE_BIN = path.join(APP_DIR, 'node_modules', 'vite', 'bin', 'vite.js');

async function main() {
  const children = [];
  let shuttingDown = false;

  function shutdown(code = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const child of children) {
      if (child && !child.killed) {
        child.kill('SIGTERM');
      }
    }
    process.exit(code);
  }

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  let serverChild = null;
  if (await checkHealth()) {
    console.log(`[stuby] Backend already running on ${BACKEND_URL}`);
  } else {
    serverChild = spawnServer();
    children.push(serverChild);
    await waitForHealth(serverChild);
    console.log(`[stuby] Backend ready on ${BACKEND_URL}`);
  }

  if (serverChild) {
    serverChild.on('exit', (code) => {
      if (!shuttingDown) {
        console.error(`[stuby] Backend stopped unexpectedly (exit code: ${code ?? 0})`);
        shutdown(code ?? 1);
      }
    });
  }

  const viteAlive = await checkUrl(VITE_URL, (code) => code >= 200 && code < 500);
  if (viteAlive) {
    console.log(`[stuby] Vite dev server already running on ${VITE_URL}`);
    await new Promise(() => {});
    return;
  }

  if (!fs.existsSync(VITE_BIN)) {
    throw new Error(`Vite CLI not found at ${VITE_BIN}. Run "npm install" first.`);
  }

  console.log(`[stuby] Starting Vite dev server on ${VITE_URL}...`);
  const viteChild = spawn(process.execPath, [VITE_BIN], {
    cwd: APP_DIR,
    stdio: 'inherit',
  });
  children.push(viteChild);

  viteChild.on('exit', (code) => {
    if (!shuttingDown) {
      shutdown(code ?? 0);
    }
  });
}

main().catch((err) => {
  console.error('[stuby] Dev startup failed:', err.message || err);
  process.exit(1);
});
