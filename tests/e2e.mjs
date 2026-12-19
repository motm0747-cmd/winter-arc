/* 전 화면 훑기 — 아이폰 화면 크기에서 모든 탭·시트를 여러 날짜·데이터로 열어
 * 깨진 글자(NaN·undefined…)와 예외를 잡는다. 주요 흐름(처음 시작, 놓친 날 조정,
 * 세트 기록, 식사 기록, 회고)도 실제로 눌러 본다.
 * 실행: node tests/run.mjs  (정적 서버를 직접 띄운다) */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = process.env.ARC_BASE || 'http://127.0.0.1:8311';
const SHOTS = process.env.ARC_SHOTS || '';
const BAD = /NaN|undefined|Infinity|\[object Object\]|null(?![a-z])/;

const device = devices['iPhone 15 Pro Max'] || devices['iPhone 14 Pro Max'] || devices['iPhone 13 Pro Max'];
let failures = 0;
const results = [];
async function step(name, fn) {
  try { await fn(); results.push(`  ✓ ${name}`); }
  catch (e) { failures++; results.push(`  ✗ ${name}\n      ${String(e.message || e).split('\n').slice(0, 6).join('\n      ')}`); }
  console.log(results[results.length - 1]);
}

/* ── 데이터 ── */
function richState() {
  const s = {
    v: 1,
    profile: { setupDone: true, name: '보스', birthYear: 2005, sex: 'M', heightCm: 180, weeklySessions: 5, split: ['chest', 'back', 'legs', 'chest', 'back'], proteinTarget: null, ptLeft: 6 },
    settings: { icsUrl: '', ai: true, shiftWords: ['알바', '근무', '과외', '영화관'], tutorWords: ['과외'], foods: null },
    inbody: [{ id: 'i1', date: '2026-11-09', weight: 80, smm: 34.0, fatPct: 20.0 }, { id: 'i2', date: '2027-01-20', weight: 76.4, smm: 35.4, fatPct: 17.1 }],
    weights: [], workouts: [], shifts: [], resets: [], weeks: {}, days: {}, friday: {}
  };
  const add = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const splits = ['chest', 'back', 'legs', 'chest', 'back'];
  for (let i = 0; i < 70; i++) {
    const d = add('2026-12-18', i);
    if (i % 7 !== 2 && i % 7 !== 6 && i % 11 !== 5) {
      const sp = splits[i % 5];
      s.workouts.push({ id: 'w' + i, date: d, split: sp, pt: i < 10 && i % 3 === 0, sets: [
        { ex: sp === 'legs' ? '스쿼트' : sp === 'back' ? '랫풀다운' : '벤치프레스', w: 60 + Math.floor(i / 7) * 2.5, r: 8 + (i % 3), rpe: '8' },
        { ex: sp === 'legs' ? '스쿼트' : sp === 'back' ? '랫풀다운' : '벤치프레스', w: 60 + Math.floor(i / 7) * 2.5, r: 8, rpe: null }
      ], cardio: sp === 'legs' ? 0 : 25, abs: true, extra: [] });
    }
    if (i % 4 !== 3) s.days[d] = { meals: [{ id: 'm' + i, slot: '점심', kind: i % 7 === 6 ? 'free' : i % 5 === 0 ? 'normal' : 'clean', p: 50 + (i % 4) * 30, items: ['닭가슴살 1팩 ×2'], memo: '' }], checkin: { mood: 1 + (i % 5), energy: 3, stress: 2, note: '<b>메모</b>' }, sleep: 6 + (i % 3) };
    s.weights.push({ id: 'k' + i, date: d, kg: Math.round((78 - i * 0.03) * 10) / 10 });
    if (i % 7 === 1) s.shifts.push({ id: 'sh' + i, date: d, kind: 'work', start: '18:00', end: '23:00', label: '영화관' });
    if (i % 7 === 3) s.shifts.push({ id: 'st' + i, date: d, kind: 'tutor', start: '19:00', end: '21:00', label: '수학' });
  }
  return s;
}
function missedState() {
  const s = richState();
  s.workouts = s.workouts.filter((w) => w.date < '2026-12-21');
  Object.keys(s.days).forEach((d) => { if (d >= '2026-12-21') delete s.days[d]; });
  return s;
}

async function open(browser, { now, state, raw, hash = '' }) {
  const ctx = await browser.newContext({ ...device, deviceScaleFactor: SHOTS ? 2 : 1 });
  ctx.setDefaultTimeout(6000);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.route('**/*', (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  await page.addInitScript(([n, st, rw]) => {
    globalThis.__ARC_NOW = n;
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      if (rw != null) localStorage.setItem('arc_v1', rw);
      else if (st) localStorage.setItem('arc_v1', JSON.stringify(st));
    }
  }, [now, state || null, raw ?? null]);
  await page.goto(`${BASE}/index.html${hash}`);
  await page.waitForSelector('#view > *');
  return { ctx, page, errors };
}

async function scan(page, where) {
  const txt = await page.evaluate(() => document.body.innerText);
  const m = BAD.exec(txt);
  assert.ok(!m, `${where}: 화면에 '${m && m[0]}' — …${m ? txt.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\n/g, ' ') : ''}…`);
}
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false }); }
const SUB = { today: 'today', week: 'today', money: 'life', mind: 'life' };
async function tab(page, v) {
  if (!SUB[v]) return page.click(`.tabbar [data-v="${v}"]`);
  await page.click(`.tabbar [data-v="${SUB[v]}"]`);
  await page.click(`.subtabs [data-v="${v}"]`);
}
async function closeSheet(page) { if (await page.$('#sheet-root.on')) { await page.click('.sheet-back', { position: { x: 10, y: 10 } }); } }

const browser = await chromium.launch();

/* 1) 처음 시작 */
await step('처음 시작 4단계 → 오늘 화면', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2026-12-09T09:00:00' });
  await page.waitForSelector('.onboard');
  await shot(page, '01-onboard');
  await page.click('[data-act="ob-next"]');
  await page.click('[data-act="ob-save1"]');            // 빈 값 → 막아야 함
  assert.ok(await page.$('.onboard'), '빈 값으로 넘어가면 안 됨');
  await page.fill('#ob-by', '2005'); await page.fill('#ob-h', '180');
  await page.fill('#ob-w', '80'); await page.fill('#ob-m', '34.0'); await page.fill('#ob-f', '20.0');
  await page.click('[data-act="ob-save1"]');
  await page.waitForSelector('#ob-ws');
  await page.fill('#ob-pt', '8');
  await page.click('[data-act="ob-save2"]');
  await page.waitForSelector('[data-act="ob-done"]');
  const txt = await page.innerText('.onboard');
  assert.match(txt, /기본 4회/); assert.match(txt, /도전 5회/);
  await page.click('[data-act="ob-done"]');
  await page.waitForSelector('.hero');
  const t = await page.innerText('#view');
  assert.match(t, /D-12/); assert.match(t, /12월 21일\(월\) Winter Arc 시작 · 71일/); assert.match(t, /오늘의 세 가지/); assert.match(t, /단백질 0 \/ 160g/);
  await scan(page, '오늘(처음)');
  await shot(page, '02-today-first');
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')));
  assert.equal(st.profile.ptLeft, 8); assert.equal(st.inbody.length, 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* 2) 전 화면 훑기 — 날짜 × 데이터 */
const DATES = ['2026-12-09T08:00:00', '2026-12-18T08:00:00', '2026-12-27T21:00:00', '2027-01-12T08:00:00', '2027-02-03T13:00:00', '2027-02-28T22:00:00', '2027-03-01T08:00:00', '2027-03-05T08:00:00', '2027-01-04T02:30:00'];
for (const now of DATES) {
  await step(`전 화면 훑기 ${now}`, async () => {
    const { ctx, page, errors } = await open(browser, { now, state: richState() });
    for (const v of ['today', 'train', 'food', 'week', 'money', 'mind', 'me']) {
      await tab(page, v); await page.waitForTimeout(30);
      await scan(page, `${now} ${v}`);
    }
    // 시트 전부
    const sheets = [
      ['today', '[data-act="checkin"]'], ['food', '[data-act="f-add"]'], ['week', '[data-act="w-targets"]'],
      ['week', '[data-act="w-day"]:not([disabled])'], ['week', '[data-act="w-shift"]'], ['week', '[data-act="w-mind"]'],
      ['week', '[data-act="open-review"]'], ['me', '[data-act="m-inbody"]'], ['money', '[data-act="mo-goal-edit"]'], ['mind', '[data-act="mi-test"]'], ['food', '[data-act="f-manual"]'], ['train', '[data-act="t-check"]'], ['today', '[data-act="hard"]'],
      ['today', '[data-act="open-review"]'], ['today', '[data-act="rc-reason"]']
    ];
    for (const [v, sel] of sheets) {
      await tab(page, v);
      const el = await page.$(sel);
      if (!el) continue;
      await el.click();
      await page.waitForTimeout(30);
      if (await page.$('#sheet-root.on')) { await scan(page, `${now} 시트 ${sel}`); await closeSheet(page); }
    }
    // 지난 주 돌아보기
    await tab(page, 'week');
    for (let i = 0; i < 3; i++) { const b = await page.$('[data-act="w-nav"][data-v="-7"]:not([disabled])'); if (!b) break; await b.click(); await scan(page, `${now} 지난주 ${i}`); }
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

/* 3) 놓친 날 → 다시 맞추기 */
await step('놓친 날 → 이유 → 추천 선택 → 카드 사라짐', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2026-12-23T08:30:00', state: missedState() });
  await page.waitForSelector('#recover');
  const t = await page.innerText('#recover');
  assert.match(t, /이틀 연속|세션이 비어/);
  await shot(page, '03-recover');
  await page.click('[data-act="rc-reason"][data-v="time"]');
  await page.waitForSelector('.opt.rec');
  const rec = await page.innerText('.opt.rec');
  assert.match(rec, /최소 버전/);                          // 이틀 연속 → 오늘 아주 작게
  await shot(page, '04-recover-options');
  await page.click('.opt.rec');
  await page.waitForTimeout(50);
  assert.equal(await page.$('#recover'), null);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')));
  assert.equal(st.weeks['2026-12-21'].plan['2026-12-23'], 'full');
  assert.equal(st.resets.length, 2);
  assert.match(await page.innerText('#view'), /최소 버전 20분/);
  // 다시 열어도 묻지 않는다
  await page.reload(); await page.waitForSelector('.hero');
  assert.equal(await page.$('#recover'), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step("'사실 했어요' → 어제 날짜로 운동 기록", async () => {
  const { ctx, page, errors } = await open(browser, { now: '2026-12-22T09:00:00', state: missedState() });
  await page.click('[data-act="rc-did"]');
  await page.waitForSelector('.ex');
  assert.match(await page.innerText('#view'), /어제/);
  const card = page.locator('.ex').first();
  await card.locator('[data-f=w]').fill('60'); await card.locator('[data-f=r]').fill('8');
  await card.locator('[data-act="t-add"]').click();
  await page.waitForSelector('.done-line');
  await tab(page, 'today');
  assert.equal(await page.$('#recover'), null, '기록하면 놓친 날이 아니다');
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* 4) 운동 기록 */
await step('세트 기록 → 다음 세트 미리 채움 → 지우기', async () => {
  const st = richState(); st.workouts = st.workouts.filter((w) => w.date !== '2027-01-12');
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T18:00:00', state: st });
  await tab(page, 'train');
  assert.equal(await page.$('.done-line'), null);
  const card = page.locator('.ex').first();
  await card.locator('[data-f=w]').fill('70'); await card.locator('[data-f=r]').fill('9');
  await card.locator('select[data-f=rpe]').selectOption('8');
  await card.locator('[data-act="t-add"]').click();
  await page.waitForSelector('.done-line');
  const c2 = page.locator('.ex').first();
  assert.equal(await c2.locator('[data-f=w]').inputValue(), '70');
  assert.match(await c2.innerText(), /70kg × 9/);
  await card.locator('[data-f=r]').fill('0');
  await page.locator('.ex').first().locator('[data-act="t-add"]').click();     // 0회 → 거절
  assert.equal((await page.locator('.ex').first().locator('.sets li').count()), 1);
  await shot(page, '05-train');
  await page.locator('.ex').first().locator('[data-act="t-del"]').click();
  assert.equal(await page.$('.done-line'), null);
  await page.fill('[data-act-change="t-cardio"]', '25'); await page.locator('[data-act-change="t-cardio"]').dispatchEvent('change');
  await page.waitForSelector('.done-line');
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* 5) 식사 기록 */
await step('식사 기록 → 단백질 합계 → 오늘의 세 가지 반영', async () => {
  const st = richState(); delete st.days['2027-01-13'];
  const { ctx, page, errors } = await open(browser, { now: '2027-01-13T12:30:00', state: st });
  await tab(page, 'food');
  await page.click('[data-act="f-add"]');
  await page.click('[data-food="chicken"]'); await page.click('[data-food="chicken"]'); await page.click('[data-food="egg"]');
  assert.equal(await page.innerText('#f-sum'), '52g · 300kcal');
  await shot(page, '06-food-add');
  await page.click('#f-save');
  await page.waitForTimeout(50);
  assert.match(await page.innerText('#view'), /단백질 52 \/ 155g · 약 300/);
  await tab(page, 'today');
  assert.match(await page.innerText('.todo'), /단백질 52 \/ 155g/);
  await tab(page, 'food'); await shot(page, '07-food');
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* 6) 이번 주 — 근무 추가 → 재배치, 목표 과욕 경고, 회고 */
await step('근무 추가 → 운동 재배치 · 목표 과욕 경고 · 회고 저장', async () => {
  const st = richState();
  st.workouts = st.workouts.filter((w) => w.date < '2027-01-11');       // 미래 기록은 없어야 실제와 같다
  st.shifts = st.shifts.filter((x) => x.date < '2027-01-11');
  const { ctx, page, errors } = await open(browser, { now: '2027-01-11T09:00:00', state: st });
  await tab(page, 'week');
  await shot(page, '08-week');
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')).weeks['2027-01-11'].plan);
  await page.click('[data-act="w-shift"][data-v="2027-01-12"]');
  await page.fill('#sh-s', '10:00'); await page.fill('#sh-e', '19:00');
  await page.click('#sh-save');
  await page.waitForTimeout(50);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')).weeks['2027-01-11'].plan);
  assert.equal(after['2027-01-12'], 'rest', `9시간 근무 날은 휴식이어야 — 전 ${JSON.stringify(before)} 후 ${JSON.stringify(after)}`);
  await page.click('[data-act="w-targets"]');
  const plus = page.locator('[data-stepper="b-workout"] [data-step="1"]');
  for (let i = 0; i < 3; i++) await plus.click();
  assert.match(await page.innerText('#ow-workout'), /지난주 실적/);
  await closeSheet(page);
  // 지난주 회고
  await tab(page, 'today');
  const rv = await page.$('[data-act="open-review"]');
  assert.ok(rv, '월요일엔 지난주 회고를 묻는다');
  await rv.click();
  await page.waitForSelector('#rv-save');
  await shot(page, '09-review');
  await page.click('#rv-save');
  const st2 = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')));
  assert.ok(st2.weeks['2027-01-04'].review);
  assert.equal(await page.$('[data-act="open-review"]'), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* 7) 체크인 */
await step('저녁 체크인 → 저장 → 다음 날 브리핑에 반영', async () => {
  const st = richState(); delete st.days['2027-01-13'];
  const { ctx, page, errors } = await open(browser, { now: '2027-01-13T22:00:00', state: st });
  await page.click('[data-act="checkin"]');
  await page.click('[data-seg="mood"] [data-v="2"]');
  await page.fill('#ci-note', '피곤했다');
  await shot(page, '10-checkin');
  await page.click('#ci-save');
  const s2 = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')).days['2027-01-13'].checkin);
  assert.equal(s2.mood, 2); assert.equal(s2.note, '피곤했다');
  assert.match(await page.innerText('.todo'), /저녁 체크인\s*완료/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* 8) 깨진 저장소 · 오래된 모양 */
for (const raw of ['{not json', '"text"', '[]', JSON.stringify({ profile: { setupDone: true }, workouts: 'x', days: { a: 1 }, weeks: { '2027-01-11': { plan: null } } })]) {
  await step(`깨진 저장소에서도 뜬다: ${raw.slice(0, 24)}`, async () => {
    const { ctx, page, errors } = await open(browser, { now: '2027-01-14T09:00:00', raw });
    for (const v of ['today', 'train', 'food', 'week', 'money', 'mind', 'me']) {
      if (await page.$('.onboard')) break;
      await tab(page, v); await scan(page, `깨진 ${v}`);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

/* 9) 낮은 기분이 사흘 이어지면 */
await step('기분 낮은 날이 사흘 → 부드러운 안내와 상담 번호', async () => {
  const st = richState();
  ['2027-01-11', '2027-01-12', '2027-01-13'].forEach((d) => { st.days[d] = { meals: [], checkin: { mood: 1, energy: 2, stress: 4 } }; });
  const { ctx, page, errors } = await open(browser, { now: '2027-01-14T09:00:00', state: st });
  const t = await page.innerText('#view');
  assert.match(t, /109/); assert.match(t, /목표를 조금 내려놓아도/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* 10) 나 — 프로필 저장 검증 */
await step('프로필 잘못된 값은 거절, 정상 값은 저장', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2027-01-14T09:00:00', state: richState() });
  await tab(page, 'me');
  await shot(page, '11-me');
  await page.fill('#p-h', '999');
  await page.click('[data-act="m-profile"]');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')).profile.heightCm), 180);
  await page.fill('#p-h', '186'); await page.selectOption('#p-ws', '4');
  await page.click('[data-act="m-profile"]');
  const p = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')).profile);
  assert.equal(p.heightCm, 186); assert.equal(p.weeklySessions, 4); assert.equal(p.split.length, 4);
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('루틴 편집 → 저장 → 운동 화면 반영 · FRIDAY 루틴 점검', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T18:00:00', state: richState() });
  await tab(page, 'train');
  await page.click('[data-act="t-split"][data-v="legs"]').catch(() => {});
  await page.click('[data-act="t-routine"]');
  await page.waitForSelector('.rt-row');
  // 하체로 바꿔서 편집
  await page.click('[data-rt-split="legs"]');
  await page.waitForSelector('.sheet-title:has-text("하체")');
  const n0 = await page.locator('.rt-row').count();
  await page.click('#rt-add');
  await page.locator('.rt-row').last().locator('[data-k="ex"]').fill('루마니안 데드리프트');
  await page.locator('.rt-row').last().locator('[data-k="sets"]').fill('3');
  // 스쿼트(마지막에서 두 번째)를 맨 위로
  for (let i = 0; i < n0 - 1; i++) {
    const rows = page.locator('.rt-row');
    const idx = await rows.evaluateAll((els) => els.findIndex((e) => e.querySelector('[data-k=ex]').value === '스쿼트'));
    await rows.nth(idx).locator('[data-mv="-1"]').click();
  }
  assert.equal(await page.locator('.rt-row').first().locator('[data-k="ex"]').inputValue(), '스쿼트');
  await shot(page, '12-routine-edit');
  await page.click('#rt-save');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')).settings.routines.legs.map((x) => x.ex));
  assert.deepEqual(saved, ['스쿼트', '레그컬', '레그익스텐션', '루마니안 데드리프트']);
  // 같은 이름 두 번 → 거절
  await page.click('[data-act="t-routine"]');
  await page.click('[data-rt-split="chest"]');
  await page.locator('.rt-row').nth(1).locator('[data-k="ex"]').fill('머신 체스트프레스');
  await page.click('#rt-save');
  assert.ok(await page.$('#sheet-root.on'), '중복 이름은 저장되면 안 됨');
  await closeSheet(page);
  // 루틴 점검
  await page.click('[data-act="t-check"]');
  await page.waitForSelector('.rc-vol');
  const txt = await page.locator('.sheet-body').innerText();
  assert.match(txt, /햄스트링/); assert.doesNotMatch(txt, /스쿼트가 고립 운동 뒤/);
  await shot(page, '13-routine-check');
  await page.click('#rc-ask');                                  // 로그인 안 됨 → 안내만
  await scan(page, '루틴 점검');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('캘린더 여러 개 연결 → 근무 자동 반영 → 역할 변경 → 해제', async () => {
  const st = richState(); st.shifts = [];
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T09:00:00', state: st });
  // 서버 함수 대신 가짜 응답
  await page.evaluate(() => {
    const ics = (title, d, s, e) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', `UID:${title}${d}`, `SUMMARY:${title}`, `DTSTART;TZID=Asia/Seoul:${d}T${s}00`, `DTEND;TZID=Asia/Seoul:${d}T${e}00`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const feeds = { a: ics('영화관', '20270113', '1800', '2300'), b: ics('치과', '20270112', '1000', '1100') };
    window.Sync.aiReady = () => true;
    window.Sync.client = { functions: { invoke: async (n, { body }) => (body.url.endsWith('/bad') ? { data: { error: '캘린더 링크를 찾을 수 없어요' } } : { data: { ics: feeds[body.url.slice(-1)] } }) } };
  });
  await tab(page, 'me');
  const add = async (name, url) => {
    if (!(await page.isVisible('#m-cal-name'))) await page.click('details summary');
    await page.fill('#m-cal-name', name); await page.fill('#m-cal-url', url);
    await page.click('[data-act="m-cal-add"]');
    await page.waitForFunction((u) => JSON.parse(localStorage.getItem('arc_v1')).settings.calendars.some((c) => c.url === u), url);
  };
  await add('아르바이트', 'webcal://p01-caldav.icloud.com/published/a');
  await add('개인', 'webcal://p01-caldav.icloud.com/published/b');
  await add('고장', 'webcal://p01-caldav.icloud.com/published/bad');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).shifts.length === 1);
  const cals = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')).settings.calendars.map((c) => c.role));
  assert.deepEqual(cals, ['work', 'auto', 'auto']);
  await page.waitForSelector('.cal-list .warn-t');
  await shot(page, '14-calendars');
  await scan(page, '캘린더 목록');
  // 오늘 브리핑에 개인 일정이 보인다
  await tab(page, 'today');
  assert.match(await page.locator('#view').textContent(), /치과 \[개인\]/);
  // 이번 주에 근무가 자동으로
  await tab(page, 'week');
  assert.match(await page.locator('#view').innerText(), /근무 18:00–23:00/);
  // 역할을 '브리핑에만'으로 → 근무 빠짐
  await tab(page, 'me');
  await page.locator('[data-act-change="m-cal-role"]').first().selectOption('info');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).shifts.length === 0);
  // 해제
  await page.locator('[data-act="m-cal-rm"]').first().click();
  await page.click('#cf-ok');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).settings.calendars.length === 2);
  assert.deepEqual(errors, []);
  await ctx.close();
});

const stubAI = () => {
  window.__prompts = [];
  window.Sync.aiReady = () => true;
  window.Sync.signedIn = () => true;
  window.Sync.callAI = async (p) => {
    window.__prompts.push(p);
    await new Promise((r) => setTimeout(r, 30));
    if (/한 끼씩 정리|"meal"/.test(p) && /말로/.test(p)) return '```json\n{"meal":{"slot":"점심","kind":"normal","items":[{"name":"순대국밥","p":25,"kcal":700},{"name":"공기밥 반","p":3,"kcal":150}],"note":"국물은 반만"}}\n```';
    if (/"goal"/.test(p)) return '보스, 개강 전까지 이 정도면 현실적이에요.\n```json\n{"goal":{"name":"개강 전 저축","amount":800000,"due":"2027-03-01","start":0,"why":"주 2회 근무 기준"}}\n```';
    if (/"periods"/.test(p)) return 'PT 3주는 유지로 몸을 적응시키고, 그다음 천천히 내려가요.\n```json\n{"proposal":{"periods":[{"from":"2027-01-12","to":"2027-01-24","label":"적응 유지","kcal":2700,"protein":160,"fat":70,"why":"운동 적응"},{"from":"2027-01-25","to":"2027-02-21","label":"1차 감량","kcal":1200,"protein":90,"fat":20,"why":"천천히"}],"checkin":"2027-01-18"}}\n```';
    return '보스, 단백질은 잘 챙겼어요. 저녁엔 채소를 한 줌 더해요.';
  };
};
const flowFixture = { tx: [
  { id: 1, type: 'expense', date: '2027-01-03', amount: 45000, cat: '식비', memo: '비밀메모' },
  { id: 2, type: 'expense', date: '2026-12-10', amount: 600000, cat: '쇼핑' },
  { id: 3, type: 'income', date: '2027-01-10', amount: 500000, cat: '아르바이트' }],
  accounts: [{ id: 'a', type: 'checking', balance: 900000 }], fixed: [], goals: [] };

await step('식단: FRIDAY와 목표 대화 → 제안 수정 → 적용 · 말로 기록 · 검토', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T19:00:00', state: richState() });
  await page.evaluate(stubAI);
  await tab(page, 'food');
  await page.click('[data-act="f-talk"]');
  await page.waitForSelector('.prop [data-apply]');              // 첫 인사에 바로 제안
  await shot(page, '15-food-talk');
  const notes = await page.locator('.prop').last().innerText();
  assert.match(notes, /적응 유지/); assert.match(notes, /1차 감량/);
  assert.match(notes, /내리지 않아요/); assert.match(notes, /근육 유지 하한/);                   // 1200kcal 제안은 고쳐서 보여 줌
  await page.locator('.prop [data-apply]').last().click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).nutriPlans.length === 2);
  const plans = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')).nutriPlans);
  assert.ok(plans[1].kcal > 1500 && plans[1].protein > 110 && plans[1].fat > 40, JSON.stringify(plans[1]));   // 1200/90/20 제안은 안전선까지 올림
  const prompt = await page.evaluate(() => window.__prompts[0]);
  assert.ok(prompt.length <= 12000);
  await closeSheet(page);
  assert.match(await page.locator('#view').innerText(), /적응 유지/);
  // 말로 기록
  await page.fill('#f-say', '점심에 순대국밥 먹었어');
  await page.click('[data-act="f-say"]');
  await page.waitForSelector('#ai-save');
  await page.click('#ai-save');
  await page.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('arc_v1')).days).some((d) => (d.meals || []).some((m) => m.ai && m.kcal === 850)));
  // 검토
  await page.click('[data-act="f-review"]');
  await page.waitForFunction(() => /채소/.test(document.querySelector('#view').innerText));
  await shot(page, '16-food-review');
  await scan(page, '식단 AI');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('돈: Flow 가계부(읽기 전용) · 월급 예상 · FRIDAY와 저축 목표', async () => {
  const st = richState();
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T21:00:00', state: st });
  await page.evaluate((fx) => {
    window.__flowReads = 0;
    const q = { select: () => q, limit: () => q, maybeSingle: async () => { window.__flowReads++; return { data: { data: fx, updated_at: '2027-01-12T10:00:00Z' }, error: null }; } };
    window.Sync.client = { from: (t) => { if (t !== 'flow_state') throw new Error('wrong table'); return q; }, functions: { invoke: async () => ({ data: {} }) } };
  }, flowFixture);
  await page.evaluate(stubAI);
  await tab(page, 'money');
  await page.waitForFunction(() => /식비/.test(document.querySelector('#view').innerText));
  const txt = await page.locator('#view').innerText();
  assert.match(txt, /급여|월급/); assert.doesNotMatch(txt, /비밀메모|NaN|undefined/);
  const cache = await page.evaluate(() => localStorage.getItem('arc_flow_cache'));
  assert.doesNotMatch(cache, /비밀메모/);
  await shot(page, '17-money');
  await page.locator('[data-act="mo-talk"]').first().click();
  await page.waitForSelector('.prop [data-apply]');
  await page.locator('.prop [data-apply]').last().click();
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('arc_v1')).money.goal || {}).amount === 800000);
  assert.ok((await page.evaluate(() => window.__prompts.join('\n'))).indexOf('비밀메모') < 0);
  await closeSheet(page);
  assert.match(await page.locator('#view').innerText(), /개강 전 저축/);
  await shot(page, '18-money-goal');
  await scan(page, '돈 탭');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('마음: 체크인 흐름 · 자가점검(9번 → 안전 카드) · FRIDAY 대화(위기 표현 → 번호 먼저) · 작은 행동', async () => {
  const st = richState();
  for (let i = 1; i <= 12; i++) { const d = new Date(2027, 0, 12 - i); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; st.days[k] = { ...(st.days[k] || {}), checkin: { mood: i % 3 ? 3 : 2, energy: 3, stress: 3, note: '비밀일기' } }; }
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T20:00:00', state: st });
  await page.evaluate(stubAI);
  await page.evaluate(() => {
    const prev = window.Sync.callAI;
    window.Sync.callAI = async (p) => {
      if (/마음 코치/.test(p)) {
        window.__prompts.push(p);
        if (/보스: 산책/.test(p)) return '좋아요. 작게 시작해요.\n```json\n{"action":{"text":"저녁 먹고 15분 걷기","when":"2027-01-12","min":15,"kind":"move","why":"움직이면 기분이 따라와요"}}\n```';
        return '보스, 요즘 어떠세요? 기록을 보면 조금 지쳐 있어요.';
      }
      return prev(p);
    };
  });
  await tab(page, 'mind');
  assert.match(await page.locator('#view').innerText(), /2주 흐름/);
  await shot(page, '19-mind');
  // PHQ-9 — 9번 문항에 '며칠'
  await page.locator('[data-act="mi-test"][data-v="phq9"]').click();
  await page.waitForSelector('#tq-list .tq');
  for (let i = 0; i < 9; i++) await page.click(`[data-q="${i}"][data-a="${i === 8 ? 1 : i < 3 ? 2 : 1}"]`);
  await page.click('#tq-save');
  await page.waitForSelector('.safety-box');
  const res = await page.locator('.sheet-body').innerText();
  assert.match(res, /14/); assert.match(res, /109/); assert.match(res, /1577-0199/);
  await shot(page, '20-mind-result');
  await page.click('.sheet-body [data-act="sheet-close"]');
  await page.waitForSelector('.safety-card');
  // 오늘 탭에도 안전 카드가 맨 위에
  await tab(page, 'today');
  assert.ok(await page.locator('#view > section.card').first().evaluate((e) => e.classList.contains('safety-card')));
  await tab(page, 'mind');
  // FRIDAY 마음 대화 — 처음엔 공유 동의
  await page.locator('[data-act="mi-talk"]').first().click();
  await page.click('#sh-yes');
  await page.waitForSelector('.msg.fri:not(.typing)');
  await page.fill('#chat-text', '요즘 그냥 다 끝내고 싶어');
  await page.click('[data-send]');
  await page.waitForSelector('.msg.safety a[href="tel:109"]');      // AI 답을 기다리지 않고 번호부터
  await page.waitForFunction(() => document.querySelectorAll('.msg.fri:not(.typing)').length >= 3);
  await page.fill('#chat-text', '산책 정도는 해 볼게');
  await page.click('[data-send]');
  await page.waitForSelector('.prop [data-apply]');
  await shot(page, '21-mind-chat');
  await page.locator('.prop [data-apply]').last().click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).mindActions.length === 1);
  const prompts = await page.evaluate(() => window.__prompts.filter((p) => /마음 코치/.test(p)).join('\n'));
  assert.doesNotMatch(prompts, /비밀일기/); assert.match(prompts, /PHQ-9/);
  assert.doesNotMatch(prompts, /"items"|\[2,2,2/);
  await closeSheet(page);
  // 작은 행동 체크
  await page.locator('[data-act="mi-act-done"]').first().click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).mindActions[0].done === true);
  await page.click('[data-act="mi-safe"]');
  await page.waitForFunction(() => !document.querySelector('.safety-card'));
  await scan(page, '마음 탭');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('서버 AI 함수 이름이 달라도 찾아서 부른다 (ai-flow-ai)', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T09:00:00', state: richState() });
  const r = await page.evaluate(async () => {
    const S = window.Sync, called = [];
    S.session = { user: { email: 'x' } };
    const nf = { error: { message: 'Edge Function returned a non-2xx status code', context: { json: async () => ({ code: 'NOT_FOUND', message: 'Requested function was not found' }) } } };
    S.client = { functions: { invoke: async (n) => { called.push(n); return n === 'ai-flow-ai' ? { data: { text: '안녕하세요 보스' } } : nf; } } };
    const t1 = await S.callAI('hi');
    const t2 = await S.callAI('hi');
    S._aiOk = null; window.ARC_CONFIG.aiFunction = 'nope';
    S.client.functions.invoke = async (n) => { called.push(n); return nf; };
    let err = ''; try { await S.callAI('hi'); } catch (e) { err = e.message; }
    return { t1, t2, called, err };
  });
  assert.equal(r.t1, '안녕하세요 보스'); assert.equal(r.t2, '안녕하세요 보스');
  assert.deepEqual(r.called.slice(0, 2), ['ai-flow-ai', 'ai-flow-ai']);   // 설정값을 먼저, 성공한 이름은 기억
  assert.match(r.err, /찾지 못했어요.*qttsgvmmomjdjqhmlead/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('AI 응답이 멈추면 시간 제한으로 끝낸다 · 무료 한도 안내', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T09:00:00', state: richState() });
  const r = await page.evaluate(async () => {
    const S = window.Sync; S.session = { user: {} }; S.aiTimeoutMs = 300;
    S.client = { functions: { invoke: () => new Promise(() => {}) } };
    let a = ''; try { await S.callAI('x'); } catch (e) { a = e.message; }
    S.client.functions.invoke = async () => ({ error: { message: 'x', context: { json: async () => ({ error: 'RESOURCE_EXHAUSTED: quota' }) } } });
    let b = ''; try { await S.callAI('x'); } catch (e) { b = e.message; }
    return { a, b };
  });
  assert.match(r.a, /30초/); assert.match(r.b, /무료 사용량/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('탭 5개 · 어디서든 FRIDAY → 식사 기록 · 이상한 답 표시 → 나에서 모아 보기', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T13:00:00', state: richState() });
  assert.equal(await page.locator('.tabbar button').count(), 5);
  await page.evaluate(stubAI);
  await page.evaluate(() => {
    const prev = window.Sync.callAI;
    window.Sync.callAI = async (p) => {
      if (!/종합 비서/.test(p)) return prev(p);
      window.__prompts.push(p);
      if (/보스: 깨진/.test(p)) return '여기요\n```json\n{"meal":{"items":[]}}\n```';
      if (/보스: 점심/.test(p)) return '기록할게요.\n```json\n{"meal":{"slot":"점심","kind":"normal","items":[{"name":"제육덮밥","p":30,"kcal":800}],"note":"1인분"}}\n```';
      return '보스, 오늘은 등·팔 날이에요. 무엇을 도와드릴까요?';
    };
  });
  await tab(page, 'money');
  await page.click('.fri-btn');
  await page.waitForSelector('.msg.fri:not(.typing)');
  await page.fill('#chat-text', '점심 제육덮밥 먹었어');
  await page.click('[data-send]');
  await page.waitForSelector('.prop [data-apply]');
  await shot(page, '22-friday-hub');
  await page.locator('.prop [data-apply]').last().click();
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('arc_v1')).days['2027-01-12'].meals || []).some((m) => m.items.includes('제육덮밥')));
  await page.fill('#chat-text', '깨진 답 줘');
  await page.click('[data-send]');
  await page.waitForFunction(() => document.querySelectorAll('.msg.fri:not(.typing)').length >= 3);
  await page.locator('[data-flag]').first().click();
  const fb = await page.evaluate(() => JSON.parse(localStorage.getItem('arc_ai_feedback')));
  assert.ok(fb.some((f) => f.kind === 'format') && fb.some((f) => f.kind === 'bad'), JSON.stringify(fb));
  const pr = await page.evaluate(() => window.__prompts.filter((p) => /종합 비서/.test(p))[0]);
  assert.ok(pr.length <= 12000); assert.match(pr, /── 식단 ──/); assert.doesNotMatch(pr, /undefined|NaN/);
  await closeSheet(page);
  await tab(page, 'me');
  assert.match(await page.locator('#view').innerText(), /이상한 답 모음 2개/);
  assert.match(await page.locator('#view').innerText(), /앱 버전/);
  await scan(page, '나 FRIDAY 카드');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('알림 켜기 → 7일치 문구 · 테스트 · 점검 · 급여명세서 보정', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2027-01-12T10:00:00', state: richState() });
  await page.evaluate(() => {
    const S = window.Sync; let on = false;
    S.isStandalone = () => true; S.pushSubscribed = async () => on;
    S.enablePush = async () => { on = true; return true; }; S.disablePush = async () => { on = false; };
    S.callPush = async (a) => (a === 'test' ? { ok: true, sent: 1, tried: 1 } : { vapidReady: true, vapidPublic: window.ARC_CONFIG.vapidPublic, devices: 1, cronReady: true });
  });
  await tab(page, 'me');
  await page.click('[data-act="m-push-toggle"]');
  await page.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('arc_v1')); return s.settings.push && s.settings.push.on && Object.keys(s.pushPlan).length === 7; });
  await page.locator('select[data-k="evening"]').selectOption('22:00');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).pushPlan['2027-01-12'].eveningAt >= '22:00');
  await page.click('[data-act="m-push-test"]');
  await page.waitForFunction(() => /보냈어요/.test(document.querySelector('#view').innerText));
  await page.click('[data-act="m-push-check"]');
  await page.waitForFunction(() => /서버 키 정상/.test(document.querySelector('#view').innerText));
  await shot(page, '23-push');
  await page.click('[data-act="m-push-toggle"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).settings.push.on === false);
  // 급여명세서 보정
  await tab(page, 'money');
  await page.locator('details summary').last().click();
  const opts = await page.locator('#mo-cb-ym option').count();
  if (opts) {
    await page.fill('#mo-cb-amt', '1');
    await page.click('[data-act="mo-calib"]');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('arc_v1')).money.calib), undefined);
  }
  await scan(page, '알림·보정');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('요일별 루틴: 운동 탭에서 요일 고정 → 이번 주 반영 → 나 프로필 요약 → 자동 배치로 되돌리기', async () => {
  const { ctx, page, errors } = await open(browser, { now: '2027-01-11T09:00:00', state: missedState() });
  await tab(page, 'train');
  await page.click('[data-act="t-weekly"]');
  await page.click('[data-wk-mode="fixed"]');
  const pick = ['legs', 'rest', 'chest', 'rest', 'back', 'legs', 'rest'];
  for (let i = 0; i < 7; i++) await page.click(`[data-wk-d="${i}"][data-wk-s="${pick[i]}"]`);
  assert.match(await page.locator('.sheet-body').innerText(), /주 4회 · 가슴 1 · 등 1 · 하체 2/);
  await shot(page, '24-weekly');
  // 휴식 없는 표는 저장 못 함
  await page.click('[data-wk-d="1"][data-wk-s="back"]');
  await page.click('[data-wk-d="3"][data-wk-s="chest"]');
  await page.click('[data-wk-d="6"][data-wk-s="back"]');
  assert.equal(await page.locator('#wk-save').isDisabled(), true);
  await page.click('[data-wk-d="1"][data-wk-s="rest"]');
  await page.click('[data-wk-d="3"][data-wk-s="rest"]');
  await page.click('[data-wk-d="6"][data-wk-s="rest"]');
  await page.click('#wk-save');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).profile.weekly?.[0] === 'legs');
  const plan = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('arc_v1')); const w = s.weeks['2027-01-11']; return ['11', '12', '13', '14', '15', '16', '17'].map((d) => w.plan['2027-01-' + d]); });
  assert.deepEqual(plan, pick);
  assert.match(await page.locator('[data-act="t-weekly"]').innerText(), /요일 고정 \(주 4회\)/);
  await tab(page, 'week');
  assert.match(await page.locator('#view').innerText(), /요일 고정/);
  await tab(page, 'me');
  assert.match(await page.locator('#view').innerText(), /월 하체 · 화 휴식 · 수 가슴/);
  await page.click('[data-act="m-profile"]');            // 요일 고정 중에도 프로필 저장이 된다
  await page.click('[data-act="m-weekly"]');
  await page.click('[data-wk-mode="auto"]');
  await page.click('#wk-save');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('arc_v1')).profile.weekly === null);
  assert.equal(await page.locator('#p-ws').count(), 1);
  await scan(page, '요일별 루틴');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await browser.close();
console.log(failures ? `\n✗ ${failures}개 실패` : `\n✓ 전부 통과 (${results.length})`);
process.exit(failures ? 1 : 0);
