// BO AZ DESIGN · workshop booking
// Free times come from Boaz's Google Calendar: a workshop takes 2 hours and needs 1 more hour before the next thing.
// The customer pays a deposit through Grow; until then the time is held in the calendar for 20 minutes.
// Used by the booking bot on the site (and later by the WhatsApp bot): same API for both.
//
// Secrets (Edge Functions → Secrets):
//   GOOGLE_SA_JSON       the service-account key file (the whole JSON)
//   GOOGLE_CALENDAR_ID   Boaz's calendar (his Gmail address), shared with the service account: "Make changes to events"
//   SITE_URL, and MAKE_PAY_URL / MAKE_APPROVE_URL / GROW_VAT_TYPE (Make) or GROW_USER_ID, GROW_PAGE_CODE, GROW_ENV (direct)  — same as checkout
//   optional: BOOKING_DEPOSIT (₪, default 300), BOOKING_MIN_HOURS (default 24), BOOKING_DAYS (default 45),
//             BOOKING_HOURS (JSON, see HOURS below)
// Deploy with "Verify JWT" turned OFF (the site calls it with the public key, Grow calls it directly).
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const GROW = env("GROW_BASE") || (env("GROW_ENV") === "live" ? "https://secure.meshulam.co.il" : "https://sandbox.meshulam.co.il");
const SITE = env("SITE_URL").replace(/\/+$/, "");
const GAPI = env("GOOGLE_API_BASE") || "https://www.googleapis.com";
const CAL = env("GOOGLE_CALENDAR_ID");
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

const TZ = "Asia/Jerusalem";
const MIN = 60_000;
const LEN = 120, GAP = 60, STEP = 30, SPREAD = 60, HOLD = 20;          // minutes
const NOTICE = Number(env("BOOKING_MIN_HOURS") || 24) * 60 * MIN;
const HORIZON = Number(env("BOOKING_DAYS") || 45);
const DEPOSIT = Number(env("BOOKING_DEPOSIT") || 300);
// studio hours per weekday (0 = Sunday), the same as on the site: first possible start … latest possible END of a workshop
const HOURS: Record<string, [string, string]> = JSON.parse(env("BOOKING_HOURS") || JSON.stringify({
  0: ["10:00", "22:00"], 1: ["10:00", "14:00"], 2: ["10:00", "22:00"], 3: ["10:00", "22:00"], 4: ["10:00", "22:00"],
  5: ["10:00", "15:00"], 6: ["19:00", "22:00"],
}));
const KINDS: Record<string, string> = { birthday: "יום הולדת / סדנת ילדים", team: "יום גיבוש", family: "משפחה מורחבת", home: "סדנה אצלכם בבית" };
const STUDIO = "מתחם מתן, היצירה 1, קומה ב׳, ראש העין";
const LIVE = ["hold", "paid", "review"];

// ---------- http ----------
const ORIGIN_OK = (o: string) =>
  o === SITE || /^https:\/\/(www\.)?boaz-design\.com$/.test(o) || /^https:\/\/[a-z0-9-]+\.lovable\.app$/.test(o) ||
  /^https:\/\/[a-z0-9-]+\.lovableproject\.com$/.test(o) || /^https:\/\/boaz-design-sketch\.vercel\.app$/.test(o);
const cors = (req: Request) => {
  const o = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGIN_OK(o) ? o : SITE,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    Vary: "Origin",
  };
};
const reply = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json; charset=utf-8" } });
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

// ---------- Israel time ----------
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const local = (ms: number) => {
  const o: Record<string, string> = {};
  for (const p of fmt.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute };
};
const offset = (ms: number) => { const p = local(ms); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - Math.floor(ms / MIN) * MIN; };
const zoned = (y: number, m: number, d: number, h: number, mi: number) => {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  return guess - offset(guess - offset(guess));
};
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (p: { y: number; m: number; d: number }) => `${p.y}-${pad(p.m)}-${pad(p.d)}`;
const hm = (ms: number) => { const p = local(ms); return `${pad(p.h)}:${pad(p.mi)}`; };
const toMin = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };

// ---------- Google Calendar (service account) ----------
let token = { v: "", exp: 0 };
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function gtoken(): Promise<string> {
  if (token.v && Date.now() < token.exp - 60_000) return token.v;
  const sa = JSON.parse(env("GOOGLE_SA_JSON"));
  const aud = env("GOOGLE_TOKEN_URL") || sa.token_uri || "https://oauth2.googleapis.com/token";
  const now = Math.floor(Date.now() / 1000);
  const enc = new TextEncoder();
  const head = b64u(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = b64u(enc.encode(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/calendar", aud, iat: now, exp: now + 3600 })));
  const der = Uint8Array.from(atob(String(sa.private_key).replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${head}.${claim}`)));
  const r = await fetch(aud, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64u(sig)}` }),
  });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error("google token: " + JSON.stringify(j).slice(0, 200));
  token = { v: j.access_token, exp: Date.now() + Number(j.expires_in ?? 3600) * 1000 };
  return token.v;
}
async function gcal(method: string, path: string, body?: unknown) {
  const r = await fetch(`${GAPI}/calendar/v3${path}`, {
    method,
    headers: { Authorization: `Bearer ${await gtoken()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (method === "DELETE" && (r.status === 404 || r.status === 410)) return {};
  const t = await r.text();
  if (!r.ok) throw new Error(`google ${method} ${path.split("?")[0]} ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : {};
}
const events = `/calendars/${encodeURIComponent(CAL)}/events`;

type Span = { s: number; e: number };
async function busyBetween(from: number, to: number): Promise<Span[]> {
  const j = await gcal("POST", "/freeBusy", { timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), timeZone: TZ, items: [{ id: CAL }] });
  const c = j.calendars?.[CAL];
  if (!c || c.errors?.length) throw new Error("calendar not readable: " + JSON.stringify(c?.errors ?? j).slice(0, 200));
  const out: Span[] = (c.busy as { start: string; end: string }[]).map((b) => ({ s: Date.parse(b.start), e: Date.parse(b.end) }));
  // live bookings count too, even if their calendar event is missing (the hour after them is already in block_end)
  const { data } = await db.from("bookings").select("start_at,block_end").in("status", LIVE)
    .lt("start_at", new Date(to).toISOString()).gt("block_end", new Date(from).toISOString());
  for (const b of data ?? []) out.push({ s: Date.parse(b.start_at), e: Date.parse(b.block_end) });
  return out;
}

// ---------- free times ----------
type Day = { date: string; wd: number; times: string[] };
async function freeDays(days = HORIZON): Promise<Day[]> {
  const now = Date.now(), today = local(now);
  const from = zoned(today.y, today.m, today.d, 0, 0), to = from + (days + 1) * 1440 * MIN;
  const busy = await busyBetween(from - GAP * MIN, to + GAP * MIN);
  const out: Day[] = [];
  for (let i = 0; i <= days; i++) {
    const noon = new Date(Date.UTC(today.y, today.m - 1, today.d + i, 12));
    const y = noon.getUTCFullYear(), m = noon.getUTCMonth() + 1, d = noon.getUTCDate(), wd = noon.getUTCDay();
    const h = HOURS[String(wd)];
    if (!h) continue;
    const times: string[] = [];
    let last = -Infinity;
    for (let t = toMin(h[0]); t + LEN <= toMin(h[1]); t += STEP) {
      const s = zoned(y, m, d, Math.floor(t / 60), t % 60);
      if (s < now + NOTICE || s - last < SPREAD * MIN) continue;
      // nothing may touch the hour before, the workshop itself, or the hour after it
      if (busy.some((b) => b.s < s + (LEN + GAP) * MIN && b.e > s - GAP * MIN)) continue;
      times.push(hm(s)); last = s;
    }
    if (times.length) out.push({ date: ymd({ y, m, d }), wd, times });
  }
  return out;
}

// unpaid holds whose time ran out: free the calendar
async function purge() {
  const { data } = await db.from("bookings").select("id,gcal_event_id").eq("status", "hold").lt("hold_until", new Date().toISOString());
  for (const b of data ?? []) {
    if (b.gcal_event_id) { try { await gcal("DELETE", `${events}/${b.gcal_event_id}`); } catch (_) { /* already gone */ } }
    await db.from("bookings").update({ status: "expired" }).eq("id", b.id).eq("status", "hold");
  }
}

const ils = (n: number) => `${Number(n).toLocaleString("he-IL")} ₪`;
type Booking = Record<string, any>;
function eventBody(b: Booking, paid: boolean) {
  const det = b.details ?? {};
  const lines = [
    paid ? `שולמה מקדמה ${ils(b.deposit)} · נשאר לגבות ${ils(b.total - b.deposit)}` : `ממתין לתשלום מקדמה ${ils(b.deposit)}. אם לא ישולם, המועד יתפנה מעצמו.`,
    `סה״כ ${ils(b.total)} · ${b.participants} משתתפים${b.food ? " · עם כיבוד" : ""}`,
    det.age && `גיל: ${det.age}`, det.kind && `אירוע: ${det.kind}`, det.area && `אזור: ${det.area}`,
    `${b.name} · ${b.phone}`, `וואטסאפ: https://wa.me/972${String(b.phone).replace(/^0/, "")}`,
    `הזמנה ${b.id}`,
  ].filter(Boolean);
  return {
    summary: `${paid ? "" : "⏳ "}סדנת פאזלים · ${b.label} · ${b.name} · ${b.participants}${paid ? "" : " · ממתין למקדמה"}`,
    description: lines.join("\n"),
    location: b.kind === "home" ? (det.area ? `אצל המזמינים · ${det.area}` : "אצל המזמינים") : STUDIO,
    start: { dateTime: new Date(b.start_at).toISOString(), timeZone: TZ },
    end: { dateTime: new Date(b.end_at).toISOString(), timeZone: TZ },
    colorId: paid ? "10" : "8",
    extendedProperties: { private: { bzBooking: String(b.ref) } },
  };
}

// ---------- book ----------
async function book(req: Request, b: Record<string, unknown>) {
  if (!SITE || !(MAKE_PAY || (env("GROW_USER_ID") && env("GROW_PAGE_CODE")))) return reply(req, 503, { message: "התשלום עוד לא הוגדר" });
  const kind = String(b.kind ?? ""), n = Math.floor(Number(b.n));
  const name = clean(b.name, 60), phone = String(b.phone ?? "").replace(/\D/g, "").replace(/^972/, "0");
  const date = String(b.date ?? ""), time = String(b.time ?? "");
  if (!KINDS[kind]) return reply(req, 400, { message: "סוג סדנה לא מוכר" });
  if (!(n >= 1 && n <= 20)) return reply(req, 400, { message: "עד 20 משתתפים בהזמנה באתר. לקבוצה גדולה יותר כתבו לבועז." });
  if (!/\S+\s+\S+/.test(name)) return reply(req, 400, { message: "צריך שם מלא, פרטי ומשפחה" });
  if (!/^05\d{8}$/.test(phone)) return reply(req, 400, { message: "מספר נייד לא תקין" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return reply(req, 400, { message: "מועד לא תקין" });

  await purge();
  const day = (await freeDays()).find((d) => d.date === date);
  if (!day || !day.times.includes(time)) return reply(req, 409, { message: "המועד הזה כבר לא פנוי. בחרו מועד אחר.", taken: true });

  const [y, m, d] = date.split("-").map(Number), [hh, mm] = time.split(":").map(Number);
  const start = zoned(y, m, d, hh, mm);
  const n5 = Math.max(5, n), food = kind !== "home" && b.food === true;
  const total = n5 * ((n5 <= 10 ? 120 : 100) + (food ? 20 : 0));
  const deposit = Math.min(DEPOSIT, total);
  const det = (b.details ?? {}) as Record<string, unknown>;
  const details = { age: clean(det.age, 40), kind: clean(det.kind, 40), area: clean(det.area, 40) };

  const { data: row, error } = await db.from("bookings").insert({
    status: "hold", kind, label: KINDS[kind], participants: n5, food, details,
    start_at: new Date(start).toISOString(), end_at: new Date(start + LEN * MIN).toISOString(), block_end: new Date(start + (LEN + GAP) * MIN).toISOString(),
    name, phone, total, deposit, hold_until: new Date(Date.now() + HOLD * MIN).toISOString(), source: clean(b.source, 20) || "site",
  }).select("*").single();
  if (error?.code === "23P01") return reply(req, 409, { message: "מישהו הזמין את המועד הזה ממש עכשיו. בחרו מועד אחר.", taken: true });
  if (error || !row) return reply(req, 500, { message: "שגיאה בשמירת ההזמנה" });

  const fail = async (why: unknown, msg: string) => {
    if (row.gcal_event_id) { try { await gcal("DELETE", `${events}/${row.gcal_event_id}`); } catch (_) { /* */ } }
    await db.from("bookings").update({ status: "failed", grow: { error: String(why).slice(0, 500) } }).eq("id", row.id);
    return reply(req, 502, { message: msg });
  };

  try {
    const ev = await gcal("POST", events, eventBody(row, false));
    row.gcal_event_id = ev.id;
    await db.from("bookings").update({ gcal_event_id: ev.id }).eq("id", row.id);
  } catch (x) { return fail(x, "היומן לא זמין כרגע. נסו שוב בעוד רגע או כתבו לבועז בוואטסאפ."); }

  if (MAKE_PAY) {
    const token = newToken();
    await db.from("bookings").update({ grow_process_id: `B${row.id}`, grow_process_token: token }).eq("id", row.id);
    try {
      const url = await makePayLink({
        kind: "booking", ref: `B${row.id}`, token,
        title: `מקדמה לסדנה ${row.id}`, productName: `מקדמה לסדנה · ${KINDS[kind]} · ${d}.${m} ${time}`,
        sum: deposit, vatType: VAT_TYPE, fullName: name, phone, email: "",
        successUrl: `${SITE}/book?booking=${row.ref}`,
        notifyUrl: `${env("SUPABASE_URL")}/functions/v1/booking?notify=1`,
      });
      return reply(req, 200, { url, ref: row.ref, total, deposit, participants: n5 });
    } catch (x) { return fail(x, "לא הצלחנו לפתוח את דף התשלום. נסו שוב או כתבו לבועז בוואטסאפ."); }
  }

  const f = new FormData();
  f.set("pageCode", env("GROW_PAGE_CODE"));
  f.set("userId", env("GROW_USER_ID"));
  f.set("sum", deposit.toFixed(2));
  f.set("chargeType", "1");
  f.set("description", `מקדמה · ${KINDS[kind]} · ${d}.${m} ${time}`);
  f.set("successUrl", `${SITE}/book?booking=${row.ref}`);
  f.set("cancelUrl", `${SITE}/book?booking=${row.ref}&pay=cancel`);
  f.set("notifyUrl", `${env("SUPABASE_URL")}/functions/v1/booking?notify=1`);
  f.set("pageField[fullName]", name);
  f.set("pageField[phone]", phone);
  f.set("cField1", `B${row.id}`);
  f.set("productData[0][catalogNumber]", String(row.id));
  f.set("productData[0][quantity]", "1");
  f.set("productData[0][price]", deposit.toFixed(2));
  f.set("productData[0][itemDescription]", `מקדמה לסדנה ${d}.${m} ${time}`);
  let j: { status?: number | string; data?: { url?: string; processId?: string | number; processToken?: string } };
  try {
    const r = await fetch(`${GROW}/api/light/server/1.0/createPaymentProcess`, { method: "POST", body: f });
    j = await r.json();
  } catch (x) { return fail(x, "דף התשלום לא זמין כרגע. נסו שוב בעוד רגע."); }
  if (String(j.status) !== "1" || !j.data?.url) return fail(JSON.stringify(j), "לא הצלחנו לפתוח את דף התשלום. נסו שוב או כתבו לבועז בוואטסאפ.");
  await db.from("bookings").update({ grow_process_id: String(j.data.processId), grow_process_token: String(j.data.processToken) }).eq("id", row.id);
  return reply(req, 200, { url: j.data.url, ref: row.ref, total, deposit, participants: n5 });
}

// ---------- Grow → server after payment ----------
async function readGrow(req: Request) {
  const top: Record<string, string> = {}, data: Record<string, string> = {};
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
    for (const [k, v] of (await req.formData()).entries()) {
      const m = k.match(/^data\[([^\]]+)\](?:\[([^\]]+)\])?$/);
      if (m) data[m[2] ?? m[1]] = String(v); else top[k] = String(v);
    }
  }
  return { top, data };
}
async function notify(req: Request) {
  const ok = (t = "ok") => new Response(t, { status: 200 });
  let msg: Awaited<ReturnType<typeof readGrow>>;
  try { msg = await readGrow(req); } catch { return ok("bad body"); }
  const d = { ...msg.top, ...msg.data };
  // payment link (Make): cField1 = B<booking id>, cField2 = its secret token; direct API: processId + processToken
  const ref = String(d.cField1 ?? "").trim(), viaLink = /^B\d+$/.test(ref);
  const pid = viaLink ? ref : String(d.processId ?? "").trim(), tok = viaLink ? String(d.cField2 ?? "").trim() : String(d.processToken ?? "").trim();
  if (!pid || !tok) return ok("ignored");
  const { data: b } = await db.from("bookings").select("*").eq("grow_process_id", pid).maybeSingle();
  if (!b || b.grow_process_token !== tok) return ok("unknown");

  const success = String(msg.top.status ?? "1") === "1" && !!d.transactionId;
  if (success && !["paid", "review", "done"].includes(b.status)) {
    const sumOk = Math.abs(Number(d.sum) - Number(b.deposit)) < 0.01;
    let status = sumOk ? "paid" : "review";
    const pay = { paid_at: new Date().toISOString(), grow_transaction_id: d.transactionId ?? null, asmachta: d.asmachta ?? null, grow: d, hold_until: null };
    // paid after the hold ran out: keep it only if the time is still free
    if (b.status !== "hold") {
      const s = Date.parse(b.start_at);
      let free = false;
      try { free = !(await busyBetween(s - GAP * MIN, s + (LEN + GAP) * MIN)).some((x) => x.s < s + (LEN + GAP) * MIN && x.e > s - GAP * MIN); } catch (_) { /* */ }
      if (!free) status = "review";
    }
    const { error } = await db.from("bookings").update({ status, ...pay }).eq("id", b.id);
    if (error) await db.from("bookings").update({ status: "review", ...pay }).eq("id", b.id).neq("status", "paid");
    else {
      try {
        const body = eventBody({ ...b, status }, true);
        if (status === "review") { body.summary = "⚠️ לבדיקה: שולם אחרי שהמועד התפנה · " + body.summary; body.colorId = "11"; }
        if (b.gcal_event_id && b.status === "hold") await gcal("PUT", `${events}/${b.gcal_event_id}`, body);
        else { const ev = await gcal("POST", events, body); await db.from("bookings").update({ gcal_event_id: ev.id }).eq("id", b.id); }
      } catch (_) { /* the booking is saved; the event can be fixed by hand */ }
    }
  } else if (!success && b.status === "hold") {
    // a failed attempt keeps the hold; it frees itself when the time runs out
    await db.from("bookings").update({ grow: d }).eq("id", b.id);
  }

  try {
    if (MAKE_PAY) await makeApprove(msg.data);
    else {
      const f = new FormData();
      f.set("pageCode", env("GROW_PAGE_CODE"));
      for (const [k, v] of Object.entries(msg.data)) f.set(k, v);
      await fetch(`${GROW}/api/light/server/1.0/approveTransaction`, { method: "POST", body: f });
    }
  } catch (_) { /* Grow keeps the payment either way */ }
  return ok();
}

// ---------- status + release (customer back from Grow) ----------
const REF = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function status(req: Request, ref: string) {
  if (!REF.test(ref)) return reply(req, 404, { message: "לא נמצא" });
  const { data: b } = await db.from("bookings").select("id,status,label,kind,participants,start_at,total,deposit,hold_until").eq("ref", ref).maybeSingle();
  if (!b) return reply(req, 404, { message: "לא נמצא" });
  const st = b.status === "hold" && b.hold_until && Date.parse(b.hold_until) < Date.now() ? "expired" : b.status;
  const s = Date.parse(b.start_at), p = local(s);
  return reply(req, 200, { status: st, id: b.id, label: b.label, kind: b.kind, participants: b.participants, date: ymd(p), time: hm(s), total: Number(b.total), deposit: Number(b.deposit) });
}
async function release(req: Request, ref: string) {
  if (!REF.test(ref)) return reply(req, 404, { message: "לא נמצא" });
  const { data: b } = await db.from("bookings").select("id,status,gcal_event_id").eq("ref", ref).maybeSingle();
  if (b?.status === "hold") {
    const { data: upd } = await db.from("bookings").update({ status: "cancelled" }).eq("id", b.id).eq("status", "hold").select("id");
    if (upd?.length && b.gcal_event_id) { try { await gcal("DELETE", `${events}/${b.gcal_event_id}`); } catch (_) { /* */ } }
  }
  return reply(req, 200, { ok: true });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (url.searchParams.has("notify")) return req.method === "POST" ? notify(req) : new Response("ok");
  if (!env("GOOGLE_SA_JSON") || !CAL) return reply(req, 503, { message: "היומן עוד לא חובר" });
  try {
    if (req.method === "GET") {
      const ref = url.searchParams.get("booking");
      if (ref) return await status(req, ref);
      await purge();
      const days = await freeDays(Math.min(HORIZON, Math.max(1, Number(url.searchParams.get("days")) || HORIZON)));
      return reply(req, 200, { tz: TZ, length: LEN, deposit: DEPOSIT, days });
    }
    if (req.method !== "POST") return reply(req, 405, { message: "method" });
    let b: Record<string, unknown>;
    try { b = await req.json(); } catch { return reply(req, 400, { message: "בקשה לא תקינה" }); }
    if (b.action === "release") return await release(req, String(b.ref ?? ""));
    if (b.action === "book") return await book(req, b);
    return reply(req, 400, { message: "פעולה לא מוכרת" });
  } catch (x) {
    console.error(x);
    return reply(req, 502, { message: "היומן לא זמין כרגע. נסו שוב בעוד רגע או כתבו לבועז בוואטסאפ." });
  }
});
