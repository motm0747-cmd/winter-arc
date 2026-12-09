/* 저녁 체크인 — 30초. 메모는 이 기기와 내 계정에만 저장되고 AI 에는 보내지 않는다 */
import { esc, day as dayOf } from '../core.js';
import { workoutOn, workoutDone, proteinOf } from '../health.js';
import { proteinTarget } from '../plan.js';
import { openSheet, closeSheet, toast, seg, bindSeg, segVal, val } from '../ui.js';

const SCALE = [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']];

export function reply(c) {
  if (c.mood <= 2 && c.energy <= 2) return '많이 지친 하루였네요. 오늘은 일찍 쉬어요. 내일 할 일은 작게 잡아 둘게요.';
  if (c.mood <= 2) return '마음이 무거운 날이었군요. 기록해 둔 것만으로도 충분합니다. 잘 자요, 보스.';
  if (c.stress >= 4) return '스트레스가 높았네요. 자기 전 10분은 화면 없이 보내 보세요.';
  if (c.mood >= 4 && c.energy >= 4) return '좋은 하루였네요. 이 리듬, 기억해 두죠.';
  return '오늘도 기록 완료. 내일 아침 브리핑에서 봬요.';
}

export function openCheckin(ctx, date = ctx.today) {
  const { state } = ctx;
  const rec = state.days[date] || {};
  const c = rec.checkin || { mood: 3, energy: 3, stress: 3, note: '' };
  const wo = workoutOn(state, date);
  const p = proteinOf(rec), pt = proteinTarget(state, date);
  openSheet(`<h3 class="sheet-title">오늘 하루 체크인</h3>
    <div class="auto-sum">
      <span class="${workoutDone(wo) ? 'ok' : ''}">${workoutDone(wo) ? '✓ 운동' : '· 운동 없음'}</span>
      <span class="${p >= pt * 0.9 ? 'ok' : ''}">단백질 ${p}/${pt}g</span>
    </div>
    <label class="lbl">기분 <span class="tiny mute">1 가라앉음 · 5 좋음</span></label>${seg('mood', SCALE, c.mood)}
    <label class="lbl">에너지 <span class="tiny mute">1 방전 · 5 충전</span></label>${seg('energy', SCALE, c.energy)}
    <label class="lbl">스트레스 <span class="tiny mute">1 평온 · 5 높음</span></label>${seg('stress', SCALE, c.stress)}
    <label class="lbl" for="ci-note">한 줄 (선택)</label>
    <textarea id="ci-note" rows="2" maxlength="300" placeholder="오늘 잘한 것 하나, 또는 지금 기분">${esc(c.note || '')}</textarea>
    <div class="tiny mute">한 줄 메모는 AI 에 보내지 않아요.</div>
    <button class="btn primary block mt" id="ci-save">저장</button>`, {
    onMount: (el) => {
      bindSeg(el);
      el.querySelector('#ci-save').onclick = () => {
        const nc = { mood: +segVal(el, 'mood'), energy: +segVal(el, 'energy'), stress: +segVal(el, 'stress'), note: val(el, '#ci-note'), at: new Date().toISOString() };
        dayOf(state, date).checkin = nc;
        ctx.save(); closeSheet(true);
        toast(reply(nc), 3800);
        ctx.render();
      };
    }
  });
}
