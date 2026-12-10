/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc — 서비스워커
 * 앱 껍데기는 캐시해서 오프라인에도 뜨게 하고, Supabase 호출은 절대 캐시하지 않는다.
 * 파일을 바꾸면 CACHE 이름을 js/version.js 의 VERSION 과 같이 올린다 — 이전 캐시는 자동으로 지워진다.
 * ═══════════════════════════════════════════════════════════════════════ */
const CACHE = 'winter-arc-2026.12.10-c';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './config.js', './sync.js', './vendor/supabase.js',
  './css/app.css',
  './js/app.js', './js/core.js', './js/arc.js', './js/health.js', './js/plan.js', './js/coach.js',
  './js/quotes.js', './js/ics.js', './js/calendars.js', './js/ui.js', './js/friday.js', './js/nutrition.js', './js/money.js', './js/mind.js', './js/version.js', './js/push.js', './js/feedback.js',
  './js/views/today.js', './js/views/train.js', './js/views/food.js', './js/views/week.js', './js/views/routine.js', './js/views/chat.js', './js/views/money.js', './js/views/mind.js', './js/views/hub.js',
  './js/views/me.js', './js/views/checkin.js', './js/views/onboard.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/apple-touch-icon.png'
];
const STATIC_HOSTS = ['cdn.jsdelivr.net'];
const NET_WAIT = 3500;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function put(req, res) {
  if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
  return res;
}

/* 네트워크 우선 — 신호가 약하면 3.5초 뒤 캐시로 먼저 띄운다 */
function netFirst(req) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done && r) { done = true; resolve(r); } };
    const fromCache = () => caches.match(req, { ignoreSearch: true }).then((m) => m || caches.match('./index.html'));
    const timer = setTimeout(() => fromCache().then(finish), NET_WAIT);
    // GitHub Pages 는 파일을 10분 동안 브라우저 캐시에 두라고 한다 → 새 버전이 늦게 보인다. 항상 서버에 확인.
    const fresh = req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req, { cache: 'no-cache' });
    fresh.then((r) => { clearTimeout(timer); finish(put(req, r)); })
      .catch(() => { clearTimeout(timer); fromCache().then((m) => finish(m || Response.error())); });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) { e.respondWith(netFirst(req)); return; }
  if (STATIC_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.match(req).then((m) => m || fetch(req).then((r) => put(req, r))));
  }
  // 그 밖(Supabase 등)은 서비스워커가 관여하지 않는다
});

/* ── 알림 받기 → 표시 ── */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Winter Arc', {
    body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    tag: d.tag || 'winter-arc', renotify: true, data: { url: d.url || './' }
  }));
});
/* ── 알림 누르기 → 앱 열기 ── */
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { if ('navigate' in c) c.navigate(url).catch(() => {}); return c.focus(); } }
    if (self.clients.openWindow) return self.clients.openWindow(url);
  }));
});
