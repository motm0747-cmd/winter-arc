/* 이번 주 — 목표(기본/도전), 요일별 계획, 근무·과외 일정, 주간 회고 */
import { esc, uid, addDays, weekStart, fmtFull, fmtMD, DOW_KO, spanHours, toMin } from '../core.js';
import { ARC, weekLabel } from '../arc.js';
import { SPLITS } from '../health.js';
import { openWeekly } from './routine.js';
import {
  weeklyOf, dayScore, METRICS, ensureWeek, weekProgress, planWeek, shiftsOn, isTrain, reviewWeek, saveReview,
  overreach, setTargets, activeDays, EXPERIMENTS
} from '../plan.js';
import { reviewText, MINDSET } from '../coach.js';
import { hideShift } from '../calendars.js';
import { openSheet, closeSheet, toast, progressBar, stepper, bindSteppers, stepVal, seg, bindSeg, segVal, val, confirmSheet } from '../ui.js';

const ICON = { done: '✓', minimal: '◐', missed: '·', today: '◎', upcoming: '○', rest: '', off: '' };
const STATUS_KO = { done: '완료', minimal: '최소 버전', missed: '빔', today: '오늘', upcoming: '예정', rest: '휴식', off: '' };

export function render(ctx) {
  const { state, today } = ctx;
  const ws = ctx.weekView || weekStart(today);
  ensureWeek(state, ws);
  const w = state.weeks[ws];
  const prog = weekProgress(state, ws, today);
  const isPast = addDays(ws, 6) < today;
  const isCur = ws === weekStart(today);
  const minWs = weekStart(ARC.start) < weekStart(today) ? weekStart(ARC.start) : weekStart(today);
  const canPrev = ws > minWs;
  const canNext = addDays(ws, 7) <= weekStart(ARC.end) && addDays(ws, 7) <= addDays(weekStart(today), 7);

  const nav = `<section class="weeknav">
    <button class="icon-btn" data-act="w-nav" data-v="-7" ${canPrev ? '' : 'disabled'} aria-label="이전 주">‹</button>
    <div><b>${esc(weekLabel(ws))}</b><span>${fmtMD(ws)} – ${fmtMD(addDays(ws, 6))}</span></div>
    <button class="icon-btn" data-act="w-nav" data-v="7" ${canNext ? '' : 'disabled'} aria-label="다음 주">›</button>
  </section>`;

  const goals = `<section class="card">
    <div class="row between"><h2 class="sec">이번 주 목표</h2><button class="link" data-act="w-targets">조정</button></div>
    ${Object.entries(prog.metrics).map(([k, m]) => `<div class="goal">
      <div class="row between"><span>${esc(METRICS[k].name)}</span>
      <span class="tiny ${m.level !== 'below' ? 'ok' : 'sub'}">${m.done}${METRICS[k].unit} · 기본 ${m.base} / 도전 ${m.stretch}${m.level === 'stretch' ? ' · 도전 달성' : m.level === 'base' ? ' · 기본 달성' : ''}</span></div>
      ${progressBar(m.done, m.base, m.stretch)}</div>`).join('')}
    <div class="tiny mute mt-s">눈금이 기본 목표예요. 거기까지만 와도 이번 주는 성공입니다.</div>
  </section>`;

  const days = `<section class="card">
    <div class="row between"><h2 class="sec">요일별 계획 <button class="pin-btn" data-act="w-weekly">${weeklyOf(state) ? '요일 고정' : '자동 배치'}</button></h2>${!isPast ? `<button class="link" data-act="w-replan">${weeklyOf(state) ? '요일대로 되돌리기' : 'FRIDAY 재배치'}</button>` : ''}</div>
    <ul class="days">${prog.days.map((d, i) => {
      const sh = shiftsOn(state, d.date);
      const off = d.status === 'off';
      return `<li class="d-${d.status}${d.date === today ? ' is-today' : ''}">
        <button class="d-main" data-act="w-day" data-v="${d.date}" ${off ? 'disabled' : ''}>
          <span class="d-dow">${DOW_KO[i]}<small>${fmtMD(d.date)}</small></span>
          <span class="d-plan">${off ? '<span class="mute">Arc 밖</span>' : `${esc(isTrain(d.plan) ? SPLITS[d.plan].name : '휴식')}${w.manual[d.date] ? ' <span class="pin" title="직접 고정">고정</span>' : ''}${weeklyOf(state) && isTrain(d.plan) && d.date >= today && dayScore(state, d.date) <= -2.4 ? ' <span class="pin warn" title="긴 근무와 겹쳐요">근무 김</span>' : ''}`}</span>
          <span class="d-st" title="${STATUS_KO[d.status]}">${ICON[d.status]}</span>
        </button>
        ${sh.length ? `<div class="d-shifts">${sh.map((s) => `<span class="shift ${s.kind}" title="${esc(s.label || '')}">${s.src === 'ics' ? '<i class="cal-dot" aria-label="캘린더에서"></i>' : ''}${s.kind === 'tutor' ? '과외' : '근무'} ${esc(s.start)}–${esc(s.end)}<button class="x" data-act="w-shift-rm" data-v="${s.id}" aria-label="일정 지우기">✕</button></span>`).join('')}</div>` : ''}
        ${!off && d.date >= today ? `<button class="add-shift" data-act="w-shift" data-v="${d.date}">+ 근무·과외</button>` : ''}
      </li>`;
    }).join('')}</ul>
    ${ctx.events.status !== 'off' && !isPast ? `<div class="row between mt-s"><span class="tiny sub"><i class="cal-dot"></i>캘린더 근무는 자동으로 들어와요 · ${esc(ctx.events.message || '')}</span><button class="link" data-act="w-import">다시 불러오기</button></div>` : ''}
    <div class="tiny mute mt-s">${weeklyOf(state) ? '요일 고정 중 — 정한 요일대로 두고, 놓친 운동만 쉬는 날로 옮겨요. 긴 근무와 겹치는 날은 「근무 김」으로 알려요.' : '근무를 넣으면 FRIDAY가 운동을 근무가 가벼운 날로 옮겨요. 직접 고른 날은 그대로 둡니다.'}</div>
  </section>`;

  const showReview = isPast || (isCur && (today === addDays(ws, 6)));
  const reviewCard = w.review ? `<section class="card">
      <h2 class="sec">회고 완료 · ${esc(reviewText(w.review).title)}</h2>
      <div class="sub">이번 실험: ${esc(w.review.experiment || '')}</div>
      ${showReview ? '<button class="link mt-s" data-act="open-review" data-v="' + ws + '">다시 보기</button>' : ''}
    </section>` : showReview ? `<section class="card accent-card"><h2 class="sec">주간 회고</h2>
      <p class="sub">2분이면 돼요. 이번 주 실적으로 다음 주 목표를 정합니다.</p>
      <button class="btn primary mt-s" data-act="open-review" data-v="${ws}">회고하기</button></section>` : '';

  const hist = (w.history || []).slice(-5).reverse();
  const adjust = hist.length ? `<section class="card"><h2 class="sec">조정 기록</h2><ul class="plain">${hist.map((h) =>
    `<li class="tiny sub">${esc(METRICS[h.metric]?.name || '')}: 기본 ${h.from.base}→${h.to.base}, 도전 ${h.from.stretch}→${h.to.stretch}${h.why && h.why !== 'manual' ? ' · 놓친 날 조정' : ''}</li>`).join('')}</ul>
    <div class="tiny mute">목표를 고친 건 실패가 아니라 운영 기록이에요.</div></section>` : '';

  const mind = `<button class="card mind-link" data-act="w-mind"><b>흔들릴 때 볼 것</b><span>포기하고 싶을 때 읽는 원칙 8가지 ›</span></button>`;

  return nav + reviewCard + goals + days + adjust + mind;
}

/* ── 목표 조정 ── */
function openTargets(ctx, ws) {
  const w = ensureWeek(ctx.state, ws);
  const max = 7;
  openSheet(`<h3 class="sheet-title">이번 주 목표 조정</h3>
    <p class="sub">기본 = 컨디션 나쁜 주에도 할 수 있는 양. 도전 = 잘 되는 주의 양.</p>
    ${Object.keys(METRICS).map((k) => `<div class="tg"><b>${esc(METRICS[k].name)}</b>
      <div class="row between"><span class="tiny sub">기본</span>${stepper(`b-${k}`, w.targets[k].base, 1, max)}</div>
      <div class="row between"><span class="tiny sub">도전</span>${stepper(`s-${k}`, w.targets[k].stretch, 1, max)}</div>
      <div class="warnline" id="ow-${k}"></div></div>`).join('')}
    <button class="btn primary block mt" id="tg-save">저장</button>`, {
    onMount: (el) => {
      const check = () => Object.keys(METRICS).forEach((k) => {
        const msg = overreach(ctx.state, ws, k, stepVal(el, `b-${k}`));
        el.querySelector(`#ow-${k}`).textContent = msg || '';
      });
      bindSteppers(el, (id, v) => {
        const [kind, k] = id.split('-');
        if (kind === 'b' && stepVal(el, `s-${k}`) < v) { const o = el.querySelector(`#s-${k}`); o.textContent = v; }
        if (kind === 's' && stepVal(el, `b-${k}`) > v) { const o = el.querySelector(`#b-${k}`); o.textContent = v; }
        check();
      });
      check();
      el.querySelector('#tg-save').onclick = () => {
        Object.keys(METRICS).forEach((k) => {
          const b = stepVal(el, `b-${k}`), s = stepVal(el, `s-${k}`);
          if (b !== w.targets[k].base || s !== w.targets[k].stretch) setTargets(ctx.state, ws, k, b, s, 'manual');
        });
        planWeek(ctx.state, ws, ctx.today > ws ? ctx.today : ws);
        ctx.save(); closeSheet(true); ctx.render(); toast('목표를 저장했어요');
      };
    }
  });
}

/* ── 하루 계획 바꾸기 ── */
function openDay(ctx, date) {
  const ws = weekStart(date);
  const w = ensureWeek(ctx.state, ws);
  const cur = w.plan[date] || 'rest';
  openSheet(`<h3 class="sheet-title">${esc(fmtFull(date))}</h3>
    <div class="opts">${['chest', 'back', 'legs', 'full', 'rest'].map((s) => `<button class="opt ${s === cur ? 'rec' : ''}" data-split="${s}"><b>${esc(SPLITS[s].name)}</b></button>`).join('')}</div>
    ${w.manual[date] ? `<button class="btn ghost block mt-s" id="d-auto">${weeklyOf(ctx.state) ? '요일 루틴대로 되돌리기' : '고정 풀기 (FRIDAY에게 맡기기)'}</button>` : `<p class="tiny mute mt-s">${weeklyOf(ctx.state) ? '이번 주 이날만 바뀌어요. 요일 루틴은 그대로예요.' : '직접 고르면 그날은 고정되고, 나머지 날을 FRIDAY가 맞춰요.'}</p>`}`, {
    onMount: (el) => {
      el.querySelectorAll('[data-split]').forEach((b) => {
        b.onclick = () => {
          w.plan[date] = b.dataset.split; w.manual[date] = true;
          planWeek(ctx.state, ws, ctx.today > ws ? ctx.today : ws);
          ctx.save(); closeSheet(true); ctx.render();
        };
      });
      const a = el.querySelector('#d-auto');
      if (a) a.onclick = () => { delete w.manual[date]; planWeek(ctx.state, ws, ctx.today > ws ? ctx.today : ws); ctx.save(); closeSheet(true); ctx.render(); };
    }
  });
}

/* ── 근무·과외 넣기 ── */
function openShift(ctx, date) {
  openSheet(`<h3 class="sheet-title">${esc(fmtFull(date))} 일정</h3>
    ${seg('kind', [['work', '근무'], ['tutor', '과외']], 'work')}
    <div class="row gap mt-s"><label class="grow">시작<input id="sh-s" type="time" value="18:00"></label><label class="grow">끝<input id="sh-e" type="time" value="23:00"></label></div>
    <label class="lbl" for="sh-l">이름 (선택)</label><input id="sh-l" maxlength="20" placeholder="예: 미소지기, 수학 과외">
    <label class="check mt-s"><input type="checkbox" id="sh-rep"> 다음 주 같은 요일에도</label>
    <button class="btn primary block mt" id="sh-save">추가</button>`, {
    onMount: (el) => {
      bindSeg(el, (n, v) => { if (n === 'kind') { el.querySelector('#sh-s').value = v === 'tutor' ? '19:00' : '18:00'; el.querySelector('#sh-e').value = v === 'tutor' ? '21:00' : '23:00'; } });
      el.querySelector('#sh-save').onclick = () => {
        const start = val(el, '#sh-s'), end = val(el, '#sh-e');
        if (toMin(start) == null || toMin(end) == null || start === end) { toast('시간을 확인해 주세요'); return; }
        const kind = segVal(el, 'kind'), label = val(el, '#sh-l');
        const add = (d) => ctx.state.shifts.push({ id: uid(), date: d, kind, start, end, label });
        add(date);
        if (el.querySelector('#sh-rep').checked) add(addDays(date, 7));
        const ws = weekStart(date);
        planWeek(ctx.state, ws, ctx.today > ws ? ctx.today : ws);
        ctx.save(); closeSheet(true); ctx.render();
        toast(`${kind === 'tutor' ? '과외' : '근무'} ${spanHours(start, end)}시간 추가 · 운동 일정을 다시 맞췄어요`);
      };
    }
  });
}

/* ── 주간 회고 ── */
export function openReview(ctx, ws) {
  const rv = reviewWeek(ctx.state, ws);
  const tx = reviewText(rv);
  const exps = [...new Set([rv.experiment, ...Object.values(EXPERIMENTS)])];
  openSheet(`<div class="fr-tag">FRIDAY · ${esc(weekLabel(ws))} 회고</div>
    <h3 class="sheet-title">${esc(tx.title)}</h3>
    <p class="sub">${esc(tx.text)}</p>
    <ul class="rv">${Object.entries(rv.metrics).map(([k, m]) => `<li class="${m.level}"><span>${esc(METRICS[k].name)}</span><b>${m.done}${METRICS[k].unit}</b><em>기본 ${m.base} · 도전 ${m.stretch}</em></li>`).join('')}</ul>
    ${rv.resets ? `<p class="tiny sub">이번 주 조정 ${rv.resets}번. 가장 많았던 이유에 맞춰 실험을 골랐어요.</p>` : ''}
    <label class="lbl">다음 주 실험 하나</label>
    <select id="rv-exp">${exps.map((e) => `<option ${e === rv.experiment ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>
    <label class="lbl">다음 주 목표 <span class="tiny mute">FRIDAY 제안 — 고칠 수 있어요</span></label>
    ${Object.keys(METRICS).map((k) => `<div class="row between tg-row"><span>${esc(METRICS[k].name)}</span><span class="row gap-s">기본 ${stepper(`rb-${k}`, rv.next[k].base, 1, 7)} 도전 ${stepper(`rs-${k}`, rv.next[k].stretch, 1, 7)}</span></div>`).join('')}
    ${rv.notes.length ? `<ul class="plain tiny sub mt-s">${rv.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <button class="btn primary block mt" id="rv-save">다음 주 이렇게 가기</button>`, {
    tall: true,
    onMount: (el) => {
      bindSteppers(el, (id, v) => {
        const [kind, k] = id.split('-');
        if (kind === 'rb' && stepVal(el, `rs-${k}`) < v) el.querySelector(`#rs-${k}`).textContent = v;
        if (kind === 'rs' && stepVal(el, `rb-${k}`) > v) el.querySelector(`#rb-${k}`).textContent = v;
      });
      el.querySelector('#rv-save').onclick = () => {
        Object.keys(METRICS).forEach((k) => { rv.next[k] = { base: stepVal(el, `rb-${k}`), stretch: stepVal(el, `rs-${k}`) }; });
        saveReview(ctx.state, ws, rv, el.querySelector('#rv-exp').value);
        // 다음 주가 이미 만들어져 있고 아직 시작 전이면 새 목표를 반영
        const nws = addDays(ws, 7);
        const nw = ctx.state.weeks[nws];
        if (nw && nws >= weekStart(ctx.today)) {
          const n = activeDays(nws).length;
          Object.keys(METRICS).forEach((k) => {
            const t = rv.next[k];
            nw.targets[k] = { base: Math.min(t.base, n), stretch: Math.min(t.stretch, n) };
          });
          planWeek(ctx.state, nws, ctx.today > nws ? ctx.today : nws);
        }
        ctx.save(); closeSheet(true); ctx.render(); toast('다음 주 계획을 정했어요. 한 주 수고했어요, 보스.');
      };
    }
  });
}

function openMind() {
  openSheet(`<h3 class="sheet-title">흔들릴 때 볼 것</h3>
    <ol class="mind">${MINDSET.map((m) => `<li><b>${esc(m.t)}</b><p>${esc(m.d)}</p></li>`).join('')}</ol>`, { tall: true });
}

export const actions = {
  'w-nav': (ctx, el) => { ctx.weekView = addDays(ctx.weekView || weekStart(ctx.today), +el.dataset.v); ctx.render(); },
  'w-targets': (ctx) => openTargets(ctx, ctx.weekView || weekStart(ctx.today)),
  'w-day': (ctx, el) => openDay(ctx, el.dataset.v),
  'w-weekly': (ctx) => openWeekly(ctx),
  'w-shift': (ctx, el) => openShift(ctx, el.dataset.v),
  'w-shift-rm': (ctx, el) => {
    const sh = ctx.state.shifts.find((s) => s.id === el.dataset.v);
    if (!sh) return;
    ctx.state.shifts = ctx.state.shifts.filter((s) => s.id !== sh.id);
    hideShift(ctx.state, sh);                      // 캘린더에서 온 근무는 다시 넣지 않는다
    const ws = weekStart(sh.date);
    planWeek(ctx.state, ws, ctx.today > ws ? ctx.today : ws);
    ctx.save(); ctx.render();
  },
  'w-replan': (ctx) => {
    const ws = ctx.weekView || weekStart(ctx.today);
    const w = ensureWeek(ctx.state, ws);
    const hasManual = Object.keys(w.manual).some((d) => d >= ctx.today);
    const run = () => { Object.keys(w.manual).forEach((d) => { if (d >= ctx.today) delete w.manual[d]; }); planWeek(ctx.state, ws, ctx.today > ws ? ctx.today : ws); ctx.save(); ctx.render(); toast(weeklyOf(ctx.state) ? '남은 날을 요일 루틴대로 되돌렸어요' : '남은 날을 다시 배치했어요'); };
    if (hasManual) confirmSheet('남은 날을 다시 배치할까요?', weeklyOf(ctx.state) ? '직접 바꾼 날도 풀고 요일 루틴대로 되돌려요.' : '직접 고정한 날도 풀고 FRIDAY가 근무 일정을 보고 다시 정해요.', '다시 배치', run);
    else run();
  },
  'w-import': (ctx) => ctx.refreshCalendar(true),
  'w-mind': () => openMind(),
  'open-review': (ctx, el) => openReview(ctx, el.dataset.v)
};
