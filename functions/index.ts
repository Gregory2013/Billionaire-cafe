import { adminPage, adminScript } from './admin-assets.ts';

const adminEmail = 'evans.siagian67@gmail.com';
const adminUser = { id: 'admin-1', name: 'Evans Siaagian', email: adminEmail, role: 'admin' };
const sessionCookieName = 'billionaire_admin_session';
const sessionDuration = 8 * 60 * 60 * 1000;
const passwordSalt = new TextEncoder().encode('billionaire-cafe-admin-password-v1');
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const encoder = new TextEncoder();
let configuredPasswordDigest: Promise<Uint8Array> | null = null;
let sessionSigningKey: Promise<CryptoKey> | null = null;

function json(response: Response | null, status: number, data: unknown, headers: HeadersInit = {}) {
  return new Response(response?.body, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      ...headers
    }
  });
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')), character => character.charCodeAt(0));
}

function equalBytes(left: Uint8Array, right: Uint8Array) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

async function digestPassword(password: string) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const digest = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: passwordSalt, iterations: 120000, hash: 'SHA-256' }, material, 256);
  return new Uint8Array(digest);
}

function configuredDigest() {
  const password = Deno.env.get('ADMIN_PASSWORD') || '';
  if (!password) throw new Error('Admin password is not configured.');
  configuredPasswordDigest ||= digestPassword(password);
  return configuredPasswordDigest;
}

function signingKey() {
  sessionSigningKey ||= configuredDigest().then(digest => crypto.subtle.importKey('raw', digest, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']));
  return sessionSigningKey;
}

async function signSession(expiresAt: number) {
  const payload = `${expiresAt}.${base64url(crypto.getRandomValues(new Uint8Array(16)))}`;
  const signature = await crypto.subtle.sign('HMAC', await signingKey(), encoder.encode(payload));
  return `${payload}.${base64url(new Uint8Array(signature))}`;
}

async function verifySession(token: string) {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expiresAt, nonce, signature] = parts;
  if (!/^\d+$/.test(expiresAt) || !nonce || !signature) return false;
  if (Number(expiresAt) <= Date.now()) return false;
  try {
    return await crypto.subtle.verify('HMAC', await signingKey(), fromBase64url(signature), encoder.encode(`${expiresAt}.${nonce}`));
  } catch {
    return false;
  }
}

function requestToken(request: Request) {
  for (const cookie of (request.headers.get('cookie') || '').split(';')) {
    const [name, ...value] = cookie.trim().split('=');
    if (name === sessionCookieName) return value.join('=');
  }
  return '';
}

async function sessionUser(request: Request) {
  const token = requestToken(request);
  return token && await verifySession(token) ? adminUser : null;
}

function sessionCookie(token: string, maxAge: number) {
  return `${sessionCookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}; Secure`;
}

function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

function rateLimited(request: Request) {
  const key = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const now = Date.now();
  const attempt = loginAttempts.get(key);
  if (!attempt || attempt.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return false;
  }
  attempt.count += 1;
  return attempt.count > 5;
}

async function readJson(request: Request) {
  if (!(request.headers.get('content-type') || '').includes('application/json')) {
    return { error: 'JSON body required.', status: 415 };
  }
  if (Number(request.headers.get('content-length') || 0) > 16 * 1024) {
    return { error: 'Request body is too large.', status: 413 };
  }
  const body = await request.text();
  if (body.length > 16 * 1024) return { error: 'Request body is too large.', status: 413 };
  try {
    return { data: body ? JSON.parse(body) : {} };
  } catch {
    return { error: 'Invalid JSON body.', status: 400 };
  }
}

async function handleLogin(request: Request) {
  if (!sameOrigin(request)) return json(null, 403, { error: 'Request origin is not allowed.' });
  if (rateLimited(request)) return json(null, 429, { error: 'Too many attempts. Try again in 15 minutes.' }, { 'Retry-After': '900' });
  const parsed = await readJson(request);
  if (parsed.error) return json(null, parsed.status || 400, { error: parsed.error });
  const data = parsed.data || {};
  let expected: Uint8Array;
  try {
    expected = await configuredDigest();
  } catch {
    return json(null, 503, { error: 'Admin sign-in is not configured.' });
  }
  const candidate = await digestPassword(String(data.password || ''));
  const emailMatches = String(data.email || '').trim().toLowerCase() === adminEmail;
  if (!emailMatches || !equalBytes(candidate, expected)) {
    return json(null, 401, { error: 'The email or password is incorrect.' });
  }
  loginAttempts.delete(request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown');
  const expiresAt = Date.now() + sessionDuration;
  const token = await signSession(expiresAt);
  return json(null, 200, { user: adminUser }, { 'Set-Cookie': sessionCookie(token, sessionDuration / 1000) });
}

function handleSession(request: Request) {
  return sessionUser(request).then(user => user
    ? json(null, 200, { user })
    : json(null, 401, { error: 'No active admin session.' }));
}

function handleLogout(request: Request) {
  if (!sameOrigin(request)) return json(null, 403, { error: 'Request origin is not allowed.' });
  return json(null, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
}

async function handleAdminPage(request: Request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json(null, 405, { error: 'Method not allowed.' });
  if (!await sessionUser(request)) {
    return new Response(null, { status: 303, headers: { Location: '/#admin', 'Cache-Control': 'no-store' } });
  }
  return new Response(request.method === 'HEAD' ? null : adminPage, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    }
  });
}

async function handleAdminScript(request: Request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json(null, 405, { error: 'Method not allowed.' });
  if (!await sessionUser(request)) return json(null, 403, { error: 'Admin sign-in required.' });
  return new Response(request.method === 'HEAD' ? null : adminScript, {
    status: 200,
    headers: {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow'
    }
  });
}

function route(request: Request) {
  const pathname = new URL(request.url).pathname;
  return pathname.replace(/^\/(?:functions\/v1\/)?app(?:-d[0-9a-f]{32})?(?=\/|$)/, '') || '/';
}

Deno.serve(async request => {
  const pathname = route(request);
  if (pathname === '/api/admin/login' && request.method === 'POST') return handleLogin(request);
  if (pathname === '/api/admin/session' && request.method === 'GET') return handleSession(request);
  if (pathname === '/api/admin/logout' && request.method === 'POST') return handleLogout(request);
  if ((pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') && (request.method === 'GET' || request.method === 'HEAD')) return handleAdminPage(request);
  if (pathname === '/admin.js' && (request.method === 'GET' || request.method === 'HEAD')) return handleAdminScript(request);
  return json(null, 404, { error: 'API route not found.' });
});
