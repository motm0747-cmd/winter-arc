/* 루틴 편집 · FRIDAY 루틴 점검
 * 편집은 시트 안의 임시 사본(draft)에서 하고, 저장할 때만 state 에 반영한다. */
import { esc, today as todayOf, DOW_KO } from '../core.js';
import { WEEKLY_SPLITS, weeklyOf, weeklyCheck, setWeekly, isTrain } from '../plan.js';
import { phaseOf } from '../arc.js';
import { SPLITS, ROUTINE_SPLITS, routineOf, cleanItem, isCustomRoutine, routineCheck, routinePrompt } from '../health.js';
import { openSheet, closeSheet, toast, confirmSheet } from '../ui.js';

const AI_CACHE = 'arc_routine_ai';

function rowHtml(x, i, n) {
  return `<li class="rt-row" data-i="${i}">
    <div class="row gap">
      <input class="grow" data-k="ex" value="${esc(x.ex)}" maxlength="30" placeholder="종목 이름" aria-label="종목 이름">
      <button class="icon-btn" data-mv="-1" ${i === 0 ? 'disabled' : ''} aria-label="위로">↑</button>
      <button class="icon-btn" data-mv="1" ${i === n - 1 ? 'disabled' : ''} aria-label="아래로">↓</button>
      <button class="icon-btn" data-rm aria-label="지우기">✕</button>
    </div>
    <div class="rt-nums">
      <label>세트<input type="number" inputmode="numeric" min="1" max="10" data-k="sets" value="${x.sets}"></label>
      <label>반복<input type="number" inputmode="numeric" min="1" max="50" data-k="lo" value="${x.lo}"></label>
      <span class="tiny mute">~</span>
      <label class="nolbl"><input type="number" inputmode="numeric" min="1" max="100" data-k="hi" value="${x.hi}" aria-label="반복 최대"></label>
    </div>
    <div class="rt-flags">
      <label class="check sm"><input type="checkbox" data-k="ss" ${x.ss ? 'checked' : ''} ${i === n - 1 ? 'disabled' : ''}> 다음 종목과 슈퍼세트</label>
      <label class="check sm"><input type="checkbox" data-k="bw" ${x.bw ? 'checked' : ''}> 맨몸</label>
      <label class="check sm"><input type="checkbox" data-k="lower" ${x.lower ? 'checked' : ''}> 하체 복합(+5kg)</label>
    </div>
    <input class="tiny-in" data-k="alt" value="${esc(x.alt || '')}" maxlength="30" placeholder="대체 종목 메모 (선택, 예: 머신 / 덤벨)" aria-label="대체 종목">
  </li>`;
}

/* 시트 입력값 → draft */
function readRows(el) {
  return [...el.querySelectorAll('.rt-row')].map((li) => {
    const g = (k) => li.querySelector(`[data-k="${k}"]`);
    return { ex: g('ex').value, sets: g('sets').value, lo: g('lo').value, hi: g('hi').value, ss: g('ss').checked, bw: g('bw').checked, lower: g('lower').checked, alt: g('alt').value };
  });
}

export function openRoutine(ctx, split) {
  let draft = routineOf(ctx.state, split);
  const body = () => `<h3 class="sheet-title">루틴 편집 · ${esc(SPLITS[split].name)}</h3>
    <div class="chips">${ROUTINE_SPLITS.map((s) => `<button class="chip sm ${s === split ? 'on' : ''}" data-rt-split="${s}">${esc(SPLITS[s].short)}</button>`).join('')}</div>
    <p class="tiny sub mt-s">무게 제안은 종목 이름으로 지난 기록을 찾아요. 이름을 바꾸면 그 종목은 새로 시작해요.</p>
    <ul class="rt-list">${draft.map((x, i) => rowHtml(x, i, draft.length)).join('')}</ul>
    <button class="btn ghost block" id="rt-add">+ 종목 추가</button>
    <div class="row gap mt">
      ${isCustomRoutine(ctx.state, split) ? '<button class="btn ghost" id="rt-reset">기본값</button>' : ''}
      <button class="btn primary grow" id="rt-save">저장</button>
    </div>`;

  const mount = (el) => {
    const redraw = () => { el.innerHTML = body(); mount(el); };
    el.querySelector('#rt-add').onclick = () => {
      draft = readRows(el); draft.push({ ex: '', sets: 3, lo: 8, hi: 12 }); redraw();
      const ins = el.querySelectorAll('[data-k="ex"]'); ins[ins.length - 1].focus();
    };
    el.querySelectorAll('[data-mv]').forEach((b) => { b.onclick = () => {
      draft = readRows(el);
      const i = +b.closest('.rt-row').dataset.i, j = i + +b.dataset.mv;
      [draft[i], draft[j]] = [draft[j], draft[i]]; redraw();
    }; });
    el.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => {
      draft = readRows(el); draft.splice(+b.closest('.rt-row').dataset.i, 1); redraw();
    }; });
    el.querySelectorAll('[data-rt-split]').forEach((b) => { b.onclick = () => {
      const next = b.dataset.rtSplit;
      if (next === split) return;
      const changed = JSON.stringify(readRows(el).map(cleanItem).filter(Boolean)) !== JSON.stringify(routineOf(ctx.state, split));
      if (changed) { toast('바꾼 내용을 먼저 저장해 주세요'); return; }
      openRoutine(ctx, next);
    }; });
    const reset = el.querySelector('#rt-reset');
    if (reset) reset.onclick = () => confirmSheet('기본 루틴으로 되돌릴까요?', `${esc(SPLITS[split].name)} 루틴이 처음 값으로 돌아가요. 운동 기록은 그대로예요.`, '되돌리기', () => {
      const r = { ...(ctx.state.settings.routines || {}) }; delete r[split];
      ctx.state.settings.routines = r; ctx.save(); ctx.render(); toast('기본 루틴으로 되돌렸어요');
    });
    el.querySelector('#rt-save').onclick = () => {
      const rows = readRows(el);
      const clean = rows.map(cleanItem).filter(Boolean);
      if (!clean.length) { toast('종목을 하나 이상 넣어 주세요'); return; }
      const names = clean.map((x) => x.ex);
      if (new Set(names).size !== names.length) { toast('같은 이름의 종목이 두 번 있어요'); return; }
      if (clean.length && clean[clean.length - 1].ss) delete clean[clean.length - 1].ss;
      ctx.state.settings.routines = { ...(ctx.state.settings.routines || {}), [split]: clean };
      ctx.save(); closeSheet(true); ctx.render();
      toast(rows.length !== clean.length ? '이름이 빈 종목은 빼고 저장했어요' : '루틴을 저장했어요');
    };
  };
  openSheet(body(), { onMount: mount, tall: true });
}

/* ── FRIDAY 루틴 점검 ── */
const sig = (state) => JSON.stringify([ROUTINE_SPLITS.map((s) => routineOf(state, s)), state.profile.split]);

export function openRoutineCheck(ctx) {
  const state = ctx.state;
  const c = routineCheck(state);
  const phase = phaseOf(todayOf());
  let cache = null;
  try { cache = JSON.parse(localStorage.getItem(AI_CACHE) || 'null'); } catch (e) {}
  const cached = cache && cache.sig === sig(state) ? cache.text : '';
  const order = ['chest', 'back', 'legs'];
  const html = `<div class="fr-tag">FRIDAY · 루틴 점검</div>
    <h3 class="sheet-title">${c.items.filter((i) => i.level === 'warn').length ? '몇 군데만 손보면 좋아요' : '전체적으로 잘 짜여 있어요'}</h3>
    <div class="rc-sess">${order.map((s) => `<div><b>${esc(SPLITS[s].short)}</b><span>주 ${c.freq[s] || 0}회 · 약 ${c.sessions[s]}분</span></div>`).join('')}</div>
    <h4 class="sec mt">근육별 주간 세트 <span class="tiny mute">보조 근육은 절반으로 셈</span></h4>
    <ul class="rc-vol">${Object.entries(c.vol).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<li class="${v < 8 ? 'low' : v > 24 ? 'high' : ''}"><span>${esc(k)}</span><b>${v}</b></li>`).join('')}</ul>
    <h4 class="sec mt">짚어볼 점</h4>
    <ul class="rc-items">${c.items.length ? c.items.map((i) => `<li class="${i.level}">${esc(i.text)}</li>`).join('') : '<li>큰 문제는 없어요. 지금 루틴을 꾸준히 하는 게 가장 중요해요.</li>'}</ul>
    <div class="fr-ai mt" id="rc-ai">${cached ? aiHtml(cached) : '<button class="btn ghost block" id="rc-ask">FRIDAY에게 조언 받기 (AI)</button>'}</div>
    <p class="tiny mute mt-s">기준: 근육별 주 10세트 이상에서 근비대가 더 크다는 메타분석(Schoenfeld 외, 2017, J Sports Sci). 세트 수는 참고용이에요 — 기록이 늘고 있으면 지금 루틴이 맞는 거예요.</p>
    <div class="row gap mt"><button class="btn ghost grow" data-act="sheet-close">닫기</button><button class="btn primary grow" id="rc-edit">루틴 편집</button></div>`;
  openSheet(html, {
    tall: true,
    onMount: (el) => {
      el.querySelector('#rc-edit').onclick = () => openRoutine(ctx, 'chest');
      const ask = el.querySelector('#rc-ask');
      if (!ask) return;
      ask.onclick = async () => {
        const sy = window.Sync;
        if (!state.settings.ai) { toast('「나」에서 AI 사용을 켜 주세요'); return; }
        if (!sy || !sy.aiReady || !sy.aiReady()) { toast('AI 조언은 로그인해야 쓸 수 있어요'); return; }
        const box = el.querySelector('#rc-ai');
        box.innerHTML = '<div class="tiny sub">FRIDAY가 루틴을 보는 중…</div>';
        try {
          const text = String(await sy.callAI(routinePrompt(state, c, phase)) || '').trim().slice(0, 900);
          if (!text) throw new Error('빈 응답');
          try { localStorage.setItem(AI_CACHE, JSON.stringify({ sig: sig(state), text, at: Date.now() })); } catch (e) {}
          if (el.isConnected) box.innerHTML = aiHtml(text);
        } catch (e) {
          if (el.isConnected) box.innerHTML = `<div class="tiny warn-t">AI 조언을 받지 못했어요 (${esc(e.message || '오류')}). 위 점검 결과는 그대로 유효해요.</div>`;
        }
      };
    }
  });
}

function aiHtml(text) {
  const lines = text.split(/\n+/).map((l) => l.replace(/^[•\-*·]\s*/, '').trim()).filter(Boolean);
  return `<div class="fr-tag">FRIDAY 조언</div><ul class="rc-ai">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
}


/* ── 요일별 루틴 ──
 * 월~일 각 요일에 부위(가슴·등·하체) 또는 휴식을 고른다. 끄면 예전처럼 FRIDAY가 근무를 보고 배치한다. */
const WK_LABEL = { chest: '가슴', back: '등', legs: '하체', rest: '휴식' };
export function openWeekly(ctx) {
  const st = ctx.state;
  const cur = weeklyOf(st);
  let fixed = !!cur;
  /* 처음 켤 땐 지금 이번 주 배치(없으면 분할 순서)를 출발점으로 */
  let draft = cur ? cur.slice() : (() => {
    const seq = (st.profile.split || []).slice();
    const pick = [0, 1, 2, 3, 4, 5, 6].map(() => 'rest');
    const slots = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] }[Math.min(6, Math.max(2, seq.length))];
    slots.forEach((d, i) => { pick[d] = seq[i] || 'chest'; });
    return pick;
  })();
  const body = () => {
    const chk = weeklyCheck(st, draft, ctx.today);
    return `<h3 class="sheet-title">요일별 루틴</h3>
    <div class="seg mt-s" role="tablist">
      <button class="${fixed ? '' : 'on'}" data-wk-mode="auto">FRIDAY 자동 배치</button>
      <button class="${fixed ? 'on' : ''}" data-wk-mode="fixed">요일 고정</button>
    </div>
    ${fixed ? `<ul class="wk-grid mt">${DOW_KO.map((n, i) => `<li><b class="${i >= 5 ? 'we' : ''}">${n}</b><div class="chips">${WEEKLY_SPLITS.map((s) => `<button class="chip sm ${draft[i] === s ? 'on' : ''}" data-wk-d="${i}" data-wk-s="${s}" aria-pressed="${draft[i] === s}">${WK_LABEL[s]}</button>`).join('')}</div></li>`).join('')}</ul>
      <div class="tiny sub mt-s">주 ${draft.filter(isTrain).length}회 · 가슴 ${draft.filter((x) => x === 'chest').length} · 등 ${draft.filter((x) => x === 'back').length} · 하체 ${draft.filter((x) => x === 'legs').length}</div>
      ${chk.error ? `<div class="note warn mt-s">${esc(chk.error)}</div>` : ''}
      ${chk.notes.map((t) => `<div class="note mt-s">${esc(t)}</div>`).join('')}
      <p class="tiny mute mt-s">이번 주부터 적용돼요. 하루만 바꾸려면 「이번 주」에서 그날을 누르세요. 운동을 놓치면 FRIDAY가 쉬는 날로 옮기자고 제안하고, 목표를 낮추면 뒤쪽 요일부터 쉬어요.</p>`
    : `<p class="sub mt">근무·과외 일정을 보고 FRIDAY가 매주 운동하기 좋은 날을 골라요. 분할 순서와 주 횟수는 「나 → 프로필」에서 바꿔요.</p>`}
    <div class="row gap mt"><button class="btn ghost grow" data-act="sheet-close">취소</button><button class="btn primary grow" id="wk-save" ${fixed && !chk.ok ? 'disabled' : ''}>저장</button></div>`;
  };
  const mount = (el) => {
    const redraw = () => { el.innerHTML = body(); mount(el); };
    el.querySelectorAll('[data-wk-mode]').forEach((b) => { b.onclick = () => { fixed = b.dataset.wkMode === 'fixed'; redraw(); }; });
    el.querySelectorAll('[data-wk-d]').forEach((b) => { b.onclick = () => { draft[+b.dataset.wkD] = b.dataset.wkS; redraw(); }; });
    el.querySelector('#wk-save').onclick = () => {
      if (fixed && !weeklyCheck(st, draft, ctx.today).ok) return;
      setWeekly(st, fixed ? draft : null, ctx.today);
      ctx.save(); closeSheet(true); ctx.render();
      toast(fixed ? `요일 고정 저장 · 주 ${draft.filter(isTrain).length}회` : 'FRIDAY 자동 배치로 바꿨어요');
    };
  };
  openSheet(body(), { onMount: mount, tall: true });
}
