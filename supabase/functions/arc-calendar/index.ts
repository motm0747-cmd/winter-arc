// ══════════════════════════════════════════════════════════════════════
// Winter Arc — 캘린더 프록시 (Supabase Edge Function)
//
// 애플·구글 캘린더의 공개 iCal 링크는 브라우저에서 바로 읽을 수 없다(CORS).
// 이 함수가 대신 받아서 텍스트 그대로 돌려준다. 해석은 앱(js/ics.js)이 한다.
//
// 안전장치
//  · 로그인한 사용자만 호출 (verify_jwt 기본값 그대로 켜 두기)
//  · 애플 iCloud·구글 캘린더 주소만 허용 — 아무 주소나 대신 받아 주는 통로가 되지 않게
//  · 10초 제한, 3MB 제한, iCalendar 형식이 아니면 거절
//
// 배포(대시보드): Edge Functions → Deploy a new function → 이름 arc-calendar →
//                이 코드 붙여넣기 → Deploy. 시크릿은 필요 없다.
// ══════════════════════════════════════════════════════════════════════

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

const ALLOWED = [/^p\d+-caldav\.icloud\.com$/i, /^caldav\.icloud\.com$/i, /^calendar\.google\.com$/i];
const MAX_BYTES = 3 * 1024 * 1024;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST 만 지원해요" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    let raw = String(body?.url || "").trim();
    if (!raw) return json({ error: "캘린더 링크가 없어요" }, 400);
    raw = raw.replace(/^webcals?:\/\//i, "https://");

    let url: URL;
    try { url = new URL(raw); } catch { return json({ error: "링크 형식이 올바르지 않아요" }, 400); }
    if (url.protocol !== "https:") return json({ error: "https 링크만 지원해요" }, 400);
    if (!ALLOWED.some((re) => re.test(url.hostname))) {
      return json({ error: "애플 iCloud 공개 캘린더나 구글 캘린더 iCal 링크만 쓸 수 있어요" }, 400);
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10_000);
    let r: Response;
    try {
      r = await fetch(url.toString(), { signal: ctrl.signal, redirect: "follow", headers: { accept: "text/calendar, */*" } });
    } catch (e) {
      return json({ error: (e as Error)?.name === "AbortError" ? "캘린더 서버가 응답하지 않아요 (10초)" : "캘린더를 받아오지 못했어요" }, 502);
    } finally {
      clearTimeout(timer);
    }
    // 리디렉션 끝도 허용된 곳이어야 한다
    try {
      const final = new URL(r.url || url.toString());
      if (!ALLOWED.some((re) => re.test(final.hostname))) return json({ error: "허용되지 않은 주소로 이동했어요" }, 400);
    } catch { /* r.url 이 비어 있으면 원래 주소 기준 */ }
    if (!r.ok) return json({ error: r.status === 404 ? "캘린더를 찾을 수 없어요 — 공개 설정과 링크를 확인해 주세요" : `캘린더 서버 오류 ${r.status}` }, 502);

    const len = Number(r.headers.get("content-length") || 0);
    if (len > MAX_BYTES) return json({ error: "캘린더가 너무 커요" }, 413);
    const text = await r.text();
    if (text.length > MAX_BYTES) return json({ error: "캘린더가 너무 커요" }, 413);
    if (!/BEGIN:VCALENDAR/.test(text.slice(0, 2000))) return json({ error: "iCalendar 형식이 아니에요" }, 502);

    return json({ ics: text });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
