'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const BACKEND_URL = 'http://127.0.0.1:8080';
const HEALTH_URL = `${BACKEND_URL}/api/v1/health`;

function checkUrl(url, acceptStatus = (code) => code === 200) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 1500 }, (res) => {
      res.resume();
      resolve(acceptStatus(res.statusCode));
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function checkHealth() {
  return checkUrl(HEALTH_URL, (code) => code === 200);
}

function hasDotEnvDatabaseUrl(rootDir = ROOT_DIR) {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return false;
  const content = fs.readFileSync(envPath, 'utf8');
  return /^\s*DATABASE_URL\s*=\s*\S+/m.test(content);
}

function shouldUseLocalMode(argv = process.argv.slice(2)) {
  if (argv.includes('--local') || process.env.STUBY_LOCAL === '1') return true;
  if (argv.includes('--postgres')) return false;
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) return false;
  return !hasDotEnvDatabaseUrl(ROOT_DIR);
}

function spawnServer({ local } = {}) {
  const useLocal = local ?? shouldUseLocalMode();
  const cargoArgs = useLocal
    ? ['run', '-p', 'stuby-server', '--', '--local']
    : ['run', '-p', 'stuby-server'];

  if (useLocal) {
    console.log(
      `[stuby] Starting stuby-server on ${BACKEND_URL} in local SQLite mode (.devdb/local/stuby.db, default password: stuby-dev)...`,
    );
  } else {
    console.log(`[stuby] Starting stuby-server on ${BACKEND_URL} (Postgres mode)...`);
  }

  return spawn('cargo', cargoArgs, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
}

async function waitForHealth(child, { pollMs = 500 } = {}) {
  let exited = false;
  let exitCode = 0;

  if (child) {
    child.once('exit', (code) => {
      exited = true;
      exitCode = code ?? 1;
    });
  }

  while (!exited) {
    if (await checkHealth()) return true;
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }

  throw new Error(`stuby-server exited before becoming healthy (exit code: ${exitCode})`);
}

async function main() {
  if (await checkHealth()) {
    console.log(`[stuby] Server is already running on ${BACKEND_URL}`);
    await new Promise(() => {});
    return;
  }

  const server = spawnServer();
  server.on('exit', (code) => process.exit(code ?? 0));
  process.on('SIGINT', () => server.kill('SIGINT'));
  process.on('SIGTERM', () => server.kill('SIGTERM'));
}

module.exports = {
  ROOT_DIR,
  BACKEND_URL,
  checkUrl,
  checkHealth,
  shouldUseLocalMode,
  spawnServer,
  waitForHealth,
};

if (require.main === module) {
  main().catch((err) => {
    console.error('[stuby] Error checking/starting server:', err);
    process.exit(1);
  });
}
