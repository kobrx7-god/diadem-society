window.OD = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+?)\*/g, '$1<i>$2</i>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]*)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const md = src => { const out = []; let list = null; const flush = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const raw of String(src || '').split('\n')) { const l = raw.trimEnd(); let m;
      if (!l.trim()) { flush(); continue; }
      if ((m = /^(#{1,3})\s+(.*)/.exec(l))) { flush(); const n = m[1].length + 2; out.push(`<h${n}>${inline(m[2])}</h${n}>`); }
      else if (/^---+$/.test(l)) { flush(); out.push('<hr>'); }
      else if ((m = /^\s*[-*]\s+(.*)/.exec(l))) { if (list !== 'ul') { flush(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
      else if ((m = /^\s*\d+\.\s+(.*)/.exec(l))) { if (list !== 'ol') { flush(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
      else { flush(); out.push(`<p>${inline(l)}</p>`); } }
    flush(); return out.join(''); };
  const api = async (url, opt = {}) => { const r = await fetch(url, { credentials: 'same-origin', ...opt, headers: { 'content-type': 'application/json', ...(opt.headers || {}) }, body: opt.body && typeof opt.body !== 'string' ? JSON.stringify(opt.body) : opt.body });
    let j = null; try { j = await r.json(); } catch {} if (!r.ok) throw new Error((j && j.error) || 'Request failed'); return j; };
  return { esc, md, api, $: (s, r = document) => r.querySelector(s), $$: (s, r = document) => [...r.querySelectorAll(s)] };
})();
