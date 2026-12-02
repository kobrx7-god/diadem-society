// Small, safe markdown for articles and library books. Everything is HTML-escaped first; only the constructs below produce tags.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => { u = String(u).trim(); return /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(u) ? u : ''; };
const inline = s => {
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, a, u) => { u = safeUrl(u.replace(/&amp;/g, '&')); return u ? `<img src="${esc(u)}" alt="${a}" loading="lazy">` : m; });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => { u = safeUrl(u.replace(/&amp;/g, '&')); return u ? `<a href="${esc(u)}"${/^https?:/i.test(u) ? ' target="_blank" rel="noopener"' : ''}>${t}</a>` : m; });
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  return s;
};
const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const render = (src) => {
  const L = String(src || '').replace(/\r/g, '').split('\n'), out = []; let i = 0;
  const isBlank = l => !l.trim(), startsBlock = l => /^(#{1,4}\s|>\s?|[-*]\s|\d+[.)]\s|---+\s*$|\|)/.test(l);
  while (i < L.length) {
    const l = L[i];
    if (isBlank(l)) { i++; continue; }
    let m;
    if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) { const n = Math.min(4, m[1].length + 1); out.push(`<h${n} id="${slug(m[2])}">${inline(m[2])}</h${n}>`); i++; continue; }
    if (/^---+\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(l)) { const b = []; while (i < L.length && /^>\s?/.test(L[i])) b.push(L[i++].replace(/^>\s?/, '')); out.push(`<blockquote>${b.map(x => inline(x)).join('<br>')}</blockquote>`); continue; }
    if (/^[-*]\s+/.test(l)) { const b = []; while (i < L.length && /^[-*]\s+/.test(L[i])) b.push(`<li>${inline(L[i++].replace(/^[-*]\s+/, ''))}</li>`); out.push(`<ul>${b.join('')}</ul>`); continue; }
    if (/^\d+[.)]\s+/.test(l)) { const b = []; while (i < L.length && /^\d+[.)]\s+/.test(L[i])) b.push(`<li>${inline(L[i++].replace(/^\d+[.)]\s+/, ''))}</li>`); out.push(`<ol>${b.join('')}</ol>`); continue; }
    if (/^\|/.test(l) && /^\|?\s*:?-{2,}/.test(L[i + 1] || '')) {
      const cells = r => r.replace(/^\||\|$/g, '').split('|').map(x => x.trim()), head = cells(l); i += 2; const rows = [];
      while (i < L.length && /^\|/.test(L[i])) rows.push(cells(L[i++]));
      out.push(`<div class="tbl"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); continue;
    }
    const p = []; while (i < L.length && !isBlank(L[i]) && !(p.length && startsBlock(L[i]))) p.push(L[i++]); out.push(`<p>${p.map(inline).join('<br>')}</p>`);
  }
  return out.join('\n');
};
const text = src => String(src || '').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#>*`|_-]+/g, ' ').replace(/\s+/g, ' ').trim();
module.exports = { render, text, esc, slug, inline };
