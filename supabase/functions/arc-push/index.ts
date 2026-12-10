// ══════════════════════════════════════════════════════════════════════
// Winter Arc — 아침 브리핑 · 저녁 체크인 알림 (Supabase Edge Function)
//
// 30분마다 cron 이 부른다. 사용자마다 arc_state 의 알림 설정과 pushPlan
// (앱이 7일치 문구를 미리 계산해 둔 것)을 보고, 지금 보낼 알림이 있으면
// arc_push 에 등록된 기기로 웹 푸시를 보낸다. 같은 날 같은 알림은 한 번만
// (arc_push_log). 로직은 앱에 있고, 여기서는 시간 맞춰 배달만 한다.
//
// 이틀 넘게 아무 기록이 없으면 아침 알림을 "다시 시작" 문구로 바꾼다.
// 저녁 체크인을 이미 했으면 저녁 알림은 보내지 않는다.
//
// 시크릿 (Edge Functions → Secrets)
//   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY  — FRIDAY Flow 와 같은 값을 그대로 쓴다
//   VAPID_SUBJECT (선택)                   — mailto:…
//   ARC_CRON_SECRET                        — cron 만 알고 있는 임의의 긴 문자열
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 자동 제공된다(서버 안에서만 쓰임).
//
// 호출
//   cron:  헤더 x-cron-secret: <ARC_CRON_SECRET>, 본문 {"action":"run"}
//   앱:    로그인 사용자 토큰으로 {"action":"status"} · {"action":"test"}
// verify_jwt 는 켠 채로 둔다 (cron 은 anon 키를 Bearer 로 보낸다).
// ══════════════════════════════════════════════════════════════════════
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "content-type": "application/json" } });

/* ── 한국 시간 ── */
function kstNow(): { day: string; min: number } {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)?.value || "00";
  return { day: `${g("year")}-${g("month")}-${g("day")}`, min: (+g("hour") % 24) * 60 + +g("minute") };
}
const toMin = (hhmm: unknown) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  return m ? +m[1] * 60 + +m[2] : null;
};
function addDays(d: string, n: number): string {
  const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 864e5);
  return t.toISOString().slice(0, 10);
}
/* 보낼 시각 ~ 29분 뒤까지면 지금 보낸다 (cron 이 :00·:30 에 돈다) */
const due = (now: number, at: number | null) => at != null && now >= at && now < at + 30;

/* 마지막으로 뭔가 기록한 날 */
function lastActive(data: any): string {
  let last = "";
  const days = data?.days || {};
  for (const [d, r] of Object.entries<any>(days)) {
    if (r && (r.checkin || (Array.isArray(r.meals) && r.meals.length) || r.sleep != null) && d > last) last = d;
  }
  for (const w of Array.isArray(data?.workouts) ? data.workouts : []) if (w?.date > last) last = w.date;
  return last;
}

type Msg = { slot: "morning" | "evening"; title: string; body: string; tag: string; url: string };

export function plan(data: any, day: string, min: number): Msg[] {
  const set = data?.settings?.push || {};
  if (!set.on) return [];
  const pp = (data?.pushPlan || {})[day] || {};
  const out: Msg[] = [];
  const mAt = toMin(set.morning) ?? 480;
  if (set.morningOn !== false && due(min, mAt)) {
    const last = lastActive(data);
    const gap = last ? Math.round((Date.parse(day) - Date.parse(last)) / 864e5) : 0;
    if (gap >= 3) {   // 이틀 넘게 기록이 없으면
      out.push({ slot: "morning", title: "FRIDAY · 다시 시작", body: `${gap - 1}일 쉬었어요. 괜찮아요 — 오늘은 최소 버전 20분이나 체크인 30초면 다시 궤도예요.`, tag: "arc-morning", url: "./#today" });
    } else {
      out.push({ slot: "morning", title: pp.morning?.title || "FRIDAY · 아침 브리핑", body: pp.morning?.body || "오늘 할 일 세 가지를 확인해요.", tag: "arc-morning", url: "./#today" });
    }
  }
  const eAt = toMin(pp.eveningAt) ?? toMin(set.evening) ?? 1290;
  if (set.eveningOn !== false && due(min, eAt) && !(data?.days?.[day]?.checkin)) {
    const meals = data?.days?.[day]?.meals || [];
    const p = meals.reduce((s: number, m: any) => s + (+m?.p || 0), 0);
    const t = +pp.protein || 0;
    const left = t ? Math.max(0, t - p) : 0;
    out.push({
      slot: "evening", title: "FRIDAY · 저녁 체크인",
      body: `30초면 돼요.${t ? (left > 0 ? ` 단백질 ${left}g 남았어요.` : " 단백질 목표 달성!") : ""}`,
      tag: "arc-evening", url: "./#today",
    });
  }
  return out;
}

/* ══════════════════════════════════════════════════════════════════
   웹 푸시 (RFC 8291 aes128gcm + RFC 8292 VAPID) — Web Crypto 로만 구현
   ══════════════════════════════════════════════════════════════════ */
const te = (x: string) => new TextEncoder().encode(x);
function b64uToBytes(v: string): Uint8Array {
  const t = String(v).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "=".repeat((4 - (t.length % 4)) % 4));
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
}
function bytesToB64u(b: ArrayBuffer | Uint8Array): string {
  const a = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function cat(...arrs: Uint8Array[]): Uint8Array {
  let n = 0; for (const a of arrs) n += a.length;
  const out = new Uint8Array(n);
  let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}
async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}
// 필요한 길이가 항상 32바이트 이하라 한 블록만 뽑으면 된다
async function hkdfExpand(prk: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> {
  return (await hmac(prk, cat(info, new Uint8Array([1])))).slice(0, len);
}

async function encryptPayload(p256dh: string, auth: string, plaintext: string): Promise<Uint8Array> {
  const uaPub = b64uToBytes(p256dh);
  const authSecret = b64uToBytes(auth);
  if (uaPub.length !== 65 || uaPub[0] !== 4) throw new Error("구독 키(p256dh) 형식이 올바르지 않아요");
  if (authSecret.length !== 16) throw new Error("구독 키(auth) 형식이 올바르지 않아요");

  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));

  const prkKey = await hmac(authSecret, shared);
  const ikm = await hkdfExpand(prkKey, cat(te("WebPush: info\0"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = await hkdfExpand(prk, te("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdfExpand(prk, te("Content-Encoding: nonce\0"), 12);

  const payload = te(plaintext);
  if (payload.length > 3800) throw new Error("알림 내용이 너무 길어요");
  const cekKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, tagLength: 128 }, cekKey, cat(payload, new Uint8Array([2]))));

  const header = new Uint8Array(21 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);   // 레코드 크기
  header[20] = 65;                                          // 공개키 길이
  header.set(asPub, 21);
  return cat(header, ct);
}

type Vapid = { pub: string; priv: CryptoKey; pubKey: CryptoKey; subject: string };
async function loadVapid(): Promise<Vapid> {
  const pub = (Deno.env.get("VAPID_PUBLIC_KEY") || "").trim();
  const privB64 = (Deno.env.get("VAPID_PRIVATE_KEY") || "").trim();
  if (!pub || !privB64) throw new Error("VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY 시크릿이 없어요");
  const pubBytes = b64uToBytes(pub);
  if (pubBytes.length !== 65 || pubBytes[0] !== 4) {
    throw new Error("VAPID_PUBLIC_KEY 형식이 올바르지 않아요 (65바이트 비압축 키여야 해요)");
  }
  const d = b64uToBytes(privB64);
  if (d.length !== 32) throw new Error("VAPID_PRIVATE_KEY 형식이 올바르지 않아요 (32바이트여야 해요)");

  const jwk = {
    kty: "EC", crv: "P-256", ext: true,
    x: bytesToB64u(pubBytes.slice(1, 33)), y: bytesToB64u(pubBytes.slice(33, 65)), d: bytesToB64u(d),
  };
  const MISMATCH = "VAPID 공개키와 비밀키가 한 쌍이 아니에요 (키를 새로 발급해 앱과 서버 양쪽을 함께 교체해주세요)";
  // 짝이 아닌 키는 대부분 여기서 'Invalid keyData' 로 거절된다 — 알아볼 수 있는 말로 바꿔준다
  let priv: CryptoKey;
  try {
    priv = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  } catch { throw new Error(MISMATCH); }
  const pubKey = await crypto.subtle.importKey("raw", pubBytes, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);

  // 런타임이 위에서 걸러주지 않는 경우를 대비해 서명·검증으로 한 번 더 확인한다
  const probe = te("winter-arc-vapid-selftest");
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, probe);
  if (!(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pubKey, sig, probe))) {
    throw new Error(MISMATCH);
  }
  return { pub, priv, pubKey, subject: Deno.env.get("VAPID_SUBJECT") || "mailto:noreply@example.com" };
}

async function sendPush(v: Vapid, sub: any, payload: string) {
  const endpoint = String(sub?.endpoint || "");
  if (!/^https:\/\//.test(endpoint)) throw new Error("구독 endpoint 가 올바르지 않아요");
  const body = await encryptPayload(sub?.keys?.p256dh, sub?.keys?.auth, payload);

  const h = bytesToB64u(te(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const c = bytesToB64u(te(JSON.stringify({
    aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: v.subject,
  })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, v.priv, te(h + "." + c));

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Authorization": `vapid t=${h}.${c}.${bytesToB64u(sig)}, k=${v.pub}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "TTL": "86400",
    },
    body,
  });
  const text = res.ok ? "" : (await res.text().catch(() => "")).slice(0, 200);
  return { status: res.status, ok: res.status >= 200 && res.status < 300, detail: text };
}

/* ── 호출자 판별 ── */
function jwtPayload(token: string): Record<string, unknown> {
  try {
    const p = token.split(".")[1];
    const b = p.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b + "=".repeat((4 - (b.length % 4)) % 4)));
  } catch { return {}; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return json({ error: "서버 설정이 완료되지 않았어요" }, 500);
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

    let action = "run";
    try { action = String(((await req.json()) || {}).action || "run"); } catch { /* 본문 없음 */ }

    const cronSecret = Deno.env.get("ARC_CRON_SECRET") || "";
    const isCron = !!cronSecret && req.headers.get("x-cron-secret") === cronSecret;
    const p = jwtPayload((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));
    const userId = p.role === "authenticated" ? String(p.sub || "") : "";
    if (!isCron && !userId) return json({ error: "로그인이 필요해요" }, 401);

    let vapid: Vapid | null = null, vapidError = "";
    try { vapid = await loadVapid(); } catch (e) { vapidError = String((e as Error)?.message || e); }

    const sendTo = async (uid: string, payload: string) => {
      const { data: subs } = await admin.from("arc_push").select("id,subscription").eq("user_id", uid);
      const res: { ok: boolean; status: number; detail: string }[] = [];
      for (const s of subs || []) {
        try {
          const r = await sendPush(vapid as Vapid, s.subscription, payload);
          if (!r.ok && (r.status === 404 || r.status === 410)) await admin.from("arc_push").delete().eq("id", s.id);
          res.push(r);
        } catch (e) { res.push({ ok: false, status: 0, detail: String((e as Error)?.message || e) }); }
      }
      return res;
    };

    if (!isCron && action === "status") {
      const { count } = await admin.from("arc_push").select("id", { count: "exact", head: true }).eq("user_id", userId);
      return json({ ok: true, vapidReady: !!vapid, vapidError, vapidPublic: vapid ? vapid.pub : "", devices: count || 0, cronReady: !!cronSecret, now: kstNow() });
    }
    if (!isCron && action === "test") {
      if (!vapid) return json({ ok: false, error: vapidError }, 400);
      const r = await sendTo(userId, JSON.stringify({ title: "FRIDAY · 테스트", body: "알림이 잘 도착했어요, 보스.", tag: "arc-test", url: "./" }));
      if (!r.length) return json({ ok: false, error: "이 계정에 등록된 기기가 없어요. 먼저 「알림 켜기」를 눌러 주세요" }, 400);
      return json({ ok: r.some((x) => x.ok), sent: r.filter((x) => x.ok).length, tried: r.length, results: r });
    }
    if (!isCron) return json({ error: "알 수 없는 요청이에요" }, 400);

    /* ── cron: 지금 보낼 알림 ── */
    if (!vapid) return json({ ok: false, error: vapidError }, 500);
    const now = kstNow();
    const { data: subsAll } = await admin.from("arc_push").select("user_id");
    const users: string[] = [...new Set<string>((subsAll || []).map((s: any) => String(s.user_id)))];
    let sent = 0, skipped = 0;
    const errors: string[] = [];
    for (const uid of users) {
      const { data: row } = await admin.from("arc_state").select("data").eq("user_id", uid).maybeSingle();
      if (!row) continue;
      for (const m of plan(row.data, now.day, now.min)) {
        // 같은 날 같은 알림은 한 번만
        const { error: dup } = await admin.from("arc_push_log").insert({ user_id: uid, day: now.day, slot: m.slot });
        if (dup) { skipped++; continue; }
        const r = await sendTo(uid, JSON.stringify({ title: m.title, body: m.body, tag: m.tag, url: m.url }));
        sent += r.filter((x) => x.ok).length;
        r.filter((x) => !x.ok).slice(0, 2).forEach((x) => errors.length < 5 && errors.push(`${x.status} ${x.detail}`));
      }
    }
    // 오래된 기록 정리 (14일)
    await admin.from("arc_push_log").delete().lt("day", addDays(now.day, -14));
    return json({ ok: true, at: now, users: users.length, sent, skipped, errors });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
