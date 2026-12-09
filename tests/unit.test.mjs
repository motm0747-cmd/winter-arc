/* 계산 로직 단위 테스트 — 브라우저 없이 node:test 로 돈다.
 * 실행: TZ=Asia/Seoul node --test tests/  (tests/run.mjs 가 TZ 를 맞춰 준다) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, normalize, addDays, weekStart, spanHours, today as todayOf } from '../js/core.js';
import { arcInfo, ARC, PHASES, phaseOf } from '../js/arc.js';
import { targets, fatGoal, suggest, TEMPLATES, weightTrend, rateAdvice, workoutDone, e1rm, strengthDrop } from '../js/health.js';
import {
  ensureWeek, planWeek, weekProgress, missedDays, recoveryOptions, applyRecovery, chain,
  reviewWeek, saveReview, overreach, defaultTargets, makeMinimal, pendingReview, activeDays
} from '../js/plan.js';
import { morningReport, aiPrompt, greeting, trainWindow } from '../js/coach.js';
import { QUOTES, quoteFor } from '../js/quotes.js';
import { parseICS, eventsBetween, eventsOn, shiftKindOf } from '../js/ics.js';

const W1 = '2026-12-21';          // 1주차 월요일

function person() {
  const s = defaultState();
  Object.assign(s.profile, { setupDone: true, birthYear: 2005, heightCm: 180, sex: 'M' });
  s.inbody.push({ id: 'i1', date: '2026-11-09', weight: 80, smm: 34.0, fatPct: 20.0 });
  return s;
}
const lift = (s, date, split, n = 3) => s.workouts.push({ id: `w${date}`, date, split, sets: Array.from({ length: n }, () => ({ ex: '벤치프레스', w: 60, r: 8 })) });
const checkin = (s, date, mood = 3) => { s.days[date] = { ...(s.days[date] || { meals: [] }), checkin: { mood, energy: 3, stress: 3 } }; };

/* ── 기간 ── */
test('Arc 기간: 74일, 단계 경계', () => {
  assert.equal(arcInfo('2026-12-17').status, 'before');
  assert.equal(arcInfo('2026-12-17').dToStart, 1);
  const d1 = arcInfo('2026-12-18');
  assert.equal(d1.total, 74); assert.equal(d1.dayN, 1); assert.equal(d1.week, 0); assert.equal(d1.phase.id, 'setup');
  assert.equal(arcInfo(W1).week, 1);
  assert.equal(arcInfo(W1).phase.id, 'adapt');
  assert.equal(arcInfo('2027-01-11').phase.id, 'accel');
  assert.equal(arcInfo('2027-02-03').phase.id, 'deload');
  assert.equal(arcInfo('2027-02-28').week, 10);
  assert.equal(arcInfo('2027-03-01').phase.id, 'finish');
  assert.equal(arcInfo('2027-03-01').dLeft, 0);
  assert.equal(arcInfo('2027-03-02').status, 'after');
  // 단계가 빈틈없이 이어진다
  for (let i = 1; i < PHASES.length; i++) assert.equal(addDays(PHASES[i - 1].to, 1), PHASES[i].from);
  assert.equal(PHASES[0].from, ARC.start); assert.equal(PHASES.at(-1).to, ARC.end);
});

/* ── 헬스 ── */
test('칼로리·단백질 목표 (Mifflin–St Jeor)', () => {
  const s = person();
  const m = targets(s, phaseOf(W1));
  assert.equal(m.bmr, 1825);
  assert.equal(m.maint, 2830);
  assert.equal(m.kcal, 2830);          // 적응기 = 유지
  assert.equal(m.protein, 160);
  const c = targets(s, phaseOf('2027-01-12'));
  assert.equal(c.kcal, 2330); assert.ok(c.cut);
  assert.ok(c.carbs > 200 && c.carbs < 320);
  assert.equal(targets(defaultState(), phaseOf(W1)), null);      // 프로필 없으면 계산하지 않는다
});

test('체지방 12% 목표 체중 — 제지방 유지 가정', () => {
  const g = fatGoal(person());
  assert.equal(g.ffm, 64); assert.equal(g.goalWeight, 72.7); assert.equal(g.toLose, 7.3);
});

test('더블 프로그레션', () => {
  const s = person();
  const bench = TEMPLATES.chest[0];       // 6~10회
  s.workouts.push({ id: 'a', date: '2026-12-21', split: 'chest', sets: [1, 2, 3, 4].map(() => ({ ex: '벤치프레스', w: 60, r: 10, rpe: '8' })) });
  assert.equal(suggest(s, bench, '2026-12-24').w, 62.5);
  s.workouts[0].sets[3].r = 5;
  const k = suggest(s, bench, '2026-12-24');
  assert.equal(k.w, 60); assert.match(k.note, /유지/);
  s.workouts[0].sets[3].r = 8;
  assert.equal(suggest(s, bench, '2026-12-24').r, 10);   // 같은 무게, 반복 +1 (최고 10 → 상한 10)
  const squat = TEMPLATES.legs[0];
  s.workouts.push({ id: 'b', date: '2026-12-22', split: 'legs', sets: [1, 2].map(() => ({ ex: '스쿼트', w: 80, r: 8 })) });
  assert.equal(suggest(s, squat, '2026-12-25').w, 85);    // 하체 +5kg
  assert.equal(suggest(s, squat, '2026-12-25', true).w, 72.5);  // 디로드 -10%
  assert.equal(suggest(s, squat, '2026-12-01').w, null);  // 그 전엔 기록 없음
  assert.equal(e1rm(100, 1), 100); assert.equal(e1rm(60, 10), 80);
});

test('감량기 근력 하락 감지', () => {
  const s = person();
  [['2027-01-01', 100], ['2027-01-04', 100], ['2027-01-08', 88], ['2027-01-11', 88]].forEach(([d, w], i) =>
    s.workouts.push({ id: 'x' + i, date: d, split: 'chest', sets: [{ ex: '벤치프레스', w, r: 5 }] }));
  assert.ok(strengthDrop(s, '벤치프레스', '2027-01-12'));
  s.workouts[3].sets[0].w = 100;
  assert.equal(strengthDrop(s, '벤치프레스', '2027-01-12'), null);
});

test('체중 7일 평균과 속도', () => {
  const s = person();
  for (let i = 0; i < 14; i++) s.weights.push({ id: 'w' + i, date: addDays('2027-01-11', i), kg: i < 7 ? 78 : 77.4 });
  const t = weightTrend(s, '2027-01-24');
  assert.equal(t.avg7, 77.4); assert.equal(t.prev7, 78);
  assert.equal(t.ratePct, -0.8);
  assert.equal(rateAdvice(t, phaseOf('2027-01-24')).level, 'ok');
  assert.equal(rateAdvice({ ratePct: -1.4 }, phaseOf('2027-01-24')).level, 'fast');
});

test('운동으로 세는 조건 — 세트나 유산소가 있어야', () => {
  assert.equal(workoutDone({ sets: [], minimal: true }), false);
  assert.equal(workoutDone({ sets: [{ ex: 'a', w: 1, r: 1 }] }), true);
  assert.equal(workoutDone({ sets: [], cardio: 20 }), true);
});

/* ── 주간 계획 ── */
test('첫 주 목표는 작게 (기본 4 / 도전 5)', () => {
  const s = person();
  const t = defaultTargets(s, W1);
  assert.deepEqual(t.workout, { base: 4, stretch: 5 });
  // 셋업 주(금~일 3일)는 비율로 줄인다
  const t0 = defaultTargets(s, weekStart(ARC.start));
  assert.equal(activeDays(weekStart(ARC.start)).length, 3);
  assert.ok(t0.workout.stretch <= 3 && t0.workout.base <= t0.workout.stretch && t0.workout.base >= 1);
});

test('근무가 무거운 날·일요일을 피해 배치', () => {
  const s = person();
  s.shifts.push({ id: 's1', date: '2026-12-21', kind: 'work', start: '18:00', end: '23:00' });   // 월 저녁
  s.shifts.push({ id: 's2', date: '2026-12-23', kind: 'work', start: '10:00', end: '17:00' });   // 수 낮 7시간
  const w = ensureWeek(s, W1);
  const plan = activeDays(W1).map((d) => w.plan[d]);
  assert.deepEqual(plan, ['chest', 'back', 'rest', 'legs', 'chest', 'back', 'rest']);
});

test('놓친 날 → 이유별 추천 → 조정 후 다시 묻지 않음', () => {
  const s = person();
  ensureWeek(s, W1);
  const today = '2026-12-23';
  assert.deepEqual(missedDays(s, today), ['2026-12-21', '2026-12-22']);
  const info = recoveryOptions(s, today, 'time');
  assert.equal(info.twoInRow, true);
  assert.equal(info.recommended, 'minimal');            // 이틀 연속 → 오늘 아주 작게
  assert.equal(recoveryOptions(s, today, 'sick').recommended, 'lower');
  applyRecovery(s, today, missedDays(s, today), 'tired', 'lower');
  const w = s.weeks[W1];
  assert.deepEqual(w.targets.workout, { base: 4, stretch: 4 });
  assert.equal(w.history.length, 1);
  assert.deepEqual(missedDays(s, today), []);
  assert.equal(s.resets.length, 2);
  // 남은 5일(수~일)에 4회가 배치된다
  const left = activeDays(W1).filter((d) => d >= today && ['chest', 'back', 'legs', 'full'].includes(w.plan[d]));
  assert.equal(left.length, 4);
});

test('최소 버전 선택 → 오늘이 20분 전신으로 고정', () => {
  const s = person();
  ensureWeek(s, W1);
  applyRecovery(s, '2026-12-22', ['2026-12-21'], 'mood', 'minimal');
  assert.equal(s.weeks[W1].plan['2026-12-22'], 'full');
  assert.equal(s.weeks[W1].manual['2026-12-22'], true);
});

test('이틀 연속 놓친 뒤 최소 버전 → 도전 목표 한 칸 낮춤, 남은 날 꽉 채우지 않음', () => {
  const s = person();
  ensureWeek(s, W1);
  const today = '2026-12-23';
  const shift = recoveryOptions(s, today, 'time').options.find((o) => o.id === 'shift');
  assert.match(shift.desc, /무리하지 않는/);
  applyRecovery(s, today, missedDays(s, today), 'time', 'minimal');
  const w = s.weeks[W1];
  assert.deepEqual(w.targets.workout, { base: 4, stretch: 4 });
  assert.equal(w.history.length, 1);
  const days = activeDays(W1).filter((d) => d >= today).map((d) => w.plan[d]);
  assert.ok(days.includes('rest'), '남은 날 중 하루는 쉰다');
});

test('남은 날에 다시 배치 — 놓친 분할이 뒤로 밀린다', () => {
  const s = person();
  ensureWeek(s, W1);
  lift(s, '2026-12-22', 'back');                         // 월(가슴) 빠지고 화(등) 함
  applyRecovery(s, '2026-12-23', ['2026-12-21'], 'schedule', 'shift');
  const w = s.weeks[W1];
  const upcoming = activeDays(W1).filter((d) => d >= '2026-12-23').map((d) => w.plan[d]).filter((p) => p !== 'rest');
  assert.deepEqual(upcoming.sort(), ['back', 'chest', 'chest', 'legs'].sort());
});

test("'오늘 힘들어요'는 운동일에만", () => {
  const s = person();
  const w = ensureWeek(s, W1);
  makeMinimal(s, '2026-12-27');                          // 일요일 휴식
  assert.equal(w.plan['2026-12-27'], 'rest');
  makeMinimal(s, '2026-12-21');
  assert.equal(w.plan['2026-12-21'], 'full');
});

test('계획에 없던 날 운동해도 이번 주 횟수는 유지', () => {
  const s = person();
  const w = ensureWeek(s, W1);
  lift(s, '2026-12-27', 'chest');                        // 일요일에 운동
  planWeek(s, W1, '2026-12-21');
  const train = activeDays(W1).filter((d) => w.plan[d] !== 'rest');
  assert.equal(train.length, 5);
  assert.equal(weekProgress(s, W1, '2026-12-27').metrics.workout.done, 1);
});

/* ── 연속 기록 ── */
test('이틀 연속 빈 날이 나와야 끊긴다', () => {
  const s = person();
  ['2026-12-18', '2026-12-19', '2026-12-21', '2026-12-23'].forEach((d) => checkin(s, d));
  let c = chain(s, '2026-12-24');
  assert.equal(c.days, 6);                               // 12/18~12/23 — 하루씩 빈 날은 괜찮다
  assert.equal(c.atRisk, false);
  c = chain(s, '2026-12-25');                            // 12/24 비었고 오늘도 아직 → 위험
  assert.equal(c.atRisk, true);
  c = chain(s, '2026-12-26');                            // 12/24·25 이틀 연속 → 새로 시작
  assert.equal(c.days, 0);
  checkin(s, '2026-12-26');
  assert.equal(chain(s, '2026-12-26').days, 1);
  assert.equal(chain(defaultState(), '2026-12-26').days, 0);
});

/* ── 주간 회고 ── */
test('회고: 미달이면 줄이고, 2주 연속 도전 달성이면 기본을 올린다', () => {
  const s = person();
  ensureWeek(s, W1);
  lift(s, '2026-12-21', 'chest'); lift(s, '2026-12-22', 'back');
  const r = reviewWeek(s, W1);
  assert.equal(r.metrics.workout.level, 'below');
  assert.equal(r.next.workout.base, 3);
  assert.equal(r.verdict, 'reset');
  saveReview(s, W1, r);
  assert.equal(defaultTargets(s, '2026-12-28').workout.base, 3);

  const s2 = person();
  [W1, '2026-12-28'].forEach((ws) => {
    ensureWeek(s2, ws);
    activeDays(ws).forEach((d, i) => { if (i < 5) lift(s2, d, 'chest'); checkin(s2, d); });
  });
  const r2 = reviewWeek(s2, '2026-12-28');
  assert.equal(r2.metrics.workout.level, 'stretch');
  assert.equal(r2.next.workout.base, 5);                 // 4 → 5 (도전 5를 넘지 않음)
  assert.equal(r2.next.workout.stretch, 5);
});

test('회고 대기: 지난주를 회고 안 했으면 묻는다', () => {
  const s = person();
  ensureWeek(s, W1);
  assert.equal(pendingReview(s, '2026-12-29'), W1);
  saveReview(s, W1, reviewWeek(s, W1));
  assert.equal(pendingReview(s, '2026-12-29'), null);
});

test('목표를 실적보다 크게 올리면 말린다', () => {
  const s = person();
  ensureWeek(s, W1);
  assert.match(overreach(s, W1, 'workout', 5), /첫 주/);
  assert.equal(overreach(s, W1, 'workout', 4), null);
  lift(s, '2026-12-21', 'chest'); lift(s, '2026-12-22', 'back');
  ensureWeek(s, '2026-12-28');
  assert.match(overreach(s, '2026-12-28', 'workout', 5), /지난주 실적은 2회/);
  assert.equal(overreach(s, '2026-12-28', 'workout', 3), null);
});

/* ── 모닝 리포트 ── */
test('모닝 리포트: 빈 상태·가득 찬 상태 모두 깨진 글자 없음', () => {
  const bad = /NaN|undefined|null|Infinity|\[object/;
  const empty = defaultState();
  const a = morningReport(empty, '2026-12-09', null, 8);
  assert.doesNotMatch(JSON.stringify(a.sections) + a.line + a.status, bad);
  const s = person();
  s.shifts.push({ id: 's', date: '2027-01-12', kind: 'work', start: '18:00', end: '23:00' });
  lift(s, '2027-01-11', 'chest');
  checkin(s, '2027-01-11', 2);
  s.days['2027-01-12'] = { meals: [{ kind: 'clean', p: 40 }], sleep: 5 };
  for (let i = 0; i < 14; i++) s.weights.push({ id: 'k' + i, date: addDays('2026-12-30', i), kg: 78 - i * 0.05 });
  const b = morningReport(s, '2027-01-12', [{ title: '치과', start: '10:00', end: '11:00', allDay: false }], 8);
  const text = JSON.stringify(b);
  assert.doesNotMatch(text, bad);
  assert.match(text, /치과/); assert.match(trainWindow(s, '2027-01-12'), /출근 전/); assert.match(text, /감량기/); assert.match(text, /수면 5시간/);
  assert.match(b.status, /Arc 26일차 · 4주차 · 2단계 · 가속/);
  assert.match(aiPrompt(b), /보스/);
  assert.doesNotMatch(aiPrompt(b), /note/);
  assert.equal(greeting(8), '좋은 아침입니다, 보스.');
});

/* ── 오늘의 문장 ── */
test('문장: 모두 출처가 있고, 날마다 바뀐다', () => {
  QUOTES.forEach((q) => { assert.ok(q.t && q.a && q.s, JSON.stringify(q)); });
  const seen = new Set();
  for (let i = 0; i < QUOTES.length; i++) seen.add(quoteFor(addDays('2026-12-18', i)).t);
  assert.equal(seen.size, QUOTES.length);                // 한 바퀴 동안 겹치지 않음
  assert.notEqual(quoteFor('2026-12-18').t, quoteFor('2026-12-19').t);
});

/* ── 캘린더 ── */
const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', 'UID:cinema', 'SUMMARY:영화관 알바', 'DTSTART;TZID=Asia/Seoul:20261221T180000', 'DTEND;TZID=Asia/Seoul:20261221T230000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20270131T145959Z', 'EXDATE;TZID=Asia/Seoul:20261224T180000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:cinema', 'RECURRENCE-ID;TZID=Asia/Seoul:20261228T180000', 'SUMMARY:영화관 알바 (변경)',
  'DTSTART;TZID=Asia/Seoul:20261228T120000', 'DTEND;TZID=Asia/Seoul:20261228T170000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:trip', 'SUMMARY:가족 여행\\, 강릉', 'DTSTART;VALUE=DATE:20261230', 'DTEND;VALUE=DATE:20270101', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:utc', 'SUMMARY:과외 수학', 'DTSTART:20261222T100000Z', 'DTEND:20261222T120000Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:long', 'SUMMARY:주간 회의', 'DTSTART;TZID=Asia/Seoul:20261201T09',
  ' 0000', 'DTEND;TZID=Asia/Seoul:20261201T100000', 'RRULE:FREQ=DAILY;COUNT=3', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:x', 'SUMMARY:취소됨', 'STATUS:CANCELLED', 'DTSTART;TZID=Asia/Seoul:20261222T090000', 'END:VEVENT',
  'END:VCALENDAR'
].join('\r\n');

test('ICS: 반복·제외·개별 수정·종일·UTC·줄 접기', () => {
  const ev = parseICS(ICS);
  const list = eventsBetween(ev, '2026-12-21', '2027-01-03');
  const cinema = list.filter((e) => e.title.startsWith('영화관'));
  assert.deepEqual(cinema.map((e) => `${e.date} ${e.start}`), ['2026-12-21 18:00', '2026-12-28 12:00', '2026-12-31 18:00']);
  assert.equal(cinema[1].title, '영화관 알바 (변경)');
  const trip = list.find((e) => e.title === '가족 여행, 강릉');
  assert.ok(trip.allDay); assert.equal(trip.endDate, '2026-12-31');
  assert.equal(eventsOn(list, '2026-12-31').filter((e) => e.allDay).length, 1);
  assert.equal(eventsOn(list, '2027-01-01').filter((e) => e.allDay).length, 0);
  const tut = list.find((e) => e.title === '과외 수학');
  assert.equal(`${tut.date} ${tut.start}-${tut.end}`, '2026-12-22 19:00-21:00');   // UTC → 한국 시간
  assert.equal(list.filter((e) => e.title === '취소됨').length, 0);
  const dec = eventsBetween(ev, '2026-12-01', '2026-12-05').filter((e) => e.title === '주간 회의');
  assert.deepEqual(dec.map((e) => e.date), ['2026-12-01', '2026-12-02', '2026-12-03']);
  // UNTIL 이후로는 없다
  assert.equal(eventsBetween(ev, '2027-02-01', '2027-02-28').filter((e) => e.title.startsWith('영화관')).length, 0);
  const st = defaultState().settings; st.shiftWords.push('영화관');
  assert.equal(shiftKindOf('영화관 알바', st), 'work');
  assert.equal(shiftKindOf('과외 수학', st), 'tutor');
  assert.equal(shiftKindOf('치과', st), null);
});

test('ICS: 월간 n번째 요일·깨진 입력', () => {
  const t = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:m', 'SUMMARY:월례', 'DTSTART;TZID=Asia/Seoul:20261207T190000',
    'RRULE:FREQ=MONTHLY;BYDAY=1MO', 'END:VEVENT', 'END:VCALENDAR'].join('\n');
  const l = eventsBetween(parseICS(t), '2026-12-01', '2027-03-31');
  assert.deepEqual(l.map((e) => e.date), ['2026-12-07', '2027-01-04', '2027-02-01', '2027-03-01']);
  assert.deepEqual(parseICS('garbage'), []);
  assert.deepEqual(eventsBetween(parseICS(''), '2026-12-01', '2026-12-02'), []);
});

/* ── 저장소 모양 ── */
test('깨진 저장 데이터도 앱이 읽을 수 있게', () => {
  const s = normalize({ profile: { split: 'x', weeklySessions: 'abc' }, workouts: [null, { date: 'bad' }, { date: '2026-12-21', sets: [null, { ex: '벤치' }] }], days: { nope: {}, '2026-12-21': { meals: 'x' } }, weeks: { '2026-13-01': {} } });
  assert.equal(s.profile.weeklySessions, 5);
  assert.ok(Array.isArray(s.profile.split));
  assert.equal(s.workouts.length, 1); assert.equal(s.workouts[0].sets.length, 1);
  assert.deepEqual(Object.keys(s.days), ['2026-12-21']); assert.deepEqual(s.days['2026-12-21'].meals, []);
  assert.deepEqual(s.weeks, {});
  assert.doesNotThrow(() => normalize(null)); assert.doesNotThrow(() => normalize('x'));
});

test('근무 시간 계산 — 자정 넘김', () => {
  assert.equal(spanHours('18:00', '23:00'), 5);
  assert.equal(spanHours('20:00', '01:30'), 5.5);
  assert.equal(spanHours('xx', '01:30'), 0);
});

test('하루 경계는 새벽 4시', () => {
  globalThis.__ARC_NOW = '2026-12-22T02:30:00';
  assert.equal(todayOf(), '2026-12-21');
  globalThis.__ARC_NOW = '2026-12-22T04:00:00';
  assert.equal(todayOf(), '2026-12-22');
  delete globalThis.__ARC_NOW;
});
