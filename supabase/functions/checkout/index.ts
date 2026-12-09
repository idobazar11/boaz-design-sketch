// BO AZ DESIGN · checkout: prices come from the database, never from the browser.
// Secrets (Edge Functions → Secrets): GROW_USER_ID, GROW_PAGE_CODE, GROW_ENV ("sandbox" | "live"), SITE_URL
// Deploy with "Verify JWT" turned OFF (the site calls it with the public key only).
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const GROW = env("GROW_BASE") || (env("GROW_ENV") === "live" ? "https://secure.meshulam.co.il" : "https://sandbox.meshulam.co.il");
const SITE = env("SITE_URL").replace(/\/+$/, "");
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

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
  if (!env("GROW_USER_ID") || !env("GROW_PAGE_CODE") || !SITE) return reply(req, 503, { message: "התשלום עוד לא הוגדר" });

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
