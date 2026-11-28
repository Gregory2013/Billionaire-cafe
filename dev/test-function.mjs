import assert from 'node:assert/strict';

process.loadEnvFile('.env.local');
let handler;
globalThis.Deno = {
  env: { get: name => process.env[name] },
  serve: callback => { handler = callback; }
};
await import(`./function-bundle.mjs?test=${Date.now()}`);

const baseUrl = 'https://billionaire-test.example';
const request = (path, options = {}) => new Request(`${baseUrl}${path}`, options);
const login = password => request('/functions/v1/app/api/admin/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password })
});

const anonymousPage = await handler(request('/functions/v1/app/admin'));
const anonymousScript = await handler(request('/functions/v1/app/admin.js'));
assert.equal(anonymousPage.status, 303);
assert.equal(anonymousPage.headers.get('location'), '/#admin');
assert.equal(anonymousScript.status, 403);

const wrongPassword = await handler(login('incorrect-password'));
assert.equal(wrongPassword.status, 401);

const validLogin = await handler(login(process.env.ADMIN_PASSWORD));
assert.equal(validLogin.status, 200);
const cookie = validLogin.headers.get('set-cookie').split(';')[0];
assert.match(cookie, /^billionaire_admin_session=/);
assert.match(validLogin.headers.get('set-cookie'), /HttpOnly/);
assert.match(validLogin.headers.get('set-cookie'), /SameSite=Strict/);
assert.match(validLogin.headers.get('set-cookie'), /Secure/);

const headers = { Cookie: cookie };
const session = await handler(request('/functions/v1/app/api/admin/session', { headers }));
const physicalSession = await handler(request(`/functions/v1/app-d${'a'.repeat(32)}/api/admin/session`, { headers }));
const strippedSession = await handler(request(`/app-d${'b'.repeat(32)}/api/admin/session`, { headers }));
const adminPage = await handler(request('/functions/v1/app/admin', { headers }));
const adminScript = await handler(request('/functions/v1/app/admin.js', { headers }));
assert.equal(session.status, 200);
assert.equal(physicalSession.status, 200);
assert.equal(strippedSession.status, 200);
assert.equal(adminPage.status, 200);
assert.equal(adminScript.status, 200);
assert.equal(adminPage.headers.get('cache-control'), 'private, no-store');
assert.equal(adminScript.headers.get('cache-control'), 'private, no-store');
assert.match(await adminPage.text(), /\/functions\/v1\/app\/admin\.js/);

const logout = await handler(request('/functions/v1/app/api/admin/logout', { method: 'POST', headers }));
assert.equal(logout.status, 200);
assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);

console.log(JSON.stringify({
  anonymousPage: 303,
  anonymousBundle: 403,
  wrongPassword: 401,
  login: 200,
  session: 200,
  physicalRoute: 200,
  strippedRoute: 200,
  protectedPage: 200,
  protectedBundle: 200,
  logout: 200,
  logoutCookie: 'cleared'
}, null, 2));
