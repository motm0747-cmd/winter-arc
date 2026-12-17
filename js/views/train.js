/* 운동 — 오늘의 루틴, 세트 기록, 다음 중량 제안, 최근 기록 */
import { esc, uid, num, addDays, fmtFull, weekStart } from '../core.js';
import { phaseOf } from '../arc.js';
import { SPLITS, templateFor, suggest, workoutOn, workoutDone, e1rm, strengthDrop, lastSession } from '../health.js';
import { ensureWeek, isTrain, planWeek, weeklyOf, weeklyCount } from '../plan.js';
import { toast, confirmSheet, fmtN } from '../ui.js';
import { openRoutine, openRoutineCheck, openWeekly } from './routine.js';

const josaWa = (w) => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '과' : '와'; };
const RPE = ['', '6', '7', '7.5', '8', '8.5', '9', '9.5', '10'];

function getOrCreate(state, date, split) {
  let w = workoutOn(state, date);
  if (!w) {
    w = { id: uid(), date, split, pt: false, minimal: split === 'full', sets: [], cardio: 0, abs: false, extra: [] };
    state.workouts.push(w);
  }
  w.extra = w.extra || [];
  return w;
}

function splitFor(ctx, date) {
  const wo = workoutOn(ctx.state, date);
  if (wo && wo.split) return wo.split;
  if (ctx.trainSplit && ctx.trainSplit[date]) return ctx.trainSplit[date];
  const w = ensureWeek(ctx.state, weekStart(date));
  const p = w.plan[date];
  return isTrain(p) ? p : 'chest';
}

export function render(ctx) {
  const { state, today } = ctx;
  const date = ctx.trainDate || today;
  const split = splitFor(ctx, date);
  const phase = phaseOf(date);
  const deload = !!(phase && phase.deload);
  const wo = workoutOn(state, date);
  const w = ensureWeek(state, weekStart(date));
  const planned = w.plan[date];
  const tpl = templateFor(state, split, deload);
  const names = tpl.map((t) => t.ex);
  const extra = [...new Set([...(wo?.extra || []), ...(wo?.sets || []).map((s) => s.ex)])].filter((x) => !names.includes(x));
  const rows = [...tpl, ...extra.map((ex) => ({ ex, sets: 3, lo: 8, hi: 12, custom: true }))];

  const dates = [...new Set([today, addDays(today, -1), date])].sort().reverse();
  const head = `<section class="card">
    <div class="chips" role="tablist">${dates.map((d) => `<button class="chip ${d === date ? 'on' : ''}" data-act="t-date" data-v="${d}">${d === today ? '오늘' : d === addDays(today, -1) ? '어제' : fmtFull(d)}</button>`).join('')}</div>
    <h2 class="title mt-s">${esc(SPLITS[split].name)}${deload ? ' <span class="badge">디로드</span>' : ''}</h2>
    <div class="sub">${isTrain(planned) ? (planned === split ? '오늘 계획대로' : `계획은 ${esc(SPLITS[planned].name)} — 바꿔도 괜찮아요`) : '계획에 없던 날 — 기록하면 이번 주 운동으로 세요'}</div>
    <div class="chips mt-s">${['chest', 'back', 'legs', 'full'].map((s) => `<button class="chip sm ${s === split ? 'on' : ''}" data-act="t-split" data-v="${s}" ${wo && wo.sets.length && s !== split ? 'disabled' : ''}>${esc(SPLITS[s].short)}</button>`).join('')}</div>
    <label class="check mt-s"><input type="checkbox" data-act="t-pt" ${wo?.pt ? 'checked' : ''}> PT 세션 <span class="tiny mute">(트레이너 루틴이 우선 — 한 종목씩 자유롭게 기록)</span></label>
    <div class="row gap mt-s"><button class="btn ghost sm grow" data-act="t-routine" data-v="${split}">루틴 편집</button><button class="btn ghost sm grow" data-act="t-check">FRIDAY 루틴 점검</button></div>
    <button class="btn ghost sm block mt-s" data-act="t-weekly">요일별 루틴 · ${weeklyOf(state) ? `요일 고정 (주 ${weeklyCount(weeklyOf(state))}회)` : 'FRIDAY 자동 배치'}</button>
    ${deload ? '<div class="note">디로드 주간: 무게 10%↓, 세트 60%. 회복해야 다음 3주를 밀 수 있어요.</div>' : ''}
  </section>`;

  const cards = rows.map((t, idx) => {
    const ssWith = t.ss ? rows[idx + 1] : (rows[idx - 1] && rows[idx - 1].ss ? rows[idx - 1] : null);
    const sug = suggest(state, t, date, deload);
    const logged = (wo?.sets || []).map((s, i) => ({ ...s, i })).filter((s) => s.ex === t.ex);
    const drop = phase && phase.diet === 'cut' && !t.custom ? strengthDrop(state, t.ex, date) : null;
    const last = sug.last || lastSession(state, t.ex, date);
    const defW = logged.length ? logged[logged.length - 1].w : (sug.w ?? '');
    const defR = logged.length ? logged[logged.length - 1].r : sug.r;
    const key = encodeURIComponent(t.ex);
    return `<section class="card ex${ssWith ? (t.ss ? ' ss-a' : ' ss-b') : ''}" data-ex="${key}">
      ${t.ss ? `<div class="ss-tag">슈퍼세트 · ${esc(rows[idx + 1].ex)}${josaWa(rows[idx + 1].ex)} 번갈아</div>` : ''}
      <div class="row between"><b class="ex-n">${esc(t.ex)}</b><span class="tiny mute">${t.sets}세트 · ${t.lo}~${t.hi}회${t.bw ? ' · 맨몸' : ''}</span></div>
      ${t.alt ? `<div class="tiny mute">대체: ${esc(t.alt)}</div>` : ''}
      <div class="tiny sub">${sug.w != null ? `제안 <b>${fmtN(sug.w, 1)}kg × ${sug.r}회</b> · ` : ''}${esc(sug.note)}</div>
      ${last ? `<div class="tiny mute">지난번 ${esc(fmtFull(last.date))}: ${last.sets.map((s) => `${fmtN(s.w, 1)}×${s.r}`).join(', ')}</div>` : ''}
      ${drop ? '<div class="note warn">최근 두 번 추정 1RM이 최고치보다 10% 넘게 낮아요. 수면·탄수화물을 확인해요.</div>' : ''}
      ${logged.length ? `<ol class="sets">${logged.map((s, n) => `<li><span>${n + 1}</span><b>${fmtN(s.w, 1)}kg × ${s.r}</b>${s.rpe ? `<em>RPE ${esc(s.rpe)}</em>` : ''}<button class="x" data-act="t-del" data-v="${s.i}" aria-label="세트 지우기">✕</button></li>`).join('')}</ol>` : ''}
      <div class="set-in">
        <input type="number" inputmode="decimal" step="0.5" min="0" placeholder="kg" value="${esc(defW)}" data-f="w" aria-label="무게">
        <input type="number" inputmode="numeric" min="1" max="100" placeholder="회" value="${esc(defR)}" data-f="r" aria-label="횟수">
        <select data-f="rpe" aria-label="RPE">${RPE.map((r) => `<option value="${r}">${r ? `RPE ${r}` : 'RPE'}</option>`).join('')}</select>
        <button class="btn primary sm" data-act="t-add">+ 세트</button>
      </div>
    </section>`;
  }).join('');

  const showCardio = SPLITS[split].cardio;
  const finish = `<section class="card">
    <div class="row gap wrap">
      <label class="grow">유산소 (분)<input type="number" inputmode="numeric" min="0" max="300" value="${esc(wo?.cardio || '')}" placeholder="${showCardio ? '20~30' : '선택'}" data-act-change="t-cardio"></label>
      <label class="check"><input type="checkbox" data-act="t-abs" ${wo?.abs ? 'checked' : ''}> 복근 완료</label>
    </div>
    <div class="row gap mt-s"><input id="t-custom" placeholder="다른 종목 추가 (예: 딥스)" maxlength="30"><button class="btn ghost sm" data-act="t-custom">추가</button></div>
    ${workoutDone(wo) ? `<div class="done-line">✓ ${fmtFull(date)} 운동으로 기록됐어요${wo.minimal ? ' (최소 버전)' : ''}</div>` : '<div class="tiny mute mt-s">세트를 하나라도 기록하면 이 날 운동으로 셉니다.</div>'}
  </section>`;

  const hist = [...state.workouts].filter(workoutDone).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  const history = hist.length ? `<section class="card"><h2 class="sec">최근 기록</h2><ul class="hist">${hist.map((h) => {
    const vol = Math.round((h.sets || []).reduce((a, s) => a + (num(s.w) || 0) * (num(s.r) || 0), 0));
    const best = Math.max(0, ...(h.sets || []).map((s) => e1rm(s.w, s.r) || 0));
    return `<li><div><b>${esc(fmtFull(h.date))}</b> ${esc(SPLITS[h.split]?.name || '')}${h.pt ? ' <span class="badge">PT</span>' : ''}${h.minimal ? ' <span class="badge">최소</span>' : ''}</div>
      <span class="tiny sub">${h.sets.length}세트 · 볼륨 ${fmtN(vol)}kg${best ? ` · 최고 추정 1RM ${fmtN(best, 1)}kg` : ''}${h.cardio ? ` · 유산소 ${h.cardio}분` : ''}</span>
      <button class="x" data-act="t-rm" data-v="${h.id}" aria-label="이 기록 지우기">✕</button></li>`;
  }).join('')}</ul></section>` : '';

  return head + cards + finish + history;
}

function touched(ctx, date) {
  // 기록이 바뀌면 이번 주 남은 계획을 다시 맞춘다 (계획에 없던 날 운동 → 남은 날 하나 줄이기)
  const ws = weekStart(date);
  ensureWeek(ctx.state, ws);
  planWeek(ctx.state, ws, ctx.today > date ? ctx.today : addDays(date, 1));
  ctx.save();
}

export const actions = {
  't-routine': (ctx, el) => openRoutine(ctx, el.dataset.v === 'rest' ? 'chest' : el.dataset.v),
  't-check': (ctx) => openRoutineCheck(ctx),
  't-weekly': (ctx) => openWeekly(ctx),
  't-date': (ctx, el) => { ctx.trainDate = el.dataset.v; ctx.render(); },
  't-split': (ctx, el) => {
    const date = ctx.trainDate || ctx.today;
    const wo = workoutOn(ctx.state, date);
    if (wo && wo.sets.length) return;
    if (wo) { wo.split = el.dataset.v; wo.minimal = el.dataset.v === 'full'; ctx.save(); }
    ctx.trainSplit = { ...(ctx.trainSplit || {}), [date]: el.dataset.v };
    ctx.render();
  },
  't-add': (ctx, el) => {
    const date = ctx.trainDate || ctx.today;
    const card = el.closest('[data-ex]');
    const ex = decodeURIComponent(card.dataset.ex);
    const w = num(card.querySelector('[data-f=w]').value);
    const r = Math.round(num(card.querySelector('[data-f=r]').value, 0));
    const rpe = card.querySelector('[data-f=rpe]').value;
    if (w == null || w < 0 || w > 500) { toast('무게를 확인해 주세요 (맨몸이면 0)'); return; }
    if (!r || r < 1 || r > 100) { toast('횟수를 확인해 주세요'); return; }
    const wo = getOrCreate(ctx.state, date, splitFor(ctx, date));
    const first = !workoutDone(wo);
    wo.sets.push({ ex, w, r, rpe: rpe || null, at: new Date().toISOString() });
    touched(ctx, date);
    if (first) toast('오늘 운동으로 기록됐어요. 좋습니다, 보스.');
    ctx.render();
  },
  't-del': (ctx, el) => {
    const wo = workoutOn(ctx.state, ctx.trainDate || ctx.today);
    if (!wo) return;
    wo.sets.splice(+el.dataset.v, 1);
    touched(ctx, wo.date); ctx.render();
  },
  't-pt': (ctx, el) => {
    const date = ctx.trainDate || ctx.today;
    const wo = getOrCreate(ctx.state, date, splitFor(ctx, date));
    const was = !!wo.pt; wo.pt = el.checked;
    const p = ctx.state.profile;
    if (!was && wo.pt && p.ptLeft > 0) p.ptLeft--;
    else if (was && !wo.pt) p.ptLeft = (p.ptLeft || 0) + 1;
    ctx.save(); ctx.render();
  },
  't-abs': (ctx, el) => {
    const date = ctx.trainDate || ctx.today;
    const wo = getOrCreate(ctx.state, date, splitFor(ctx, date));
    wo.abs = el.checked; ctx.save();
  },
  't-cardio': (ctx, el) => {
    const date = ctx.trainDate || ctx.today;
    const v = Math.round(num(el.value, 0));
    const wo = getOrCreate(ctx.state, date, splitFor(ctx, date));
    wo.cardio = Math.max(0, Math.min(300, v));
    touched(ctx, date); ctx.render();
  },
  't-custom': (ctx) => {
    const inp = document.getElementById('t-custom');
    const name = (inp.value || '').trim();
    if (!name) return;
    const date = ctx.trainDate || ctx.today;
    const wo = getOrCreate(ctx.state, date, splitFor(ctx, date));
    if (!wo.extra.includes(name)) wo.extra.push(name);
    ctx.save(); ctx.render();
  },
  't-rm': (ctx, el) => {
    const wo = ctx.state.workouts.find((w) => w.id === el.dataset.v);
    if (!wo) return;
    confirmSheet('이 운동 기록을 지울까요?', `${esc(fmtFull(wo.date))} · ${wo.sets.length}세트`, '지우기', () => {
      ctx.state.workouts = ctx.state.workouts.filter((w) => w.id !== wo.id);
      touched(ctx, wo.date); ctx.render();
    }, { danger: true });
  }
};
