// BO AZ DESIGN · checkout: prices come from the database, never from the browser.
// Secrets (Edge Functions → Secrets): SITE_URL, and either
//   MAKE_PAY_URL (+ GROW_VAT_TYPE): payment page made by the Make scenario (Grow "Create payment link"), or
//   GROW_USER_ID, GROW_PAGE_CODE, GROW_ENV ("sandbox" | "live"): direct Grow API
// Deploy with "Verify JWT" turned OFF (the site calls it with the public key only).
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const GROW = env("GROW_BASE") || (env("GROW_ENV") === "live" ? "https://secure.meshulam.co.il" : "https://sandbox.meshulam.co.il");
const SITE = env("SITE_URL").replace(/\/+$/, "");
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

// ---------- payment through Make (Grow "Create payment link"), no Grow API fee ----------
// When MAKE_PAY_URL is set, the payment page is created by Boaz's Make scenario instead of a direct Grow API call.
const MAKE_PAY = env("MAKE_PAY_URL"), MAKE_APPROVE = env("MAKE_APPROVE_URL");
const VAT_TYPE = env("GROW_VAT_TYPE") || "1";          // 1 = business charges VAT, 3 = VAT-exempt
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
const PAY_HOST = /^https:\/\/([a-z0-9-]+\.)*(grow\.link|grow\.business|meshulam\.co\.il|grow-il\.co\.il)\//i;
async function makePayLink(p: Record<string, unknown>): Promise<string> {
  const r = await fetch(MAKE_PAY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
  const t = await r.text();
  if (!r.ok) throw new Error(`make ${r.status}: ${t.slice(0, 200)}`);
  let url = "";
  try { const j = JSON.parse(t); url = j.url ?? j.link ?? j.data?.url ?? ""; } catch (_) { /* plain text */ }
  if (!url) url = (t.match(/https:\/\/[^\s"'<>]+/) ?? [""])[0];
  if (!PAY_HOST.test(url)) throw new Error("make: no payment link in reply: " + t.slice(0, 200));
  return url;
}
async function makeApprove(data: Record<string, string>) {
  if (!MAKE_APPROVE) return "no MAKE_APPROVE_URL";
  const r = await fetch(MAKE_APPROVE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  return `make ${r.status}`;
}

const ORIGIN_OK = (o: string) =>
  o === SITE || /^https:\/\/(www\.)?boaz-design\.com$/.test(o) || /^https:\/\/[a-z0-9-]+\.lovable\.app$/.test(o) ||
  /^https:\/\/[a-z0-9-]+\.lovableproject\.com$/.test(o);
const cors = (req: Request) => {
  const o = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGIN_OK(o) ? o : SITE,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    Vary: "Origin",
  };
};
const reply = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json; charset=utf-8" } });
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

type Product = { id: string; n: string; price: number; sale: number; oos: boolean; hidden: boolean };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return reply(req, 405, { message: "method" });
  if (!SITE || !(MAKE_PAY || (env("GROW_USER_ID") && env("GROW_PAGE_CODE")))) return reply(req, 503, { message: "התשלום עוד לא הוגדר" });

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply(req, 400, { message: "בקשה לא תקינה" }); }

  const name = clean(b.name, 60), phone = String(b.phone ?? "").replace(/\D/g, ""), email = clean(b.email, 120), note = clean(b.note, 300);
  if (!/\S+\s+\S+/.test(name)) return reply(req, 400, { message: "שם מלא, פרטי ומשפחה" });
  if (!/^05\d{8}$/.test(phone)) return reply(req, 400, { message: "טלפון נייד לא תקין" });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(req, 400, { message: "כתובת מייל לא תקינה" });
  const want = Array.isArray(b.items) ? b.items.slice(0, 30) : [];
  if (!want.length) return reply(req, 400, { message: "הסל ריק" });

  const { data: st, error: e1 } = await db.from("store").select("data").eq("id", 1).single();
  if (e1 || !st) return reply(req, 500, { message: "שגיאה בטעינת המוצרים" });
  const byId = new Map<string, Product>((st.data.products as Product[]).map((p) => [p.id, p]));

  const items: { id: string; n: string; q: number; price: number }[] = [];
  for (const w of want as { id?: unknown; q?: unknown }[]) {
    const p = byId.get(String(w.id)), q = Math.floor(Number(w.q));
    if (!p || p.hidden) return reply(req, 409, { message: "אחד המוצרים בסל כבר לא זמין. רעננו את הדף." });
    if (p.oos) return reply(req, 409, { message: `„${p.n}" אזל מהמלאי. הסירו אותו מהסל.` });
    if (!(q >= 1 && q <= 20)) return reply(req, 400, { message: "כמות לא תקינה" });
    items.push({ id: p.id, n: p.n, q, price: Number(p.sale) > 0 ? Number(p.sale) : Number(p.price) });
  }
  const total = Math.round(items.reduce((a, i) => a + i.price * i.q, 0) * 100) / 100;

  const { data: order, error: e2 } = await db.from("orders").insert({ name, phone, email, note: note || null, items, total }).select("id").single();
  if (e2 || !order) return reply(req, 500, { message: "שגיאה ביצירת ההזמנה" });

  if (MAKE_PAY) {
    const token = newToken(), count = items.reduce((a, i) => a + i.q, 0);
    await db.from("orders").update({ grow_process_id: `O${order.id}`, grow_process_token: token }).eq("id", order.id);
    try {
      const url = await makePayLink({
        kind: "order", ref: `O${order.id}`, token,
        title: `הזמנה ${order.id} מהאתר`, productName: `הזמנה ${order.id}: ${count === 1 ? items[0].n.slice(0, 40) : count + " פריטים"}`,
        sum: total, vatType: VAT_TYPE, fullName: name, phone, email,
        successUrl: `${SITE}/shop?order=${order.id}&response=success`,
        notifyUrl: `${env("SUPABASE_URL")}/functions/v1/grow-notify`,
      });
      return reply(req, 200, { url, order: order.id, total });
    } catch (x) {
      await db.from("orders").update({ status: "failed", grow: { error: String(x).slice(0, 500) } }).eq("id", order.id);
      return reply(req, 502, { message: "לא הצלחנו לפתוח את דף התשלום. נסו שוב או כתבו לנו בוואטסאפ." });
    }
  }

  const f = new FormData();
  f.set("pageCode", env("GROW_PAGE_CODE"));
  f.set("userId", env("GROW_USER_ID"));
  f.set("sum", total.toFixed(2));
  f.set("chargeType", "1");
  f.set("description", `הזמנה ${order.id} מהאתר BO AZ DESIGN`);
  f.set("successUrl", `${SITE}/shop?order=${order.id}`);
  f.set("cancelUrl", `${SITE}/shop?order=${order.id}&pay=cancel`);
  f.set("notifyUrl", `${env("SUPABASE_URL")}/functions/v1/grow-notify`);
  f.set("pageField[fullName]", name);
  f.set("pageField[phone]", phone);
  f.set("pageField[email]", email);
  f.set("cField1", String(order.id));
  items.forEach((i, k) => {
    f.set(`productData[${k}][catalogNumber]`, i.id.replace(/\D/g, "") || String(k + 1));
    f.set(`productData[${k}][quantity]`, String(i.q));
    f.set(`productData[${k}][price]`, String(i.price));
    f.set(`productData[${k}][itemDescription]`, i.n.slice(0, 60));
  });

  let j: { status?: number | string; err?: { message?: string } | string; data?: { url?: string; processId?: string | number; processToken?: string } };
  try {
    const r = await fetch(`${GROW}/api/light/server/1.0/createPaymentProcess`, { method: "POST", body: f });
    j = await r.json();
  } catch (x) {
    await db.from("orders").update({ status: "failed", grow: { error: String(x) } }).eq("id", order.id);
    return reply(req, 502, { message: "דף התשלום לא זמין כרגע. נסו שוב בעוד רגע." });
  }
  if (String(j.status) !== "1" || !j.data?.url) {
    await db.from("orders").update({ status: "failed", grow: j }).eq("id", order.id);
    return reply(req, 502, { message: "לא הצלחנו לפתוח את דף התשלום. נסו שוב או כתבו לנו בוואטסאפ." });
  }
  await db.from("orders").update({ grow_process_id: String(j.data.processId), grow_process_token: String(j.data.processToken) }).eq("id", order.id);
  return reply(req, 200, { url: j.data.url, order: order.id, total });
});
