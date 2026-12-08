const {env, guard, send, body, loginCookie, crypto} = require('./_lib');
const hash = s => crypto.createHash('sha256').update(String(s)).digest();
// light throttle per warm instance
const fails = new Map();
module.exports = async (req, res) => {
  if (!guard(req, res, 'POST', false)) return;
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x';
  const f = fails.get(ip) || {n: 0, t: 0};
  if (f.n >= 8 && Date.now() - f.t < 60e3) return send(res, 429, {error: 'slow_down'});
  const ok = crypto.timingSafeEqual(hash(body(req).password || ''), hash(env('ADMIN_PASSWORD')));
  if (!ok) {
    fails.set(ip, {n: Date.now() - f.t < 60e3 ? f.n + 1 : 1, t: Date.now()});
    await new Promise(r => setTimeout(r, 700));
    return send(res, 401, {error: 'bad_password'});
  }
  fails.delete(ip);
  res.setHeader('Set-Cookie', loginCookie());
  send(res, 200, {ok: true});
};
