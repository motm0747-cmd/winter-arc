/* Winter Arc — 화면 공통 도구 (시트·토스트·작은 컴포넌트) */
import { esc } from './core.js';

export { esc };

export function toast(msg, ms = 2600) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('on'), ms);
}

let sheetClose = null;
export function openSheet(html, { onMount, onClose, tall } = {}) {
  closeSheet(true);
  const root = document.getElementById('sheet-root');
  root.innerHTML = `<div class="sheet-back" data-act="sheet-close"></div>
    <div class="sheet${tall ? ' tall' : ''}" role="dialog" aria-modal="true">
      <div class="sheet-grip" data-act="sheet-close" aria-label="닫기"></div>
      <div class="sheet-body">${html}</div>
    </div>`;
  root.classList.add('on');
  document.body.classList.add('sheet-open');
  sheetClose = onClose || null;
  if (onMount) onMount(root.querySelector('.sheet-body'));
  const f = root.querySelector('[autofocus]');
  if (f && window.matchMedia('(hover:hover)').matches) f.focus();
}
export function closeSheet(silent) {
  const root = document.getElementById('sheet-root');
  if (!root || !root.classList.contains('on')) return;
  root.classList.remove('on');
  root.innerHTML = '';
  document.body.classList.remove('sheet-open');
  const cb = sheetClose; sheetClose = null;
  if (cb && !silent) cb();
}
export const sheetOpen = () => !!document.querySelector('#sheet-root.on');

export function confirmSheet(title, body, okLabel, onOk, { danger } = {}) {
  openSheet(`<h3 class="sheet-title">${esc(title)}</h3><p class="sub">${body}</p>
    <div class="row gap mt"><button class="btn ghost grow" data-act="sheet-close">취소</button>
    <button class="btn ${danger ? 'danger' : 'primary'} grow" id="cf-ok">${esc(okLabel)}</button></div>`,
  { onMount: (el) => { el.querySelector('#cf-ok').onclick = () => { closeSheet(true); onOk(); }; } });
}

/* 진행 막대 — 기본 목표 지점에 눈금을 둔다 */
export function progressBar(done, base, stretch) {
  const max = Math.max(stretch, base, 1);
  const pct = Math.min(100, (done / max) * 100);
  const bpct = (base / max) * 100;
  const cls = done >= stretch ? 'stretch' : done >= base ? 'base' : '';
  return `<div class="pbar ${cls}"><i style="width:${pct.toFixed(1)}%"></i><b style="left:${bpct.toFixed(1)}%" title="기본 목표"></b></div>`;
}

export function stepper(id, value, min, max) {
  return `<div class="stepper" data-stepper="${id}" data-min="${min}" data-max="${max}">
    <button type="button" data-step="-1" aria-label="줄이기">−</button><output id="${id}">${value}</output><button type="button" data-step="1" aria-label="늘리기">+</button></div>`;
}
export function bindSteppers(root, onChange) {
  root.querySelectorAll('[data-stepper]').forEach((st) => {
    const out = st.querySelector('output');
    st.querySelectorAll('[data-step]').forEach((b) => {
      b.onclick = () => {
        const v = Math.min(+st.dataset.max, Math.max(+st.dataset.min, +out.value + +b.dataset.step));
        out.value = v; out.textContent = v;
        if (onChange) onChange(st.dataset.stepper, v);
      };
    });
  });
}
export const stepVal = (root, id) => +root.querySelector(`#${id}`).textContent;

export function seg(name, options, current) {
  return `<div class="seg" data-seg="${name}">${options.map(([v, label]) =>
    `<button type="button" data-v="${esc(v)}" class="${String(v) === String(current) ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>`;
}
export function bindSeg(root, onPick) {
  root.querySelectorAll('[data-seg]').forEach((sg) => {
    sg.querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        sg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        sg.dataset.value = b.dataset.v;
        if (onPick) onPick(sg.dataset.seg, b.dataset.v);
      };
    });
    const on = sg.querySelector('button.on'); if (on) sg.dataset.value = on.dataset.v;
  });
}
export const segVal = (root, name) => (root.querySelector(`[data-seg="${name}"]`) || {}).dataset?.value;

export const val = (root, sel) => { const el = root.querySelector(sel); return el ? el.value.trim() : ''; };

export const fmtN = (n, d = 0) => (n == null || !Number.isFinite(+n) ? '–' : (+n).toLocaleString('ko-KR', { maximumFractionDigits: d }));
