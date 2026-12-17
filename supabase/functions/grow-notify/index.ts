// BO AZ DESIGN · Grow server-to-server update after a payment.
// Deploy with "Verify JWT" turned OFF (Grow calls it directly). Same secrets as checkout.
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const GROW = env("GROW_BASE") || (env("GROW_ENV") === "live" ? "https://secure.meshulam.co.il" : "https://sandbox.meshulam.co.il");
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const ok = (t = "ok") => new Response(t, { status: 200 });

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

// Grow posts form fields (data[transactionId]=…, data[customFields][cField1]=…); accept JSON too
async function read(req: Request): Promise<{ top: Record<string, string>; data: Record<string, string> }> {
  const top: Record<string, string> = {}, data: Record<string, string> = {};
  const put = (k: string, v: string) => {
    const m = k.match(/^data\[([^\]]+)\](?:\[([^\]]+)\])?$/);
    if (m) data[m[2] ?? m[1]] = v; else top[k] = v;
  };
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("json")) {
    const j = await req.json();
    for (const [k, v] of Object.entries(j ?? {})) {
      if (k === "data" && v && typeof v === "object") {
        for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
          if (v2 && typeof v2 === "object") for (const [k3, v3] of Object.entries(v2 as Record<string, unknown>)) data[k3] = String(v3);
          else data[k2] = String(v2 ?? "");
        }
      } else top[k] = String(v ?? "");
    }
  } else {
    const f = await req.formData();
    for (const [k, v] of f.entries()) put(k, String(v));
  }
  return { top, data };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return ok();
  let msg: Awaited<ReturnType<typeof read>>;
  try { msg = await read(req); } catch { return ok("bad body"); }
  const d = { ...msg.top, ...msg.data };
  // payment link (Make): cField1 = O<order id>, cField2 = the order's secret token; direct API: processId + processToken
  const ref = String(d.cField1 ?? "").trim(), cTok = String(d.cField2 ?? "").trim();
  const processId = /^O\d+$/.test(ref) ? ref : String(d.processId ?? "").trim();
  const token = /^O\d+$/.test(ref) ? cTok : String(d.processToken ?? "").trim();
  if (!processId || !token) return ok("ignored");

  const { data: order } = await db.from("orders").select("id,total,status,grow_process_token").eq("grow_process_id", processId).maybeSingle();
  if (!order || order.grow_process_token !== token) return ok("unknown");

  const success = String(msg.top.status ?? "1") === "1" && !!d.transactionId;
  const sumOk = Math.abs(Number(d.sum) - Number(order.total)) < 0.01;
  if (["pending", "failed"].includes(order.status)) {
    await db.from("orders").update({
      status: success ? (sumOk ? "paid" : "review") : "failed",
      paid_at: success ? new Date().toISOString() : null,
      grow_transaction_id: d.transactionId ?? null,
      asmachta: d.asmachta ?? null,
      grow: d,
    }).eq("id", order.id);
  }

  // tell Grow we got it (pageCode + the data we received)
  if (MAKE_PAY) {
    try { const a = await makeApprove(msg.data); await db.from("orders").update({ grow: { ...d, approve: a } }).eq("id", order.id); } catch (_) { /* */ }
    return ok();
  }
  try {
    const f = new FormData();
    f.set("pageCode", env("GROW_PAGE_CODE"));
    for (const [k, v] of Object.entries(msg.data)) f.set(k, v);
    const r = await fetch(`${GROW}/api/light/server/1.0/approveTransaction`, { method: "POST", body: f });
    const t = await r.text();
    await db.from("orders").update({ grow: { ...d, approve: t.slice(0, 500) } }).eq("id", order.id);
  } catch (_) { /* Grow keeps the payment either way */ }
  return ok();
});
