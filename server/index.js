import http from 'node:http';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');

try {
  process.loadEnvFile(path.join(rootDir, '.env.local'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const adminPassword = String(process.env.ADMIN_PASSWORD || '');
const apiPort = Number(process.env.API_PORT || 8787);
const port = Number(process.env.DEV_SERVER === 'true' ? apiPort : process.env.PORT || 4173);
const secureCookies = process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production';

if (!adminEmail || !adminPassword) {
  console.error('ADMIN_EMAIL and ADMIN_PASSWORD must be configured in .env.local or the server environment.');
  process.exit(1);
}

const scrypt = promisify(scryptCallback);
const passwordSalt = randomBytes(16);
const passwordHash = await scrypt(adminPassword, passwordSalt, 64);
const sessionDuration = 8 * 60 * 60 * 1000;
const sessions = new Map();
const loginAttempts = new Map();
const adminUser = { id: 'admin-1', name: 'Evans Siaagian', email: adminEmail, role: 'admin' };

function sendJson(response, status, data, headers = {}) {
  const body = data === undefined ? '' : JSON.stringify(data);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  });
  response.end(body);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => {
      body += chunk;
      if (body.length > 16 * 1024) {
        reject(Object.assign(new Error('Request body is too large.'), { status: 413 }));
        request.destroy();
      }
    });
    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON body.'), { status: 400 }));
      }
    });
    request.on('error', reject);
  });
}

function requestToken(request) {
  const cookies = String(request.headers.cookie || '');
  for (const cookie of cookies.split(';')) {
    const [name, ...value] = cookie.trim().split('=');
    if (name === 'billionaire_admin_session') return value.join('=');
  }
  return '';
}

function tokenKey(token) {
  return createHash('sha256').update(token).digest('hex');
}

function sessionUser(request) {
  const token = requestToken(request);
  if (!token) return null;
  const key = tokenKey(token);
  const session = sessions.get(key);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(key);
    return null;
  }
  return adminUser;
}

function sessionCookie(token, maxAge) {
  const attributes = [
    `billionaire_admin_session=${token}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${maxAge}`
  ];
  if (secureCookies) attributes.push('Secure');
  return attributes.join('; ');
}

function sameOrigin(request) {
  if (!request.headers.origin) return true;
  try {
    return new URL(request.headers.origin).host === request.headers.host;
  } catch {
    return false;
  }
}

function rateLimited(request) {
  const key = request.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const attempt = loginAttempts.get(key);
  if (!attempt || attempt.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return false;
  }
  attempt.count += 1;
  return attempt.count > 5;
}

async function handleLogin(request, response) {
  if (!sameOrigin(request)) return sendJson(response, 403, { error: 'Request origin is not allowed.' });
  if (rateLimited(request)) return sendJson(response, 429, { error: 'Too many attempts. Try again in 15 minutes.' }, { 'Retry-After': '900' });

  let data;
  try {
    if (!String(request.headers['content-type'] || '').includes('application/json')) {
      return sendJson(response, 415, { error: 'JSON body required.' });
    }
    data = await readJson(request);
  } catch (error) {
    return sendJson(response, error.status || 400, { error: error.message });
  }

  const emailMatches = String(data.email || '').trim().toLowerCase() === adminEmail;
  const candidateHash = await scrypt(String(data.password || ''), passwordSalt, 64);
  const passwordMatches = timingSafeEqual(candidateHash, passwordHash);
  if (!emailMatches || !passwordMatches) {
    return sendJson(response, 401, { error: 'The email or password is incorrect.' });
  }

  loginAttempts.delete(request.socket.remoteAddress || 'unknown');
  const token = randomBytes(32).toString('base64url');
  sessions.set(tokenKey(token), { expiresAt: Date.now() + sessionDuration });
  sendJson(response, 200, { user: adminUser }, { 'Set-Cookie': sessionCookie(token, sessionDuration / 1000) });
}

function handleLogout(request, response) {
  if (!sameOrigin(request)) return sendJson(response, 403, { error: 'Request origin is not allowed.' });
  const token = requestToken(request);
  if (token) sessions.delete(tokenKey(token));
  sendJson(response, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

async function serveStatic(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { error: 'Method not allowed.' });

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return sendJson(response, 400, { error: 'Invalid path.' });
  }

  let filePath = path.resolve(distDir, `.${decoded === '/' ? '/index.html' : decoded}`);
  if (filePath !== distDir && !filePath.startsWith(`${distDir}${path.sep}`)) {
    return sendJson(response, 403, { error: 'Forbidden.' });
  }

  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) filePath = path.join(distDir, 'index.html');
  } catch (error) {
    if (error.code !== 'ENOENT') return sendJson(response, 500, { error: 'Unable to load the website.' });
    if (path.extname(decoded)) return sendJson(response, 404, { error: 'File not found.' });
    filePath = path.join(distDir, 'index.html');
  }

  try {
    const file = await readFile(filePath);
    const extension = path.extname(filePath);
    const protectedFile = filePath === path.join(distDir, 'admin.html') || filePath === path.join(distDir, 'assets', 'admin.js');
    const cacheControl = protectedFile
      ? 'private, no-store'
      : filePath.includes(`${path.sep}assets${path.sep}`)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache';
    response.writeHead(200, {
      'Content-Type': contentTypes[extension] || 'application/octet-stream',
      'Content-Length': file.length,
      'Cache-Control': cacheControl
    });
    response.end(request.method === 'HEAD' ? undefined : file);
  } catch {
    sendJson(response, 503, { error: 'Website build not found. Run npm run build first.' });
  }
}

const server = http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");

  let pathname = new URL(request.url, 'http://localhost').pathname;
  if (pathname === '/api/admin/login' && request.method === 'POST') return handleLogin(request, response);
  if (pathname === '/api/admin/session' && request.method === 'GET') {
    return sessionUser(request)
      ? sendJson(response, 200, { user: adminUser })
      : sendJson(response, 401, { error: 'No active admin session.' });
  }
  if (pathname === '/api/admin/logout' && request.method === 'POST') return handleLogout(request, response);
  if (pathname.startsWith('/api/')) return sendJson(response, 404, { error: 'API route not found.' });

  const protectedPage = pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html';
  const protectedModule = pathname === '/assets/admin.js';
  if ((protectedPage || protectedModule) && !sessionUser(request)) {
    if (protectedPage) {
      response.writeHead(303, { Location: '/#admin', 'Cache-Control': 'no-store' });
      response.end();
    } else {
      sendJson(response, 403, { error: 'Admin sign-in required.' });
    }
    return;
  }
  if (protectedPage) pathname = '/admin.html';
  return serveStatic(request, response, pathname);
});

setInterval(() => {
  const now = Date.now();
  for (const [key, session] of sessions) if (session.expiresAt <= now) sessions.delete(key);
  for (const [key, attempt] of loginAttempts) if (attempt.resetAt <= now) loginAttempts.delete(key);
}, 60 * 60 * 1000).unref();

server.listen(port, '0.0.0.0', () => {
  console.log(`Billionaire Café server running at http://localhost:${port}`);
});
