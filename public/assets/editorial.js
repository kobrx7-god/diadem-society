// Photo galleries, certificate viewer and the honours filters.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  let box, list = [], at = 0, back = null;
  const ensure = () => { if (box) return box; box = document.createElement('div'); box.className = 'lbx'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Image viewer');
    box.innerHTML = '<button class="x" type="button" aria-label="Close">×</button><button class="pv" type="button" aria-label="Previous">‹</button><button class="nx" type="button" aria-label="Next">›</button><figure><img alt=""></figure><p></p>';
    box.addEventListener('click', e => { if (e.target === box || e.target.classList.contains('x')) close(); else if (e.target.classList.contains('pv')) go(-1); else if (e.target.classList.contains('nx')) go(1); });
    document.body.appendChild(box); return box; };
  const show = () => { const b = ensure(), it = list[at]; const im = $('img', b); im.src = it.src; im.alt = it.cap || ''; const p = $('p', b); p.textContent = ''; if (it.credit) { const k = document.createElement('b'); k.textContent = 'Photo: ' + it.credit; p.appendChild(k); } if (it.cap) p.appendChild(document.createTextNode(it.cap));
    $('.pv', b).hidden = $('.nx', b).hidden = list.length < 2; };
  const open = (items, i, from) => { list = items; at = i; back = from; show(); box.hidden = false; document.body.style.overflow = 'hidden'; $('.x', box).focus(); };
  const close = () => { if (!box || box.hidden) return; box.hidden = true; document.body.style.overflow = ''; if (back) back.focus(); };
  const go = d => { at = (at + d + list.length) % list.length; show(); };
  document.addEventListener('keydown', e => { if (!box || box.hidden) return; if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); });
  $$('[data-gallery]').forEach(g => { const btns = $$('button[data-i]', g), items = btns.map(b => ({ src: b.dataset.src, cap: b.dataset.cap, credit: b.dataset.credit })); btns.forEach((b, i) => b.addEventListener('click', () => open(items, i, b))); });
  $$('.aw-certbtn').forEach(b => b.addEventListener('click', () => open([{ src: b.dataset.src, cap: b.dataset.cap }], 0, b)));
  // honours filters
  const q = $('#aw-q'); if (!q) return;
  const sel = { cat: $('#aw-cat'), event: $('#aw-event'), year: $('#aw-year') }, rows = $$('.aw'), blocks = $$('[data-yearblock]'), count = $('#aw-count'), none = $('#aw-none');
  const apply = () => { const t = q.value.trim().toLowerCase(); let n = 0;
    rows.forEach(r => { const ok = (!sel.cat.value || r.dataset.cat === sel.cat.value) && (!sel.event.value || r.dataset.event === sel.event.value) && (!sel.year.value || r.dataset.year === sel.year.value) && (!t || r.dataset.q.includes(t)); r.hidden = !ok; if (ok) n++; });
    blocks.forEach(b => { b.hidden = !$$('.aw', b).some(r => !r.hidden); }); count.textContent = n + ' honour' + (n === 1 ? '' : 's'); none.hidden = n > 0; };
  [q, sel.cat, sel.event, sel.year].forEach(x => x.addEventListener('input', apply));
})();
