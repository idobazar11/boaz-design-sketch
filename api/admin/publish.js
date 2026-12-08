// Saves the store in one commit: data/products.json + .js, new photos, sitemap. Vercel redeploys from the commit.
const {guard, send, body, gh, branch} = require('./_lib');

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IMG = /^img\/(?:pc\/|u\/)?[a-z0-9][a-z0-9-]*\.(?:webp|jpg|png)$/;
const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const price = v => { const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) ? n : NaN; };

function clean(d) {
  if (!d || !Array.isArray(d.cats) || !Array.isArray(d.products)) throw new Error('shape');
  const cats = d.cats.slice(0, 30).map(c => ({id: str(c.id, 30), n: str(c.n, 40)}));
  const cids = new Set(cats.map(c => c.id));
  if (!cats.length || cids.size !== cats.length || cats.some(c => !/^[a-z0-9]+$/i.test(c.id) || !c.n)) throw new Error('cats');
  const ids = new Set(), slugs = new Set();
  const products = d.products.slice(0, 500).map(p => {
    const o = {
      id: str(p.id, 20), slug: str(p.slug, 60).toLowerCase(), n: str(p.n, 80),
      cats: (Array.isArray(p.cats) ? p.cats : []).map(c => str(c, 30)).filter(c => cids.has(c)),
      price: price(p.price), sale: p.sale ? price(p.sale) : 0, img: str(p.img, 120), cut: !!p.cut, oos: !!p.oos,
      dim: str(p.dim, 80), rib: str(p.rib, 18), desc: str(p.desc, 900), hidden: !!p.hidden
    };
    if (!/^item\d+$/.test(o.id) || ids.has(o.id)) throw new Error('id ' + o.id);
    if (!SLUG.test(o.slug) || slugs.has(o.slug)) throw new Error('slug ' + o.slug);
    if (!o.n || !o.cats.length) throw new Error('fields ' + o.slug);
    if (!(o.price > 0 && o.price <= 100000) || (o.sale && !(o.sale > 0 && o.sale < o.price))) throw new Error('price ' + o.slug);
    if (o.img ? !IMG.test(o.img) : !o.hidden) throw new Error('img ' + o.slug);
    ids.add(o.id); slugs.add(o.slug);
    return o;
  });
  return {cats, products};
}

function sitemap(xml, products) {
  const home = (xml.match(/<loc>(https?:\/\/[^<]+?)\/?<\/loc>/) || [])[1];
  if (!home) return null;
  const origin = new URL(home).origin, today = new Date().toISOString().slice(0, 10);
  const live = new Map(products.filter(p => !p.hidden).map(p => [p.slug, p]));
  const blocks = xml.match(/<url>[\s\S]*?<\/url>/g) || [];
  const keep = [], seen = new Set();
  for (const b of blocks) {
    const m = b.match(/<loc>[^<]*\/shop\/([^<\/]+)<\/loc>/);
    if (!m) { keep.push(b); continue; }
    if (live.has(m[1])) { keep.push(b); seen.add(m[1]); }
  }
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  for (const [slug, p] of live) if (!seen.has(slug))
    keep.push(`<url><loc>${origin}/shop/${slug}</loc><lastmod>${today}</lastmod><priority>0.5</priority><image:image><image:loc>${origin}/${p.img}</image:loc><image:title>${esc(p.n)}</image:title></image:image></url>`);
  return xml.slice(0, xml.indexOf('<url>')) + keep.join('\n') + '\n</urlset>\n';
}

const b64dec = s => Buffer.from(s, 'base64').toString('utf8');

module.exports = async (req, res) => {
  if (!guard(req, res, 'POST')) return;
  const b = body(req);
  let data;
  try { data = clean(b.data); } catch (e) { return send(res, 400, {error: 'invalid', detail: e.message}); }
  const files = (Array.isArray(b.files) ? b.files : []).slice(0, 60);
  if (files.some(f => !/^img\/u\/[a-z0-9-]+\.(?:webp|jpg|png)$/.test(f.path) || !/^[0-9a-f]{40}$/.test(f.sha))) return send(res, 400, {error: 'invalid', detail: 'files'});

  try {
    const br = branch();
    const ref = await gh(`/git/ref/heads/${br}`);
    const head = await gh(`/git/commits/${ref.object.sha}`);
    const cur = await gh(`/contents/data/products.json?ref=${br}`);
    const curData = JSON.parse(b64dec(cur.content));
    if (Number(b.base) !== Number(curData.rev)) return send(res, 409, {error: 'conflict', rev: curData.rev});

    const out = {rev: (curData.rev || 0) + 1, updated: new Date().toISOString().slice(0, 19), cats: data.cats, products: data.products};
    const tree = [
      {path: 'data/products.json', mode: '100644', type: 'blob', content: JSON.stringify(out, null, 1) + '\n'},
      {path: 'data/products.js', mode: '100644', type: 'blob', content: 'window.BZ_DATA = ' + JSON.stringify(out) + ';\n'},
      ...files.map(f => ({path: f.path, mode: '100644', type: 'blob', sha: f.sha}))
    ];
    try {
      const sm = await gh(`/contents/sitemap.xml?ref=${br}`);
      const next = sitemap(b64dec(sm.content), out.products);
      if (next) tree.push({path: 'sitemap.xml', mode: '100644', type: 'blob', content: next});
    } catch (e) { /* sitemap is optional */ }
    // product pages that were built for products now hidden or deleted: remove, so they fall back to the shop
    const all = await gh(`/git/trees/${head.tree.sha}?recursive=1`);
    const live = new Set(out.products.filter(p => !p.hidden).map(p => p.slug));
    for (const t of all.tree || []) {
      const m = t.path.match(/^shop\/([^/]+)\/index\.html$/);
      if (m && !live.has(m[1])) tree.push({path: t.path, mode: '100644', type: 'blob', sha: null});
    }
    const nt = await gh('/git/trees', {method: 'POST', body: JSON.stringify({base_tree: head.tree.sha, tree})});
    const commit = await gh('/git/commits', {method: 'POST', body: JSON.stringify({message: `Store update from the editor (rev ${out.rev})`, tree: nt.sha, parents: [head.sha]})});
    await gh(`/git/refs/heads/${br}`, {method: 'PATCH', body: JSON.stringify({sha: commit.sha, force: false})});
    send(res, 200, {ok: true, commit: commit.sha.slice(0, 7), data: out});
  } catch (e) {
    send(res, e.status === 409 || e.status === 422 ? 409 : 502, {error: 'github', detail: e.message});
  }
};
