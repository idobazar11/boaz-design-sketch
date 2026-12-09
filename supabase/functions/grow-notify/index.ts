// BO AZ DESIGN · Grow server-to-server update after a payment.
// Deploy with "Verify JWT" turned OFF (Grow calls it directly). Same secrets as checkout.
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const GROW = env("GROW_BASE") || (env("GROW_ENV") === "live" ? "https://secure.meshulam.co.il" : "https://sandbox.meshulam.co.il");
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const ok = (t = "ok") => new Response(t, { status: 200 });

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
  const processId = String(d.processId ?? "").trim(), token = String(d.processToken ?? "").trim();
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
