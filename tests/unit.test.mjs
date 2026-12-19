/* 계산 로직 단위 테스트 — 브라우저 없이 node:test 로 돈다.
 * 실행: TZ=Asia/Seoul node --test tests/  (tests/run.mjs 가 TZ 를 맞춰 준다) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, normalize, addDays, weekStart, spanHours, today as todayOf } from '../js/core.js';
import { arcInfo, ARC, PHASES, phaseOf, weekLabel } from '../js/arc.js';
import { targets, fatGoal, suggest, weightTrend, routineOf, templateFor, routineCheck, routinePrompt, musclesOf, cleanItem, rateAdvice, workoutDone, e1rm, strengthDrop } from '../js/health.js';
import {
  ensureWeek, planWeek, weekProgress, missedDays, recoveryOptions, applyRecovery, chain,
  reviewWeek, saveReview, overreach, defaultTargets, makeMinimal, pendingReview, activeDays, realignArc
} from '../js/plan.js';
import { morningReport, aiPrompt, greeting, trainWindow } from '../js/coach.js';
import { QUOTES, quoteFor } from '../js/quotes.js';
import { parseICS, eventsBetween, eventsOn, shiftKindOf } from '../js/ics.js';
import { calendarsOf, expandAll, syncShifts, hideShift, guessRole, kindOfEvent } from '../js/calendars.js';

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
test('Arc 기간: 12/21(월) 시작 71일, 단계 경계', () => {
  assert.equal(ARC.start, W1);
  assert.equal(arcInfo('2026-12-20').status, 'before');
  assert.equal(arcInfo('2026-12-20').dToStart, 1);
  assert.equal(arcInfo('2026-12-18').phase.id, 'prep');
  assert.equal(phaseOf('2026-12-19'), null);
  const d1 = arcInfo(W1);
  assert.equal(d1.total, 71); assert.equal(d1.dayN, 1); assert.equal(d1.week, 1); assert.equal(d1.phase.id, 'adapt');
  assert.equal(PHASES[0].from, W1);
  assert.equal(weekLabel('2026-12-14'), '시작 전');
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
  const bench = { ex: '벤치프레스', sets: 4, lo: 6, hi: 10 };
  s.workouts.push({ id: 'a', date: '2026-12-21', split: 'chest', sets: [1, 2, 3, 4].map(() => ({ ex: '벤치프레스', w: 60, r: 10, rpe: '8' })) });
  assert.equal(suggest(s, bench, '2026-12-24').w, 62.5);
  s.workouts[0].sets[3].r = 5;
  const k = suggest(s, bench, '2026-12-24');
  assert.equal(k.w, 60); assert.match(k.note, /유지/);
  s.workouts[0].sets[3].r = 8;
  assert.equal(suggest(s, bench, '2026-12-24').r, 10);   // 같은 무게, 반복 +1 (최고 10 → 상한 10)
  const squat = { ex: '스쿼트', sets: 4, lo: 5, hi: 8, lower: true };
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
  assert.equal(activeDays(W1).length, 7);
  // 시작 전 주에 목표를 낮춰 뒀어도 첫 주는 새로 작게 시작한다
  const pre = ensureWeek(s, '2026-12-14');
  pre.targets.workout = { base: 1, stretch: 2 };
  assert.deepEqual(defaultTargets(s, W1).workout, { base: 4, stretch: 5 });
  // 그 뒤 주는 앞 주를 이어받는다
  ensureWeek(s, W1).targets.workout = { base: 3, stretch: 4 };
  assert.deepEqual(defaultTargets(s, addDays(W1, 7)).workout, { base: 3, stretch: 4 });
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
  assert.match(b.status, /Arc 23일차 · 4주차 · 2단계 · 가속/);
  assert.match(aiPrompt(b), /보스/);
  assert.doesNotMatch(aiPrompt(b), /note/);
  assert.doesNotMatch(aiPrompt(b), /치과/);                // 일정 제목은 AI 에 보내지 않는다
  assert.match(aiPrompt(b), /10:00–11:00 · 일정/);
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

/* ── 루틴 편집 · 점검 ── */
test('루틴: 기본값, 사용자 루틴 저장, 깨진 값 정리, 슈퍼세트', () => {
  const s = person();
  assert.equal(routineOf(s, 'chest')[0].ex, '머신 체스트프레스');
  s.settings.routines = { chest: [{ ex: '  인클라인 프레스 ', sets: 99, lo: 15, hi: 8, ss: true }, { ex: '' }, { ex: '플라이', sets: 3, lo: 10, hi: 15 }] };
  const r = routineOf(s, 'chest');
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { ex: '인클라인 프레스', sets: 10, lo: 8, hi: 15, ss: true });
  assert.equal(routineOf(s, 'back')[0].ex, '암풀다운');            // 손대지 않은 분할은 기본값
  const t = templateFor(s, 'chest', true);
  assert.equal(t[0].sets, 6);                                     // 디로드 60%
  s.settings.routines.chest = [{ ex: '플라이', ss: true }];
  assert.equal(templateFor(s, 'chest').at(-1).ss, undefined);       // 마지막 종목의 슈퍼세트 표시는 무시
  assert.equal(cleanItem({ ex: '' }), null);
  // 맨몸 종목은 횟수로 진행
  const pu = { ex: '풀업', sets: 3, lo: 5, hi: 10, bw: true };
  s.workouts.push({ id: 'p', date: '2026-12-21', split: 'back', sets: [7, 6, 6].map((r) => ({ ex: '풀업', w: 0, r })) });
  const g = suggest(s, pu, '2026-12-24');
  assert.equal(g.w, 0); assert.equal(g.r, 8); assert.match(g.note, /맨몸/);
});

test('루틴 점검: 근육 분류·주간 세트·짚어볼 점', () => {
  assert.deepEqual(musclesOf('레그컬'), ['햄스트링']);
  assert.deepEqual(musclesOf('레그익스텐션'), ['대퇴사두']);
  assert.deepEqual(musclesOf('덤벨컬'), ['이두']);
  assert.deepEqual(musclesOf('케이블 로프 푸쉬다운'), ['삼두']);
  assert.deepEqual(musclesOf('암풀다운'), ['등']);
  assert.deepEqual(musclesOf('사이드 레터럴 레이즈'), ['측면 어깨']);
  const s = person();
  const c = routineCheck(s);
  assert.equal(c.freq.chest, 2); assert.equal(c.freq.legs, 1);
  assert.equal(c.vol['가슴'], 18);             // (4+3+2)×2
  assert.equal(c.vol['햄스트링'], 3);
  const keys = c.items.map((i) => i.key);
  ['order-legs', 'low-햄스트링', 'rear', 'calf', 'ohp-back'].forEach((k) => assert.ok(keys.includes(k), k));
  assert.ok(c.sessions.back > c.sessions.legs);
  // 루마니안 데드리프트를 넣으면 햄스트링 경고가 사라진다
  s.settings.routines = { legs: [{ ex: '스쿼트', sets: 4, lo: 6, hi: 10, lower: true }, { ex: '루마니안 데드리프트', sets: 4, lo: 8, hi: 10 }, { ex: '레그컬', sets: 4, lo: 10, hi: 15 }, { ex: '카프레이즈', sets: 3, lo: 12, hi: 20 }] };
  const k2 = routineCheck(s).items.map((i) => i.key);
  assert.ok(!k2.includes('order-legs') && !k2.includes('calf') && !k2.includes('low-햄스트링'));
  const p = routinePrompt(s, routineCheck(s), phaseOf('2027-01-12'));
  assert.match(p, /루마니안 데드리프트 4×8-10/); assert.match(p, /감량기/);
  assert.doesNotMatch(p, /undefined|NaN/);
});

/* ── 여러 캘린더 ── */
const icsOf = (...evs) => ['BEGIN:VCALENDAR', ...evs.flatMap(([uid, title, d, s, e]) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`,
  `DTSTART;TZID=Asia/Seoul:${d}T${s}00`, `DTEND;TZID=Asia/Seoul:${d}T${e}00`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');

test('캘린더 여러 개: 역할별로 근무 자동 반영·변경·삭제·숨김', () => {
  const s = person();
  assert.equal(guessRole('아르바이트'), 'work'); assert.equal(guessRole('과외'), 'tutor'); assert.equal(guessRole('개인'), 'auto');
  s.settings.calendars = [
    { id: 'job', name: '아르바이트', url: 'webcal://p01-caldav.icloud.com/a', role: 'work' },
    { id: 'me', name: '개인', url: 'webcal://p01-caldav.icloud.com/b', role: 'auto' },
    { id: 'bad', name: '깨짐', url: 'not a url', role: 'work' }
  ];
  assert.equal(calendarsOf(s.settings).length, 2);
  const [job, me] = calendarsOf(s.settings);
  let loaded = [
    { cal: job, raw: parseICS(icsOf(['j1', '영화관', '20261222', '1800', '2300'], ['j2', '영화관', '20261226', '1000', '1500'], ['j0', '영화관', '20261218', '1800', '2300'])) },
    { cal: me, raw: parseICS(icsOf(['m1', '치과', '20261223', '1000', '1100'], ['m2', '과외 수학', '20261224', '1900', '2100'])) }
  ];
  const today = '2026-12-21';
  let ev = expandAll(loaded, today, addDays(today, 27));
  assert.equal(kindOfEvent(ev.find((e) => e.title === '치과'), s.settings), null);
  let weeks = syncShifts(s, ev, ['job', 'me'], today);
  assert.deepEqual(weeks, ['2026-12-21']);
  assert.deepEqual(s.shifts.map((x) => `${x.date} ${x.kind} ${x.start}`).sort(), ['2026-12-22 work 18:00', '2026-12-24 tutor 19:00', '2026-12-26 work 10:00']);
  // 다시 돌려도 그대로
  assert.deepEqual(syncShifts(s, ev, ['job', 'me'], today), []);
  assert.equal(s.shifts.length, 3);
  // 근무 시간이 바뀌고 하나는 취소됨
  loaded[0].raw = parseICS(icsOf(['j1', '영화관', '20261222', '1700', '2200']));
  ev = expandAll(loaded, today, addDays(today, 27));
  syncShifts(s, ev, ['job', 'me'], today);
  assert.deepEqual(s.shifts.filter((x) => x.cal === 'job').map((x) => `${x.date} ${x.start}`), ['2026-12-22 17:00']);
  // 불러오기에 실패한 캘린더의 근무는 건드리지 않는다
  syncShifts(s, ev.filter((e) => e.cal !== 'me'), ['job'], today);
  assert.ok(s.shifts.some((x) => x.kind === 'tutor'));
  // 직접 지운 캘린더 근무는 다시 넣지 않는다
  const t = s.shifts.find((x) => x.kind === 'tutor');
  s.shifts = s.shifts.filter((x) => x !== t); hideShift(s, t);
  syncShifts(s, ev, ['job', 'me'], today);
  assert.ok(!s.shifts.some((x) => x.kind === 'tutor'));
  // 직접 넣은 근무는 그대로
  s.shifts.push({ id: 'hand', date: '2026-12-25', kind: 'work', start: '09:00', end: '13:00' });
  syncShifts(s, ev, ['job', 'me'], today);
  assert.ok(s.shifts.some((x) => x.id === 'hand'));
});

test('예전 단일 캘린더 링크는 목록으로 옮긴다', () => {
  const n = normalize({ settings: { icsUrl: 'webcal://p01-caldav.icloud.com/x' } });
  assert.equal(n.settings.calendars.length, 1);
  assert.equal(n.settings.icsUrl, '');
  assert.equal(n.settings.calendars[0].role, 'auto');
  assert.equal(normalize({ settings: { routines: [1, 2] } }).settings.routines, null);
});

/* ── FRIDAY 엔진 ── */
import { extractJson, speech, buildChat, pushChat, chatOf, PROMPT_MAX } from '../js/friday.js';
import { targetsFor, guard, readProposal, applyProposal, plansOf, talkDue, readMeal, ruleProposal, targetChatPrompt, mealReviewPrompt, nutritionFacts } from '../js/nutrition.js';
import { shiftPay, nightHours, monthPay, monthTutor, summarizeFlow, goalCheck, incomeUntil, readGoal, moneyFacts, moneyOf } from '../js/money.js';

test('FRIDAY: JSON 꺼내기·말만 남기기·긴 대화 줄이기', () => {
  const t = '좋아요 보스.\n```json\n{"proposal":{"periods":[]}}\n```';
  assert.deepEqual(extractJson(t), { proposal: { periods: [] } });
  assert.equal(speech(t), '좋아요 보스.');
  assert.deepEqual(extractJson('앞말 {"goal":{"amount":1}} 끝'), { goal: { amount: 1 } });
  assert.equal(extractJson('그냥 말'), null);
  assert.equal(extractJson('```json\n{깨짐\n```'), null);
  const s = person();
  for (let i = 0; i < 60; i++) pushChat(s, 'food', i % 2 ? 'fri' : 'me', '아주 긴 대화 '.repeat(40) + i);
  assert.equal(chatOf(s, 'food').length, 40);                 // 오래된 건 정리
  const p = buildChat({ role: 'r', facts: 'f', rules: 'x', history: chatOf(s, 'food'), user: '마지막 말', task: 't' });
  assert.ok(p.length <= PROMPT_MAX);
  assert.match(p, /마지막 말/); assert.match(p, /59/);           // 최근 대화는 남는다
});

test('식단 목표: 합의 전엔 기본값, 합의하면 기간별로 우선', () => {
  const s = person();
  const d = '2027-01-12';
  const base = targetsFor(s, d);
  assert.equal(base.src, 'rule'); assert.equal(base.kcal, 2330);
  assert.equal(talkDue(s, '2026-12-21').due, true);
  const prop = readProposal(s, '2026-12-21', { proposal: { periods: [
    { from: '2026-12-21', to: '2027-01-10', label: '적응 유지', kcal: 2800, protein: 160, fat: 70, carbs: 380, why: 'PT 동안 유지' },
    { from: '2027-01-11', to: '2027-01-31', label: '1차 감량', kcal: 2350, protein: 170, fat: 60 }
  ], checkin: '2026-12-28' } });
  assert.equal(prop.periods.length, 2);
  assert.equal(prop.periods[1].carbs, Math.round((2350 - 170 * 4 - 60 * 9) / 4 / 5) * 5);   // 탄수는 칼로리에서 맞춤
  applyProposal(s, prop, '2026-12-21');
  const t = targetsFor(s, d);
  assert.equal(t.src, 'friday'); assert.equal(t.kcal, 2350); assert.equal(t.protein, 170); assert.equal(t.plan.label, '1차 감량');
  assert.equal(talkDue(s, '2026-12-22').due, false);
  assert.equal(talkDue(s, '2026-12-28').due, true);           // 약속한 점검일
  // 새 합의가 겹치면 옛 목표를 잘라 낸다 (지난 부분은 기록으로)
  const p2 = readProposal(s, '2027-01-04', { periods: [{ from: '2027-01-04', to: '2027-01-17', label: '조정', kcal: 2600, protein: 165, fat: 65 }] });
  applyProposal(s, p2, '2027-01-04');
  assert.equal(targetsFor(s, '2027-01-03').plan.label, '적응 유지');
  assert.equal(targetsFor(s, '2027-01-05').plan.label, '조정');
  assert.equal(targetsFor(s, '2027-01-20').plan.label, '1차 감량');
  assert.ok(plansOf(s).every((p) => p.from <= p.to));
});

test('식단 목표: 안전 범위 — 너무 낮은 칼로리·단백질은 고쳐서 적용', () => {
  const s = person();
  const g = guard(s, '2027-01-12', { kcal: 1200, protein: 90, fat: 20 });
  assert.equal(g.kcal, 1830);                                  // max(기초대사 1825, 유지−1000 1830)
  assert.equal(g.protein, 130); assert.equal(g.fat, 50);
  assert.ok(g.notes.filter((n) => n.hard).length >= 3);
  const fast = guard(s, '2027-01-12', { kcal: 1900, protein: 170, fat: 60 });
  assert.ok(fast.notes.some((n) => /권장/.test(n.text)));      // 주당 1% 넘는 감량 경고
  assert.equal(readProposal(s, '2027-01-12', { periods: [{ from: 'x', to: 'y' }] }), null);
  // 과거 날짜는 오늘부터, Arc 끝 넘으면 잘림
  const r = readProposal(s, '2027-02-20', { periods: [{ from: '2027-02-01', to: '2027-04-01', label: 'x', kcal: 2500, protein: 160, fat: 65 }] });
  assert.equal(r.periods[0].from, '2027-02-20'); assert.equal(r.periods[0].to, '2027-03-01');
  const rp = ruleProposal(s, '2026-12-21');
  assert.ok(rp.periods.length >= 3 && rp.periods.every((p) => p.kcal > 0));
});

test('식단: 말로 기록 결과 정리 · 프롬프트에 체크인 메모가 없다', () => {
  const m = readMeal({ meal: { slot: '점심', kind: 'normal', items: [{ name: '순대국밥', p: 25, kcal: 712 }, { name: '', p: 3 }, { name: '공기밥', p: -5, kcal: 99999 }] } }, '저녁');
  assert.equal(m.items.length, 2); assert.equal(m.items[0].kcal, 710); assert.equal(m.items[1].p, 0); assert.equal(m.items[1].kcal, 2500);
  assert.equal(readMeal({ meal: { items: [] } }, '점심'), null);
  assert.equal(readMeal({ meal: { slot: '야식', items: [{ name: '라면', p: 10, kcal: 500 }] } }, '간식').slot, '간식');
  const s = person();
  checkin(s, '2027-01-11', 2); s.days['2027-01-11'].checkin.note = '비밀일기내용';
  s.days['2027-01-12'] = { meals: [{ kind: 'clean', p: 40, kcal: 500, items: ['닭가슴살 1팩'], slot: '점심' }] };
  [targetChatPrompt(s, '2027-01-12', [], ''), mealReviewPrompt(s, '2027-01-12', 19), nutritionFacts(s, '2027-01-12')].forEach((p) => {
    assert.doesNotMatch(p, /비밀일기내용|undefined|NaN/);
    assert.ok(p.length <= PROMPT_MAX);
  });
  assert.match(mealReviewPrompt(s, '2027-01-12', 19), /닭가슴살 1팩/);
});

test('월급: 휴게 무급·야간수당·주휴수당·4대보험', () => {
  const s = person();
  const m = moneyOf(s);
  assert.equal(nightHours('18:00', '23:00'), 1);
  assert.equal(nightHours('22:00', '06:00'), 8);
  assert.equal(nightHours('05:00', '09:00'), 1);
  const p = shiftPay({ date: '2027-01-05', kind: 'work', start: '18:00', end: '23:00' }, m);
  assert.equal(p.hours, 4.5);                                   // 5시간 − 휴게 30분
  assert.equal(p.base, Math.round(4.5 * 10700));
  assert.equal(p.night, Math.round(1 * 0.9 * 10700 * 0.5));      // 야간 1시간 × (4.5/5)
  assert.equal(shiftPay({ date: '2026-12-05', kind: 'work', start: '10:00', end: '15:00' }, m).base, Math.round(4.5 * 10320));
  assert.equal(shiftPay({ date: '2027-01-05', kind: 'tutor', start: '19:00', end: '21:00' }, m).pay, 60000);
  // 1월: 매주 월·수·금 18-23 (주 13.5시간 → 주휴 없음) → 주 3회 + 토 1회면 주휴 있음
  const today = '2027-01-01';
  for (let d = '2027-01-04'; d <= '2027-01-31'; d = addDays(d, 1)) {
    const w = new Date(d + 'T12:00:00').getDay();
    if ([1, 3, 5].includes(w)) s.shifts.push({ id: 'w' + d, date: d, kind: 'work', start: '18:00', end: '23:00' });
  }
  s.money = { weeklyWork: 15 };
  const jan = monthPay(s, '2027-01', today);
  assert.equal(jan.payDate, '2027-02-10');
  assert.ok(jan.hours > 0 && jan.gross > 0 && jan.net === jan.gross);   // 보험 없음
  const noHol = jan.holidayWeeks.filter((w) => !w.est).length;
  assert.equal(noHol, 0);                                         // 주 13.5시간 → 주휴 없음
  s.shifts.push({ id: 'sat', date: '2027-01-09', kind: 'work', start: '10:00', end: '15:00' });
  const jan2 = monthPay(s, '2027-01', today);
  assert.ok(jan2.holidayWeeks.some((w) => w.ws === '2027-01-04' && w.pay === Math.round((18 / 40) * 8 * 10700)));
  s.money.insuredFrom = '2027-01-01';
  const jan3 = monthPay(s, '2027-01', today);
  if (jan3.hours + jan3.estHours >= 60) {
    assert.equal(jan3.ded.pension, Math.floor(jan3.gross * 0.05 / 10) * 10);
    assert.equal(jan3.ded.ltc, Math.floor(jan3.ded.health * 0.139 / 10) * 10);
    assert.ok(jan3.net < jan3.gross);
  }
  assert.doesNotMatch(JSON.stringify(jan3), /NaN|null,"net"/);
  const tu = monthTutor(s, '2027-01', today);
  assert.equal(tu.pay, 0 + Math.round(tu.estHours * 30000));
});

test('Flow 가계부 요약 · 저축 목표 가능성', () => {
  const raw = {
    tx: [
      { id: 1, type: 'expense', date: '2026-11-03', amount: 300000, cat: '식비', memo: '비밀가게' },
      { id: 2, type: 'expense', date: '2026-10-03', amount: 500000, cat: '쇼핑' },
      { id: 3, type: 'income', date: '2026-12-10', amount: 400000, cat: '아르바이트' },
      { id: 4, type: 'expense', date: '2026-12-02', amount: 90000, cat: '카페/간식' },
      { id: 5, type: 'expense', date: '2026-12-05', amount: 60000, cat: '식비' },
      { id: 6, type: 'discount', date: '2026-12-06', amount: 10000, cat: '청구할인' },
      { id: 7, type: 'transfer', date: '2026-12-06', amount: 999999 },
      { id: 8, type: 'expense', date: 'bad', amount: 1 }
    ],
    fixed: [{ kind: 'expense', name: '통신', amount: 50000, day: 25 }, { kind: 'expense', name: '끝남', amount: 9999, to: '2026-01-01' }],
    accounts: [{ id: 'a', type: 'checking', balance: 700000, cur: 'KRW' }, { id: 'b', type: 'invest', balance: 99999999 }, { id: 'c', type: 'saving', balance: 300000 }],
    goals: [{ name: '여행', target: 1000000, accountId: 'c' }]
  };
  const f = summarizeFlow(raw, '2026-12-09');
  assert.equal(f.cur.exp, 140000); assert.equal(f.cur.inc, 400000);
  assert.equal(f.avgExp, 400000);                                 // 10·11월 평균 (9월은 비어 있음)
  assert.equal(f.fixedExp, 50000); assert.equal(f.cash, 1000000);
  assert.equal(f.goals[0].saved, 300000);
  assert.deepEqual(f.topCats[0], ['카페/간식', 90000]);
  assert.doesNotMatch(JSON.stringify(f), /비밀가게/);               // 메모는 요약에 없다
  assert.equal(summarizeFlow(null, '2026-12-09').txCount, 0);

  const s = person();
  assert.equal(readGoal({ goal: { amount: 500 } }, '2026-12-09'), null);
  const g = readGoal({ goal: { name: '개강 전 저축', amount: 1234567, due: '2027-03-01', start: 100000 } }, '2026-12-09');
  assert.equal(g.amount, 1235000);
  s.money = { goal: g, weeklyWork: 10, weeklyTutor: 6 };
  const gc = goalCheck(s, f, '2026-12-09');
  assert.equal(gc.need, 1135000);
  assert.ok(gc.inc.sum > 0 && gc.out.sum > 0);
  assert.ok(['ok', 'tight', 'stretch', 'hard'].includes(gc.level));
  assert.equal(goalCheck(s, null, '2026-12-09').level, 'unknown');
  const facts = moneyFacts(s, f, '2026-12-09');
  assert.doesNotMatch(facts, /비밀가게|undefined|NaN/);
  assert.match(facts, /개강 전 저축/);
});

/* ── 마음 (3단계) ── */
import { scoreTest, addTest, checkDue, safetyFlag, crisisIn, patterns, trend, toneOf, readAction, addAction, mindFacts, mindChatPrompt, mindWeekPrompt, testReplyPrompt, lowStreak, TESTS } from '../js/mind.js';

const ci = (s, d, mood, energy = 3, stress = 3, note = '') => { s.days[d] = { ...(s.days[d] || {}), checkin: { mood, energy, stress, note } }; };

test('마음: 자가점검 채점 · 구간 · 9번 문항 안전 신호', () => {
  assert.equal(TESTS.phq9.items.length, 9); assert.equal(TESTS.gad7.items.length, 7);
  assert.equal(scoreTest('phq9', [0, 0, 0, 0, 0, 0, 0, 0, 0]).band, '거의 없음');
  const r = scoreTest('phq9', [1, 2, 1, 2, 1, 1, 1, 1, 0]);
  assert.equal(r.score, 10); assert.equal(r.band, '중간 수준'); assert.equal(r.safety, false);
  assert.equal(scoreTest('phq9', [3, 3, 3, 3, 3, 3, 3, 3, 3]).band, '높은 수준');
  assert.equal(scoreTest('phq9', [0, 0, 0, 0, 0, 0, 0, 0, 1]).safety, true);
  assert.equal(scoreTest('gad7', [3, 3, 3, 3, 3, 3, 3]).score, 21);
  assert.equal(scoreTest('gad7', [3, 3, 3]), null);              // 문항 수가 틀리면 거절
  assert.equal(scoreTest('phq9', [0, 0, 0, 0, 0, 0, 0, 0, 4]), null);
  assert.equal(scoreTest('phq9', [0, 0, 0, 0, 0, 0, 0, 0, null]), null);
  // 안전 카드: 9번이 0보다 크면 14일 동안, '괜찮아요' 누른 날엔 작게
  const s = person();
  addTest(s, 'phq9', [0, 0, 0, 0, 0, 0, 0, 0, 1], '2027-01-05');
  assert.deepEqual(safetyFlag(s, '2027-01-10'), { date: '2027-01-05', acked: false });
  s.settings.mindSafeAck = '2027-01-10';
  assert.equal(safetyFlag(s, '2027-01-10').acked, true);
  assert.equal(safetyFlag(s, '2027-01-25'), null);
  assert.equal(toneOf(s, '2027-01-10'), 'care');
});

test('마음: 2주마다 점검 · 기분이 사흘 낮으면 1주 만에라도', () => {
  const s = person();
  assert.equal(checkDue(s, '2027-01-05').due, true);
  addTest(s, 'phq9', [0, 1, 0, 1, 0, 0, 0, 0, 0], '2027-01-05');
  assert.equal(checkDue(s, '2027-01-10').due, false);
  assert.equal(checkDue(s, '2027-01-10').next, '2027-01-19');
  assert.equal(checkDue(s, '2027-01-19').due, true);
  ['2027-01-10', '2027-01-11', '2027-01-12'].forEach((d) => ci(s, d, 2));
  assert.equal(lowStreak(s, '2027-01-13'), 3);
  assert.equal(checkDue(s, '2027-01-13').due, true);
  assert.equal(toneOf(s, '2027-01-13'), 'care');
});

test('마음: 위기 표현 감지 (오탐 줄이기)', () => {
  ['요즘 그냥 죽고 싶어', '자해하고 싶은 생각이 들어', '다 끝내고 싶다', '살기 싫어', '사라지고 싶어'].forEach((t) => assert.ok(crisisIn(t), t));
  ['오늘 운동 죽을 만큼 힘들었어 ㅋㅋ', '배고파 죽겠다', '시험 끝나고 싶다', '과제 끝내야 해', '좋은 하루'].forEach((t) => assert.ok(!crisisIn(t), t));
});

test('마음: 패턴은 데이터가 충분할 때만 · 흐름 비교', () => {
  const s = person();
  const t = '2027-01-31';
  assert.equal(patterns(s, t).items.length, 0);
  for (let i = 0; i < 20; i++) {
    const d = addDays(t, -i);
    const wo = i % 2 === 0;
    if (wo) s.workouts.push({ id: 'w' + i, date: d, split: 'chest', sets: [{ ex: 'x', w: 10, r: 10 }] });
    ci(s, d, wo ? 4 : 2, 3, wo ? 2 : 4, '비밀일기' + i);
  }
  const p = patterns(s, t);
  assert.ok(p.items.some((x) => x.key === 'workout' && x.diff === 2), JSON.stringify(p.items));
  const tr = trend(s, t);
  assert.equal(tr.now.n, 7); assert.equal(tr.prev.n, 7);
  // 공유 안 하면 점수 없음, 공유하면 요약만 (메모·문항별 답 없음)
  addTest(s, 'phq9', [0, 0, 0, 0, 0, 0, 0, 0, 2], t);
  assert.doesNotMatch(mindFacts(s, t), /기분\d/);
  s.settings.mindAI = true;
  const f = mindFacts(s, t);
  assert.match(f, /기분4/); assert.match(f, /PHQ-9/); assert.match(f, /운동한 날 기분 평균/);
  [f, mindChatPrompt(s, t, [], ''), mindChatPrompt(s, t, [], '죽고 싶어'), mindWeekPrompt(s, t), testReplyPrompt(s, t, 'phq9', 2)].forEach((x) => {
    assert.doesNotMatch(x, /비밀일기|undefined|NaN|items/);
    assert.ok(x.length <= 11500);
  });
  assert.match(mindChatPrompt(s, t, [], '죽고 싶어'), /안전한지/);
});

test('마음: 작은 행동 제안 정리', () => {
  const a = readAction({ action: { text: '  저녁 먹고   햇빛 대신 동네 15분 걷기 ', when: '2027-02-20', min: 999, kind: 'zzz', why: '움직이면 기분이 따라와요' } }, '2027-01-10');
  assert.equal(a.text, '저녁 먹고 햇빛 대신 동네 15분 걷기');
  assert.equal(a.date, '2027-01-17'); assert.equal(a.min, 60); assert.equal(a.kind, 'rest');
  assert.equal(readAction({ action: { text: '' } }, '2027-01-10'), null);
  assert.equal(readAction({ action: { text: '친구에게 연락', when: 'tomorrow', kind: 'connect' } }, '2027-01-10').date, '2027-01-11');
  assert.equal(readAction({ action: { text: 'x', when: '2026-01-01' } }, '2027-01-10').date, '2027-01-10');
  const s = person(); addAction(s, a);
  const n = normalize(JSON.parse(JSON.stringify(s)));
  assert.equal(n.mindActions.length, 1); assert.equal(n.mindTests.length, 0);
  assert.equal(normalize({ mindTests: [{ date: 'bad', kind: 'phq9', score: 1 }, { date: '2027-01-01', kind: 'x', score: 1 }, { date: '2027-01-01', kind: 'gad7', score: 3 }] }).mindTests.length, 1);
});

/* ── 알림 문구 · 급여명세서 보정 ── */
import { buildPushPlan, eveningAt, refreshPushPlan, pushOf } from '../js/push.js';
import { calibOf, makeCalib } from '../js/money.js';

test('알림: 7일치 문구 · 근무 늦게 끝나면 저녁 알림 미루기 · 민감한 내용 없음', () => {
  const s = person();
  assert.equal(refreshPushPlan(s, '2027-01-12'), false);           // 알림 꺼져 있으면 아무것도 안 함
  s.settings.push = { on: true, evening: '21:30' };
  ensureWeek(s, weekStart('2027-01-12'));
  s.shifts.push({ id: 'a', date: '2027-01-13', kind: 'work', start: '18:00', end: '23:00' });
  s.shifts.push({ id: 'b', date: '2027-01-14', kind: 'work', start: '22:00', end: '02:00' });
  ci(s, '2027-01-12', 1, 1, 5, '비밀일기');
  const p = buildPushPlan(s, '2027-01-12');
  assert.equal(Object.keys(p).length, 7);
  assert.equal(p['2027-01-12'].eveningAt, '21:30');
  assert.equal(p['2027-01-13'].eveningAt, '23:30');
  assert.equal(p['2027-01-14'].eveningAt, '23:30');                 // 자정 넘는 근무도 23:30 까지만
  assert.match(p['2027-01-13'].morning.body, /근무 18:00/);
  assert.match(p['2027-01-12'].morning.title, /D-/);
  assert.ok(p['2027-01-12'].protein > 100);
  assert.doesNotMatch(JSON.stringify(p), /비밀일기|기분|PHQ|undefined|NaN/);
  assert.equal(eveningAt(s, '2027-01-12', '20:00'), '20:00');
  assert.equal(refreshPushPlan(s, '2027-01-12'), true);
  assert.equal(refreshPushPlan(s, '2027-01-12'), false);            // 같으면 저장 안 함
  assert.equal(Object.keys(buildPushPlan(s, '2027-02-27')).length, 3);   // Arc 끝나면 멈춤
  assert.equal(pushOf(person()).on, false);
});

test('급여명세서 보정: 받은 달은 실제 금액, 다른 달은 같은 비율', () => {
  const s = person();
  for (let d = '2027-01-04'; d <= '2027-01-29'; d = addDays(d, 1)) {
    if ([1, 3, 5].includes(new Date(d + 'T12:00:00').getDay())) s.shifts.push({ id: d, date: d, kind: 'work', start: '18:00', end: '23:00' });
  }
  s.money = { weeklyWork: 13.5 };
  const before = monthPay(s, '2027-01', '2027-02-15');
  assert.equal(before.calibrated, false);
  assert.ok(makeCalib(s, '2027-01', 5000, '2027-02-15').error);
  assert.ok(makeCalib(s, '2027-01', before.raw * 2, '2027-02-15').error);
  assert.ok(makeCalib(s, '2026-11', 300000, '2027-02-15').error);
  const r = makeCalib(s, '2027-01', Math.round(before.raw * 0.95), '2027-02-15');
  s.money.calib = r.calib;
  assert.equal(calibOf(s).ratio, 0.95);
  const jan = monthPay(s, '2027-01', '2027-02-15');
  assert.equal(jan.net, Math.round(before.raw * 0.95)); assert.equal(jan.calibrated, 'actual'); assert.equal(jan.estimated, false);
  const feb = monthPay(s, '2027-02', '2027-01-10');
  assert.equal(feb.calibrated, 'ratio'); assert.equal(feb.net, Math.round(feb.raw * 0.95 / 10) * 10);
  assert.ok(feb.notes.some((n) => /보정/.test(n)));
  s.money.calib = { ym: '2027-01', actual: 1, ratio: 9 };
  assert.equal(calibOf(s).ratio, 1.4);
});

/* ── 요일별 루틴 ── */
import { setWeekly, weeklyCheck, weeklyOf, setTargets as setT } from '../js/plan.js';
const WK = ['chest', 'back', 'legs', 'rest', 'chest', 'back', 'rest'];   // 월~일

test('요일 고정: 정한 요일대로 배치, 긴 근무가 있어도 옮기지 않고 알려만 준다', () => {
  const s = person();
  ensureWeek(s, W1);
  s.shifts.push({ id: 'sh1', date: '2026-12-23', start: '09:00', end: '18:00', kind: 'work' });   // 수요일 9시간
  setWeekly(s, WK, '2026-12-20');
  assert.deepEqual(s.profile.split, ['chest', 'back', 'legs', 'chest', 'back']);
  assert.equal(s.profile.weeklySessions, 5);
  const w = s.weeks[W1];
  assert.deepEqual(activeDays(W1).map((d) => w.plan[d]), WK);
  assert.equal(w.targets.workout.stretch, 5);
  const chk = weeklyCheck(s, WK, '2026-12-20');
  assert.equal(chk.ok, true);
  assert.ok(chk.notes.some((t) => /긴 근무/.test(t) && /12\/23\(수\)/.test(t)));
  // 새 주도 요일 표대로
  const w2 = ensureWeek(s, addDays(W1, 7));
  assert.deepEqual(activeDays(addDays(W1, 7)).map((d) => w2.plan[d]), WK);
});

test('요일 고정: 놓친 운동은 쉬는 날로, 목표를 낮추면 뒤쪽 요일부터 쉰다', () => {
  const s = person();
  ensureWeek(s, W1);
  setWeekly(s, WK, '2026-12-20');
  const w = s.weeks[W1];
  planWeek(s, W1, '2026-12-22');                          // 월요일 가슴을 놓침
  assert.equal(w.plan['2026-12-22'], 'back');
  assert.equal(w.plan['2026-12-25'], 'chest');
  assert.equal(w.plan['2026-12-24'], 'chest');            // 목(휴식)으로 보충 — 일요일보다 낫다
  assert.equal(w.plan['2026-12-27'], 'rest');
  const s2 = person();
  ensureWeek(s2, W1);
  setWeekly(s2, WK, '2026-12-20');
  setT(s2, W1, 'workout', 2, 3, 'manual');
  planWeek(s2, W1, W1);
  assert.deepEqual(activeDays(W1).map((d) => s2.weeks[W1].plan[d]), ['chest', 'back', 'legs', 'rest', 'rest', 'rest', 'rest']);
});

test('요일 고정: 저장하면 앞으로의 직접 고정은 풀고, 끄면 자동 배치로', () => {
  const s = person();
  const w = ensureWeek(s, W1);
  w.plan['2026-12-21'] = 'full'; w.manual['2026-12-21'] = true;   // 오늘 최소 버전
  w.plan['2026-12-24'] = 'legs'; w.manual['2026-12-24'] = true;   // 앞으로의 날 직접 고정
  setWeekly(s, WK, '2026-12-21');
  assert.equal(w.plan['2026-12-21'], 'full');
  assert.equal(w.manual['2026-12-24'], undefined);
  assert.equal(w.plan['2026-12-24'], 'rest');
  setWeekly(s, null, '2026-12-21');
  assert.equal(weeklyOf(s), null);
  assert.equal(activeDays(W1).filter((d) => w.plan[d] !== 'rest').length, 5);
});

test('요일 고정: 검사와 저장값 정리', () => {
  const s = person();
  assert.equal(weeklyCheck(s, ['chest', 'back', 'legs', 'chest', 'back', 'legs', 'chest'], W1).ok, false);
  assert.equal(weeklyCheck(s, ['chest', 'rest', 'rest', 'rest', 'rest', 'rest', 'rest'], W1).ok, false);
  assert.ok(weeklyCheck(s, ['legs', 'legs', 'rest', 'chest', 'back', 'rest', 'rest'], W1).notes.some((t) => /연속/.test(t)));
  assert.equal(normalize({ profile: { weekly: ['chest', 'x', 'rest', 'rest', 'rest', 'rest', 'rest'] } }).profile.weekly, null);
  assert.equal(normalize({ profile: { weekly: 'bad' } }).profile.weekly, null);
  assert.deepEqual(normalize({ profile: { weekly: WK } }).profile.weekly, WK);
});

test('Arc 시작일 변경: 이미 만든 첫 주를 다시 잡고, 시작 전 날은 놓친 날로 묻지 않는다', () => {
  const s = person();
  const pre = ensureWeek(s, '2026-12-14');
  pre.plan['2026-12-18'] = 'chest';                       // 예전(12/18 시작) 계획
  const w = ensureWeek(s, W1);
  w.targets.workout = { base: 2, stretch: 3 };            // 예전 셋업 주에서 이어받은 작은 목표
  assert.deepEqual(missedDays(s, '2026-12-19'), []);
  assert.equal(realignArc(s, '2026-12-19'), true);
  assert.deepEqual(w.targets.workout, { base: 4, stretch: 5 });
  assert.equal(activeDays(W1).filter((d) => w.plan[d] !== 'rest').length, 5);
  assert.equal(realignArc(s, '2026-12-19'), false);       // 한 번만
  // 직접 바꾼 목표는 건드리지 않는다
  const s2 = person();
  ensureWeek(s2, W1);
  setT(s2, W1, 'workout', 2, 3, 'manual');
  realignArc(s2, '2026-12-19');
  assert.deepEqual(s2.weeks[W1].targets.workout, { base: 2, stretch: 3 });
});
