/* 식단 — 칼로리를 세지 않고 '단백질 블록 + 식사 종류'로 기록한다.
 * 매일 칼로리를 세는 건 오래 못 간다. 단백질만 맞추고, 일반식·자유식 횟수로 흐름을 본다. */
import { esc, uid, num, addDays, weekStart, weekDays, fmtFull, DOW_KO, dow, day as dayOf, hourNow } from '../core.js';
import { phaseOf } from '../arc.js';
import { targets, foodsOf, MEAL_KINDS, proteinOf, mealCounts, weightTrend, rateAdvice, fatGoal } from '../health.js';
import { proteinTarget } from '../plan.js';
import { openSheet, closeSheet, toast, seg, bindSeg, segVal, fmtN, val } from '../ui.js';

const SLOTS = ['아침', '점심', '저녁', '간식'];
const slotNow = () => { const h = hourNow(); return h < 10 ? '아침' : h < 15 ? '점심' : h < 21 ? '저녁' : '간식'; };

export function render(ctx) {
  const { state, today } = ctx;
  const phase = phaseOf(today);
  const t = targets(state, phase);
  const rec = state.days[today] || { meals: [] };
  const p = proteinOf(rec), pt = proteinTarget(state, today);
  const sun = dow(today) === 6;
  const pct = Math.min(100, Math.round((p / pt) * 100));

  const tgt = t ? `<section class="card">
    <div class="row between"><h2 class="sec">${t.cut ? '감량기' : '유지기'} 목표</h2><span class="badge">${esc(phase ? phase.name : '시작 전')}</span></div>
    <div class="macros">
      <div><b>${fmtN(t.kcal)}</b><span>kcal</span></div>
      <div><b>${t.protein}</b><span>단백질 g</span></div>
      <div><b>${t.carbs}</b><span>탄수 g</span></div>
      <div><b>${t.fat}</b><span>지방 g</span></div>
    </div>
    <div class="tiny sub mt-s">${t.cut ? `유지 칼로리 약 ${fmtN(t.maint)}kcal에서 500kcal 적게.` : '유지 칼로리 근처의 클린 식단 — 트레이너 방침과 같아요.'} 칼로리는 참고용이고, 매일 세지 않아도 돼요. 단백질만 챙기세요.</div>
  </section>` : `<section class="card"><p class="sub">「나」에서 키·출생 연도·체중을 넣으면 목표를 계산해요.</p></section>`;

  const today_ = `<section class="card">
    <div class="row between"><h2 class="sec">오늘 단백질</h2><span class="tiny sub">${p} / ${pt}g</span></div>
    <div class="ring-bar"><i style="width:${pct}%"></i></div>
    ${sun ? '<div class="note">일요일은 자유식 — 계획에 이미 들어가 있어요. 단백질만 챙기면 됩니다.</div>' : ''}
    <ul class="meals">${rec.meals.length ? rec.meals.map((m, i) => `<li>
        <span class="mk mk-${esc(m.kind)}">${esc(MEAL_KINDS[m.kind]?.name || '')}</span>
        <div><b>${esc(m.slot || '')}</b> <span class="sub">${esc((m.items || []).join(', ') || m.memo || '')}</span></div>
        <em>${num(m.p) || 0}g</em><button class="x" data-act="f-del" data-v="${i}" aria-label="지우기">✕</button></li>`).join('')
      : '<li class="empty">아직 기록이 없어요</li>'}</ul>
    <button class="btn primary block mt-s" data-act="f-add">+ 식사 기록</button>
  </section>`;

  /* 이번 주 흐름 */
  const ws = weekStart(today);
  const days = weekDays(ws);
  let normal = 0, free = 0, clean = 0;
  const bars = days.map((d, i) => {
    const r = state.days[d];
    const pp = proteinOf(r), tt = proteinTarget(state, d);
    const c = mealCounts(r); normal += c.normal; free += c.free; clean += c.clean;
    const h = Math.min(100, Math.round((pp / tt) * 100));
    return `<div class="wb ${d === today ? 'today' : ''} ${pp >= tt * 0.9 ? 'hit' : ''}"><div class="wb-col"><i style="height:${d > today ? 0 : h}%"></i></div><span>${DOW_KO[i]}</span></div>`;
  }).join('');
  const week = `<section class="card">
    <h2 class="sec">이번 주</h2>
    <div class="wbars">${bars}</div>
    <div class="tiny sub mt-s">클린 ${clean} · 일반식 ${normal} · 자유식 ${free}끼${normal > 4 ? ' — 일반식이 조금 많아요. 다음 주는 점심 한 끼만 도시락으로 바꿔 볼까요?' : normal ? ' — 일반식은 평일 한 끼 정도면 계획 안이에요.' : ''}</div>
  </section>`;

  /* 체중 */
  const tr = weightTrend(state, today);
  const ra = rateAdvice(tr, phase);
  const todayW = state.weights.find((w) => w.date === today);
  const fg = fatGoal(state);
  const weight = `<section class="card">
    <h2 class="sec">아침 체중 <span class="tiny mute">(선택 · 화장실 다녀온 뒤)</span></h2>
    <div class="row gap"><input id="f-w" type="number" inputmode="decimal" step="0.1" min="30" max="200" placeholder="kg" value="${esc(todayW ? todayW.kg : '')}"><button class="btn ghost sm" data-act="f-weight">저장</button></div>
    ${tr && tr.avg7 ? `<div class="tiny sub mt-s">7일 평균 <b>${tr.avg7}kg</b>${tr.ratePct != null ? ` · 주당 ${tr.ratePct > 0 ? '+' : ''}${tr.ratePct}%` : ''}${ra ? ` — ${esc(ra.text)}` : ''}</div>` : '<div class="tiny mute mt-s">하루 체중은 물·염분으로 1~2kg 흔들려요. 7일 평균으로 봅니다.</div>'}
    ${fg ? `<div class="tiny sub">제지방 유지 기준 체지방 12% 체중 약 ${fg.goalWeight}kg (현재보다 ${fg.toLose}kg). 3월 목표는 14~15%예요.</div>` : ''}
  </section>`;

  return tgt + today_ + week + weight;
}

function openAdd(ctx) {
  const { state, today } = ctx;
  const foods = foodsOf(state);
  const sun = dow(today) === 6;
  const picked = {};
  openSheet(`<h3 class="sheet-title">식사 기록</h3>
    ${seg('slot', SLOTS.map((s) => [s, s]), slotNow())}
    <label class="lbl">종류</label>
    ${seg('kind', Object.entries(MEAL_KINDS).map(([k, v]) => [k, v.name]), sun ? 'free' : 'clean')}
    <label class="lbl">들어간 단백질 <span class="tiny mute">탭할 때마다 하나씩</span></label>
    <div class="foods">${foods.map((f) => `<button class="food" data-food="${esc(f.id)}"><b>${esc(f.name)}</b><span>${f.p}g</span><i data-count></i></button>`).join('')}</div>
    <div class="row between mt-s"><span class="sub">합계</span><b id="f-sum">0g</b></div>
    <label class="lbl" for="f-memo">메모 (선택)</label><input id="f-memo" maxlength="60" placeholder="예: 제육볶음, 공기밥 반">
    <div class="row gap mt"><button class="btn ghost" id="f-reset">초기화</button><button class="btn primary grow" id="f-save">저장</button></div>`, {
    onMount: (el) => {
      bindSeg(el);
      const sum = () => {
        const g = Object.entries(picked).reduce((a, [id, n]) => a + (foods.find((f) => f.id === id)?.p || 0) * n, 0);
        el.querySelector('#f-sum').textContent = `${g}g`;
        el.querySelectorAll('[data-food]').forEach((b) => { const n = picked[b.dataset.food] || 0; b.classList.toggle('on', n > 0); b.querySelector('[data-count]').textContent = n ? `×${n}` : ''; });
        return g;
      };
      el.querySelectorAll('[data-food]').forEach((b) => { b.onclick = () => { picked[b.dataset.food] = (picked[b.dataset.food] || 0) + 1; sum(); }; });
      el.querySelector('#f-reset').onclick = () => { Object.keys(picked).forEach((k) => delete picked[k]); sum(); };
      el.querySelector('#f-save').onclick = () => {
        const g = sum();
        const memo = val(el, '#f-memo');
        if (!g && !memo) { toast('단백질 블록을 고르거나 메모를 적어 주세요'); return; }
        const items = Object.entries(picked).map(([id, n]) => { const f = foods.find((x) => x.id === id); return f ? `${f.name}${n > 1 ? ` ×${n}` : ''}` : ''; }).filter(Boolean);
        const kind = segVal(el, 'kind');
        dayOf(state, today).meals.push({ id: uid(), slot: segVal(el, 'slot'), kind, p: g, items, memo, at: new Date().toISOString() });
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
