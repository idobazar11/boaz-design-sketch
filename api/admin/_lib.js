// Shared helpers for the store editor (/admin). Env vars, set in Vercel:
//   ADMIN_PASSWORD  the password Boaz types on /admin
//   ADMIN_SECRET    any long random string, signs the login cookie
//   GITHUB_TOKEN    fine-grained token, Contents: read & write on this repo only
//   GITHUB_REPO     owner/repo, e.g. idobazar11/boaz-design-sketch
//   GITHUB_BRANCH   optional, defaults to main
const crypto = require('crypto');

const env = k => process.env[k] || '';
const configured = () => !!(env('ADMIN_PASSWORD') && env('ADMIN_SECRET') && env('GITHUB_TOKEN') && env('GITHUB_REPO'));
const DAYS = 14;
const sign = exp => crypto.createHmac('sha256', env('ADMIN_SECRET')).update('bz-admin.' + exp).digest('base64url');
const loginCookie = () => {
  const exp = Date.now() + DAYS * 864e5;
  return `bz_admin=${exp}.${sign(exp)}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86400}`;
};
const clearCookie = () => 'bz_admin=; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
const authed = req => {
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)bz_admin=(\d+)\.([\w-]+)/);
  if (!m || +m[1] < Date.now()) return false;
  const a = Buffer.from(sign(m[1])), b = Buffer.from(m[2]);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const send = (res, code, body) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end(JSON.stringify(body));
};
// method, configuration, CSRF header and (optionally) login
const guard = (req, res, method, needAuth = true) => {
  if (req.method !== method) { send(res, 405, {error: 'method'}); return false; }
  if (!configured()) { send(res, 503, {error: 'not_configured'}); return false; }
  if (method === 'POST' && req.headers['x-bz-admin'] !== '1') { send(res, 403, {error: 'forbidden'}); return false; }
  if (needAuth && !authed(req)) { send(res, 401, {error: 'login'}); return false; }
  return true;
};
const body = req => {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch (e) { return {}; }
};
const gh = async (path, opts = {}) => {
  const r = await fetch(`https://api.github.com/repos/${env('GITHUB_REPO')}${path}`, {
    ...opts,
    headers: {Authorization: `Bearer ${env('GITHUB_TOKEN')}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json', 'User-Agent': 'boaz-store-editor'}
  });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch (e) { j = {message: t.slice(0, 200)}; }
  if (!r.ok) { const e = new Error(`GitHub ${r.status}: ${j.message || ''}`); e.status = r.status; throw e; }
  return j;
};
const branch = () => env('GITHUB_BRANCH') || 'main';

module.exports = {env, configured, loginCookie, clearCookie, authed, send, guard, body, gh, branch, crypto};
