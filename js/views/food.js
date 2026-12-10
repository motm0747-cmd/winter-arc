/* 식단 — FRIDAY와 목표를 정하고, 기록하면 FRIDAY가 검토한다
 *  · 목표: 규칙 계산값은 출발점. FRIDAY와 대화로 기간별 목표를 합의하면 그게 우선한다.
 *  · 기록: 단백질 블록 탭 또는 "점심 순대국밥"처럼 말로 — FRIDAY가 단백질·칼로리를 추정한다.
 *  · 검토: 저녁에 식단을 열면 그날 식단을 한 번 자동 검토, 주간 돌아보기는 버튼으로. */
import { esc, uid, num, addDays, weekStart, weekDays, fmtFull, fmtMD, DOW_KO, dow, day as dayOf, hourNow } from '../core.js';
import { logFeedback } from '../feedback.js';
import { phaseOf, ARC } from '../arc.js';
import { foodsOf, MEAL_KINDS, proteinOf, mealCounts, weightTrend, rateAdvice, fatGoal, targets } from '../health.js';
import { proteinTarget } from '../plan.js';
import { targetsFor, plansOf, talkDue, targetChatPrompt, readProposal, applyProposal, guard, ruleProposal, mealReviewPrompt, weekReviewPrompt, mealParsePrompt, readMeal, kcalOf } from '../nutrition.js';
import { aiReady, aiBlocker, ask, extractJson, fmtSpeech } from '../friday.js';
import { openChat, runReview } from './chat.js';
import { openSheet, closeSheet, toast, seg, bindSeg, segVal, fmtN, val } from '../ui.js';

const SLOTS = ['아침', '점심', '저녁', '간식'];
const slotNow = () => { const h = hourNow(); return h < 10 ? '아침' : h < 15 ? '점심' : h < 21 ? '저녁' : '간식'; };
const mealSig = (r) => JSON.stringify((r?.meals || []).map((m) => [m.kind, m.p, m.kcal || 0, (m.items || []).join(','), m.memo || '']));

export function render(ctx) {
  const { state, today } = ctx;
  const phase = phaseOf(today);
  const t = targetsFor(state, today);
  const rec = state.days[today] || { meals: [] };
  const p = proteinOf(rec), pt = proteinTarget(state, today);
  const k = kcalOf(rec);
  const sun = dow(today) === 6;
  const pct = Math.min(100, Math.round((p / pt) * 100));
  const due = talkDue(state, today);
  const ai = aiReady(state);

  /* ① 목표 — FRIDAY와 합의 */
  const upcoming = plansOf(state).filter((x) => x.to >= today).slice(0, 4);
  const tgt = t ? `<section class="card">
    <div class="row between"><h2 class="sec">${t.src === 'friday' ? `「${esc(t.plan.label)}」 목표` : '오늘 목표 <span class="tiny mute">기본 계산값</span>'}</h2><span class="badge">${esc(phase ? phase.name : '시작 전')}</span></div>
    <div class="macros">
      <div><b>${fmtN(t.kcal)}</b><span>kcal</span></div>
      <div><b>${t.protein}</b><span>단백질 g</span></div>
      <div><b>${t.carbs}</b><span>탄수 g</span></div>
      <div><b>${t.fat}</b><span>지방 g</span></div>
    </div>
    ${t.src === 'friday' && t.plan.why ? `<div class="tiny sub mt-s">FRIDAY: ${esc(t.plan.why)}</div>` : ''}
    ${upcoming.length > 1 || (upcoming.length && t.src !== 'friday') ? `<ul class="plan-tl">${upcoming.map((x) => `<li class="${x.from <= today ? 'now' : ''}"><span>${fmtMD(x.from)}–${fmtMD(x.to)}</span><b>${esc(x.label)}</b><em>${fmtN(x.kcal)}kcal · P${x.protein}</em></li>`).join('')}</ul>` : ''}
    ${due.due ? `<div class="talk-cta"><div><b>FRIDAY와 목표 정하기</b><span>${esc(due.why)}</span></div><button class="btn primary sm" data-act="f-talk">이야기하기</button></div>`
      : `<div class="row gap mt-s"><button class="btn ghost sm grow" data-act="f-talk">FRIDAY와 목표 다시 이야기</button></div>`}
    ${!ai ? `<div class="tiny mute mt-s">${esc(aiBlocker(state))} 로그인 전에는 <button class="link tiny" data-act="f-manual">기본안으로 직접 정하기</button></div>` : ''}
  </section>` : '<section class="card"><p class="sub">「나」에서 키·출생 연도·체중을 넣으면 FRIDAY와 목표를 정할 수 있어요.</p></section>';

  /* ② 오늘 기록 */
  const today_ = `<section class="card">
    <div class="row between"><h2 class="sec">오늘</h2><span class="tiny sub">단백질 ${p} / ${pt}g${k ? ` · 약 ${fmtN(k)}${t ? ` / ${fmtN(t.kcal)}` : ''}kcal` : ''}</span></div>
    <div class="ring-bar"><i style="width:${pct}%"></i></div>
    ${sun ? '<div class="note">일요일은 자유식 — 계획에 이미 들어가 있어요. 단백질만 챙기면 됩니다.</div>' : ''}
    <div class="say mt-s"><input id="f-say" maxlength="200" placeholder="말로 기록 · 예: 점심 순대국밥, 저녁 닭가슴살 2팩이랑 햇반"><button class="btn primary sm" data-act="f-say">기록</button></div>
    <ul class="meals">${rec.meals.length ? rec.meals.map((m, i) => `<li>
        <span class="mk mk-${esc(m.kind)}">${esc(MEAL_KINDS[m.kind]?.name || '')}</span>
        <div><b>${esc(m.slot || '')}</b> <span class="sub">${esc((m.items || []).join(', ') || m.memo || '')}</span>${m.ai ? ' <span class="tiny mute">· FRIDAY 추정</span>' : ''}</div>
        <em>${num(m.p) || 0}g${m.kcal ? `<small>${fmtN(m.kcal)}kcal</small>` : ''}</em><button class="x" data-act="f-del" data-v="${i}" aria-label="지우기">✕</button></li>`).join('')
      : '<li class="empty">아직 기록이 없어요</li>'}</ul>
    <button class="btn ghost block mt-s" data-act="f-add">+ 단백질 블록으로 기록</button>
  </section>`;

  /* ③ FRIDAY 검토 */
  const key = `food:${today}`, c = state.aiCache[key];
  const stale = c && c.sig !== mealSig(rec);
  const busy = ctx.reviewBusy && ctx.reviewBusy[key];
  const wkKey = `foodweek:${weekStart(today)}`, wc = state.aiCache[wkKey];
  const review = `<section class="card fr-card">
    <div class="row between"><h2 class="sec">FRIDAY 식단 검토</h2>${c ? `<span class="tiny mute">${new Date(c.at).getHours()}:${String(new Date(c.at).getMinutes()).padStart(2, '0')}${stale ? ' · 기록이 바뀌었어요' : ''}</span>` : ''}</div>
    ${busy ? '<div class="tiny sub">FRIDAY가 오늘 식단을 보는 중…</div>'
      : c ? `<div class="fr-text">${fmtSpeech(c.text, esc)}</div>` : `<p class="tiny sub">${rec.meals.length ? '기록한 식단을 FRIDAY가 보고 다음 끼니까지 제안해요.' : '식사를 기록하면 FRIDAY가 검토해요. 저녁엔 자동으로 한 번 봐 드려요.'}</p>`}
    <div class="row gap mt-s">
      <button class="btn ghost sm grow" data-act="f-review" ${!rec.meals.length || busy ? 'disabled' : ''}>${c ? '다시 검토' : '오늘 식단 검토'}</button>
      <button class="btn ghost sm grow" data-act="f-week-review" ${ctx.reviewBusy && ctx.reviewBusy[wkKey] ? 'disabled' : ''}>이번 주 돌아보기</button>
    </div>
    ${wc ? `<details class="mt-s"><summary class="link tiny">이번 주 돌아보기 결과</summary><div class="fr-text mt-s">${fmtSpeech(wc.text, esc)}</div></details>` : ''}
  </section>`;

  /* ④ 이번 주 흐름 */
  const ws = weekStart(today);
  const days = weekDays(ws);
  let normal = 0, free = 0, clean = 0;
  const bars = days.map((d, i) => {
    const r = state.days[d];
    const pp = proteinOf(r), tt = proteinTarget(state, d);
    const mc = mealCounts(r); normal += mc.normal; free += mc.free; clean += mc.clean;
    const h = Math.min(100, Math.round((pp / tt) * 100));
    return `<div class="wb ${d === today ? 'today' : ''} ${pp >= tt * 0.9 ? 'hit' : ''}"><div class="wb-col"><i style="height:${d > today ? 0 : h}%"></i></div><span>${DOW_KO[i]}</span></div>`;
  }).join('');
  const week = `<section class="card">
    <h2 class="sec">이번 주 단백질</h2>
    <div class="wbars">${bars}</div>
    <div class="tiny sub mt-s">클린 ${clean} · 일반식 ${normal} · 자유식 ${free}끼${normal > 4 ? ' — 일반식이 조금 많아요.' : normal ? ' — 일반식은 평일 한 끼 정도면 계획 안이에요.' : ''}</div>
  </section>`;

  /* ⑤ 체중 */
  const tr = weightTrend(state, today);
  const ra = rateAdvice(tr, t && t.cut ? { diet: 'cut' } : phase);
  const todayW = state.weights.find((w) => w.date === today);
  const fg = fatGoal(state);
  const weight = `<section class="card">
    <h2 class="sec">아침 체중 <span class="tiny mute">(선택 · 화장실 다녀온 뒤)</span></h2>
    <div class="row gap"><input id="f-w" type="number" inputmode="decimal" step="0.1" min="30" max="200" placeholder="kg" value="${esc(todayW ? todayW.kg : '')}"><button class="btn ghost sm" data-act="f-weight">저장</button></div>
    ${tr && tr.avg7 ? `<div class="tiny sub mt-s">7일 평균 <b>${tr.avg7}kg</b>${tr.ratePct != null ? ` · 주당 ${tr.ratePct > 0 ? '+' : ''}${tr.ratePct}%` : ''}${ra ? ` — ${esc(ra.text)}` : ''}</div>` : '<div class="tiny mute mt-s">하루 체중은 물·염분으로 1~2kg 흔들려요. 7일 평균으로 봅니다. FRIDAY가 목표를 조정할 때 이 추세를 써요.</div>'}
    ${fg ? `<div class="tiny sub">제지방 유지 기준 체지방 12% 체중 약 ${fg.goalWeight}kg (현재보다 ${fg.toLose}kg). 3월 목표는 14~15%예요.</div>` : ''}
  </section>`;

  // 저녁에 처음 열면 오늘 식단을 한 번 자동 검토
  if (ai && !c && !busy && rec.meals.length >= 2 && ctx.hour >= 18 && ctx.autoFood !== today) {
    ctx.autoFood = today;
    setTimeout(() => reviewToday(ctx), 0);
  }
  return tgt + today_ + review + week + weight;
}

function reviewToday(ctx) {
  const { state, today } = ctx;
  const rec = state.days[today];
  if (!rec || !rec.meals.length) return;
  runReview(ctx, `food:${today}`, mealSig(rec), mealReviewPrompt(state, today, ctx.hour), () => { if (ctx.tab === 'food') ctx.render(); });
}

/* ── 목표 정하기 대화 ── */
export function periodCard(prop) {
  return `<div class="tiny sub">다시 이야기할 날: ${fmtFull(prop.checkin)}</div>
    ${prop.periods.map((p, i) => `<div class="pp" data-i="${i}">
      <div class="row between"><b>${esc(p.label)}</b><span class="tiny mute">${fmtMD(p.from)} – ${fmtMD(p.to)}</span></div>
      <div class="pp-in">
        <label>kcal<input type="number" inputmode="numeric" data-k="kcal" value="${p.kcal}"></label>
        <label>단백질<input type="number" inputmode="numeric" data-k="protein" value="${p.protein}"></label>
        <label>지방<input type="number" inputmode="numeric" data-k="fat" value="${p.fat}"></label>
        <label>탄수<output data-k="carbs">${p.carbs}</output></label>
      </div>
      ${p.why ? `<div class="tiny sub">${esc(p.why)}</div>` : ''}
      <div class="tiny mute">유지 약 ${fmtN(p.maint)}kcal 대비 ${p.kcal - p.maint > 0 ? '+' : ''}${fmtN(p.kcal - p.maint)} · 예상 주당 ${p.weeklyPct > 0 ? '+' : ''}${p.weeklyPct}%</div>
      ${p.notes.length ? `<ul class="pp-notes">${p.notes.map((n) => `<li class="${n.hard ? 'hard' : ''}">${esc(n.text)}</li>`).join('')}</ul>` : ''}
    </div>`).join('')}`;
}
export function readEdited(ctx, prop, el) {
  const periods = prop.periods.map((p, i) => {
    const box = el.querySelector(`.pp[data-i="${i}"]`);
    const g = (k) => num(box?.querySelector(`[data-k="${k}"]`)?.value, p[k]);
    const raw = { kcal: g('kcal'), protein: g('protein'), fat: g('fat') };
    const gd = guard(ctx.state, p.from, raw);
    return { ...p, ...gd };
  });
  return { ...prop, periods };
}
export function mountPeriodCard(ctx) {
  return (el) => {
    el.querySelectorAll('.pp').forEach((box) => {
      const upd = () => {
        const kc = num(box.querySelector('[data-k=kcal]').value, 0), pr = num(box.querySelector('[data-k=protein]').value, 0), ft = num(box.querySelector('[data-k=fat]').value, 0);
        box.querySelector('output[data-k=carbs]').textContent = Math.max(0, Math.round((kc - pr * 4 - ft * 9) / 4 / 5) * 5);
      };
      box.querySelectorAll('input').forEach((i) => { i.oninput = upd; });
    });
  };
}
export function applyFood(ctx, src) {
  return (prop, el) => {
    const edited = readEdited(ctx, prop, el);
    const hard = edited.periods.flatMap((p) => p.notes.filter((n) => n.hard));
    applyProposal(ctx.state, edited, ctx.today, src);
    ctx.save();
    toast(hard.length ? `적용했어요 — 안전 범위에 맞춰 ${hard.length}곳을 고쳤어요` : '목표를 적용했어요. 기간이 끝나면 다시 이야기해요.', 3600);
    return true;
  };
}
export function openFoodTalk(ctx) {
  openChat(ctx, {
    topic: 'food',
    title: '식단 목표 정하기',
    sub: '대화로 기간별 칼로리·단백질을 정해요. 제안 카드의 숫자는 고쳐서 적용할 수 있어요.',
    chips: ['바로 제안해 줘', '요즘 배고파', '근무가 많은 주야', '감량을 좀 더 빠르게', '천천히 가고 싶어'],
    prompt: (hist, user) => targetChatPrompt(ctx.state, ctx.today, hist, user),
    read: (json) => readProposal(ctx.state, ctx.today, json),
    card: (prop) => periodCard(prop),
    mountCard: mountPeriodCard(ctx),
    apply: applyFood(ctx, 'friday')
  });
}
/* AI 없이: 기본안을 카드로 보여 주고 고쳐서 적용 */
function openManual(ctx) {
  const prop = ruleProposal(ctx.state, ctx.today);
  if (!prop) { toast('프로필을 먼저 채워 주세요'); return; }
  openSheet(`<h3 class="sheet-title">기본안으로 목표 정하기</h3>
    <p class="tiny sub">규칙으로 계산한 단계별 기본안이에요. 숫자를 고쳐서 적용하세요. 로그인하면 FRIDAY와 대화로 맞출 수 있어요.</p>
    <div class="prop">${periodCard(prop)}<button class="btn primary block mt-s" id="mn-apply">적용</button></div>`, {
    tall: true,
    onMount: (el) => {
      mountPeriodCard(ctx)(el);
      el.querySelector('#mn-apply').onclick = () => { applyFood(ctx, 'manual')(prop, el); closeSheet(true); ctx.render(); };
    }
  });
}

/* ── 말로 기록 → FRIDAY 추정 → 확인 후 저장 ── */
async function sayMeal(ctx, text) {
  const t = String(text || '').trim();
  if (!t) { toast('먹은 걸 적어 주세요 (예: 점심 순대국밥)'); return; }
  const blocker = aiBlocker(ctx.state);
  if (blocker) { toast(`${blocker} 지금은 단백질 블록으로 기록할 수 있어요.`, 3600); return; }
  const btn = document.querySelector('[data-act="f-say"]');
  if (btn) { btn.disabled = true; btn.textContent = '추정 중…'; }
  try {
    const out = await ask(mealParsePrompt(ctx.state, t, slotNow()));
    const meal = readMeal(extractJson(out), slotNow());
    if (!meal) { logFeedback('format', 'meal', out); throw new Error('음식을 알아보지 못했어요. 조금 더 구체적으로 적어 주세요.'); }
    confirmMeal(ctx, meal, t);
  } catch (e) {
    toast(e.message || String(e), 3600);
  }
  if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = '기록'; }
}
function confirmMeal(ctx, meal, said) {
  const { state, today } = ctx;
  openSheet(`<div class="fr-tag">FRIDAY 추정</div><h3 class="sheet-title">이렇게 기록할까요?</h3>
    <div class="tiny sub">"${esc(said)}"${meal.note ? ` — ${esc(meal.note)}` : ''}</div>
    ${seg('slot', SLOTS.map((s) => [s, s]), meal.slot)}
    <label class="lbl">종류</label>
    ${seg('kind', Object.entries(MEAL_KINDS).map(([k, v]) => [k, v.name]), meal.kind)}
    <ul class="ai-items">${meal.items.map((x, i) => `<li data-i="${i}"><input data-k="name" value="${esc(x.name)}" maxlength="30" aria-label="음식"><label>단백질<input type="number" inputmode="numeric" data-k="p" value="${x.p}"></label><label>kcal<input type="number" inputmode="numeric" data-k="kcal" value="${x.kcal}"></label></li>`).join('')}</ul>
    <div class="tiny mute">한국 일반 1인분 기준 추정이에요. 양이 다르면 숫자를 고쳐 주세요.</div>
    <div class="row gap mt"><button class="btn ghost grow" data-act="sheet-close">취소</button><button class="btn primary grow" id="ai-save">저장</button></div>`, {
    onMount: (el) => {
      bindSeg(el);
      el.querySelector('#ai-save').onclick = () => {
        const items = [...el.querySelectorAll('.ai-items li')].map((li) => ({
          name: li.querySelector('[data-k=name]').value.trim(),
          p: Math.max(0, Math.min(150, Math.round(num(li.querySelector('[data-k=p]').value, 0)))),
          kcal: Math.max(0, Math.min(2500, Math.round(num(li.querySelector('[data-k=kcal]').value, 0))))
        })).filter((x) => x.name);
        if (!items.length) { toast('음식이 하나는 있어야 해요'); return; }
        const p = items.reduce((a, x) => a + x.p, 0), kcal = items.reduce((a, x) => a + x.kcal, 0);
        dayOf(state, today).meals.push({ id: uid(), slot: segVal(el, 'slot'), kind: segVal(el, 'kind'), p, kcal, items: items.map((x) => x.name), memo: '', ai: true, at: new Date().toISOString() });
        ctx.save(); closeSheet(true);
        const after = proteinOf(state.days[today]), pt = proteinTarget(state, today);
        toast(after >= pt * 0.9 ? `오늘 단백질 목표 달성 (${after}g). 좋습니다, 보스.` : `기록했어요 · ${after}/${pt}g — ${pt - after}g 남았어요.`, 3200);
        ctx.render();
      };
    }
  });
}

/* ── 단백질 블록으로 기록 ── */
function openAdd(ctx) {
  const { state, today } = ctx;
  const foods = foodsOf(state);
  const sun = dow(today) === 6;
  const picked = {};
  openSheet(`<h3 class="sheet-title">식사 기록</h3>
    ${seg('slot', SLOTS.map((s) => [s, s]), slotNow())}
    <label class="lbl">종류</label>
    ${seg('kind', Object.entries(MEAL_KINDS).map(([k, v]) => [k, v.name]), sun ? 'free' : 'clean')}
    <label class="lbl">먹은 것 <span class="tiny mute">탭할 때마다 하나씩</span></label>
    <div class="foods">${foods.map((f) => `<button class="food" data-food="${esc(f.id)}"><b>${esc(f.name)}</b><span>${f.p}g${f.k ? ` · ${f.k}kcal` : ''}</span><i data-count></i></button>`).join('')}</div>
    <div class="row between mt-s"><span class="sub">합계</span><b id="f-sum">0g</b></div>
    <label class="lbl" for="f-memo">메모 (선택)</label><input id="f-memo" maxlength="60" placeholder="예: 제육볶음, 공기밥 반">
    <div class="row gap mt"><button class="btn ghost" id="f-reset">초기화</button><button class="btn primary grow" id="f-save">저장</button></div>`, {
    onMount: (el) => {
      bindSeg(el);
      const sum = () => {
        let g = 0, kc = 0;
        Object.entries(picked).forEach(([id, n]) => { const f = foods.find((x) => x.id === id); if (f) { g += (f.p || 0) * n; kc += (f.k || 0) * n; } });
        el.querySelector('#f-sum').textContent = `${g}g${kc ? ` · ${kc}kcal` : ''}`;
        el.querySelectorAll('[data-food]').forEach((b) => { const n = picked[b.dataset.food] || 0; b.classList.toggle('on', n > 0); b.querySelector('[data-count]').textContent = n ? `×${n}` : ''; });
        return { g, kc };
      };
      el.querySelectorAll('[data-food]').forEach((b) => { b.onclick = () => { picked[b.dataset.food] = (picked[b.dataset.food] || 0) + 1; sum(); }; });
      el.querySelector('#f-reset').onclick = () => { Object.keys(picked).forEach((k) => delete picked[k]); sum(); };
      el.querySelector('#f-save').onclick = () => {
        const { g, kc } = sum();
        const memo = val(el, '#f-memo');
        if (!g && !memo) { toast('먹은 걸 고르거나 메모를 적어 주세요'); return; }
        const items = Object.entries(picked).map(([id, n]) => { const f = foods.find((x) => x.id === id); return f ? `${f.name}${n > 1 ? ` ×${n}` : ''}` : ''; }).filter(Boolean);
        const kind = segVal(el, 'kind');
        dayOf(state, today).meals.push({ id: uid(), slot: segVal(el, 'slot'), kind, p: g, kcal: kc || undefined, items, memo, at: new Date().toISOString() });
        ctx.save(); closeSheet(true);
        const after = proteinOf(state.days[today]), pt = proteinTarget(state, today);
        toast(kind === 'normal' ? `기록했어요. 일반식은 실패가 아니라 조정 — 다음 끼니 단백질만 챙겨요. (${after}/${pt}g)`
          : after >= pt * 0.9 ? `오늘 단백질 목표 달성 (${after}g). 좋습니다.` : `${after}/${pt}g — ${pt - after}g 남았어요.`, 3600);
        ctx.render();
      };
    }
  });
}

export const actions = {
  'f-add': (ctx) => openAdd(ctx),
  'f-say': (ctx) => sayMeal(ctx, document.getElementById('f-say')?.value),
  'f-talk': (ctx) => openFoodTalk(ctx),
  'f-manual': (ctx) => openManual(ctx),
  'f-review': (ctx) => reviewToday(ctx),
  'f-week-review': (ctx) => {
    const ws = weekStart(ctx.today);
    runReview(ctx, `foodweek:${ws}`, '', weekReviewPrompt(ctx.state, ws, ctx.today), () => { if (ctx.tab === 'food') ctx.render(); });
  },
  'f-del': (ctx, el) => { const r = ctx.state.days[ctx.today]; if (r) { r.meals.splice(+el.dataset.v, 1); ctx.save(); ctx.render(); } },
  'f-weight': (ctx) => {
    const kg = num(document.getElementById('f-w').value);
    if (kg == null || kg < 30 || kg > 200) { toast('체중을 확인해 주세요'); return; }
    const s = ctx.state;
    const ex = s.weights.find((w) => w.date === ctx.today);
    if (ex) ex.kg = kg; else s.weights.push({ id: uid(), date: ctx.today, kg });
    ctx.save(); ctx.render(); toast('저장했어요');
  }
};
