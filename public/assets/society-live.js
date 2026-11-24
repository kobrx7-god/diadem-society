/* Live database content for the Society page. All edits made in Admin appear without a redeploy. */
(async () => {
  const { esc, md, api } = window.OD || {};
  if (!api) return;
  let committees = [], motions = [], docs = [];
  try { [committees, motions, docs] = await Promise.all(['committees', 'motions', 'docs'].map(e => api('/api/content?e=' + e))); }
  catch { return; }
  if (window.DIADEM_SET_COMMITTEES) window.DIADEM_SET_COMMITTEES(committees);
  if (window.DIADEM_SET_MOTIONS) window.DIADEM_SET_MOTIONS(motions);

  const st = document.createElement('style');
  st.textContent = '.odm{position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.72);display:grid;place-items:center;padding:16px}.odm>div{background:#1a0b0f;color:#f3e9d6;border:1px solid rgba(212,169,74,.45);border-radius:18px;max-width:720px;width:100%;max-height:86vh;overflow:auto;padding:26px}.odm h2{font-family:"Anthropic Serif Display DU","Anthropic Serif Text DU",serif;font-weight:400;font-size:30px;margin:0 0 6px}.odm h3,.odm h4{font-family:"Anthropic Serif Display DU","Anthropic Serif Text DU",serif;font-weight:400}.odm p,.odm li{line-height:1.6}.odm .k{color:#d4a94a;letter-spacing:.12em;text-transform:uppercase;font-size:12px}.odm button{background:#d4a94a;color:#0e0608;border:0;border-radius:10px;padding:9px 16px;font-weight:600;cursor:var(--cur-pointer,pointer);margin-top:14px}.odm a{color:#d4a94a}';
  document.head.appendChild(st);
  const modal = html => { const o = document.createElement('div'); o.className = 'odm'; o.innerHTML = '<div role="dialog" aria-modal="true">' + html + '<button type="button">Close</button></div>';
    o.onclick = e => { if (e.target === o || e.target.tagName === 'BUTTON') o.remove(); };
    document.addEventListener('keydown', function f(e) { if (e.key === 'Escape') { o.remove(); document.removeEventListener('keydown', f); } }); document.body.appendChild(o); };

  // Keep the five original document entries, then append any SG-authored public documents.
  const list = document.querySelector('#docs .doc-list');
  if (list) docs.forEach(d => { const n = list.querySelectorAll('.doc-row').length + 1, a = document.createElement('a'); a.className = 'doc-row'; a.href = '#';
    a.innerHTML = `<span class="doc-n">${String(n).padStart(2, '0')}</span><span class="doc-h"><span class="doc-ix">${esc(d.kicker || 'DIADEM')}</span><b>${esc(d.title)}</b><span class="doc-d">${esc(d.version)}</span></span><span class="doc-go"><span>Read</span><span class="arrow" aria-hidden="true">→</span></span>`;
    a.onclick = e => { e.preventDefault(); modal(`<div class="k">${esc(d.kicker)}</div><h2>${esc(d.title)}</h2><p style="color:#b49c9a">${esc(d.version)}</p>${md(d.body)}`); }; list.appendChild(a); });
})();
