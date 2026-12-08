// Uploads one compressed product photo as a git blob; publish.js puts it in the commit
const {guard, send, body, gh} = require('./_lib');
module.exports = async (req, res) => {
  if (!guard(req, res, 'POST')) return;
  const b64 = String(body(req).b64 || '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length > 4.2e6) return send(res, 400, {error: 'bad_image'});
  const head = Buffer.from(b64.slice(0, 24), 'base64');
  const isWebp = head.slice(0, 4).toString() === 'RIFF' && head.slice(8, 12).toString() === 'WEBP';
  const isJpg = head[0] === 0xff && head[1] === 0xd8, isPng = head.slice(1, 4).toString() === 'PNG';
  if (!isWebp && !isJpg && !isPng) return send(res, 400, {error: 'bad_image'});
  try {
    const r = await gh('/git/blobs', {method: 'POST', body: JSON.stringify({content: b64, encoding: 'base64'})});
    send(res, 200, {sha: r.sha});
  } catch (e) { send(res, 502, {error: 'github', detail: e.message}); }
};
