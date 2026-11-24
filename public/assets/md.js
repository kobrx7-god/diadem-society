/* DIADEM Markdown renderer (shared by the notices page). Escapes all input before parsing. _text_ = underline, *text* = italic, {(label)[url]} = bold underlined link. */
window.DIADEM_MD = (() => {
  const E = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const UNE = s => String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  const SAFE = /^(https?:\/\/|mailto:|tel:|#|\/|\.\/|\.\.\/)/i;
  const url = u => { u = UNE(String(u || "").trim()).replace(/^<|>$/g, ""); if (!u) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(u) && !SAFE.test(u)) return null;
    if (!/^[a-z][a-z0-9+.-]*:|^[#/]|^\.{1,2}\//i.test(u)) u = "https://" + u;
    return E(u); };
  const ext = u => /^https?:/i.test(UNE(u)) ? ' target="_blank" rel="noopener noreferrer"' : "";
  const slug = s => UNE(s).toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "section";

  function render(src, opt){
    opt = opt || {};
    const S = { refs: {}, notes: {}, order: [], code: [], raw: [], heads: [] };
    let text = String(src == null ? "" : src).replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
    text = E(text);
    // fenced code out first, so nothing inside it is parsed
    text = text.replace(/^([ \t]{0,3})(`{3,}|~{3,})[ \t]*([^\n`]*)\n([\s\S]*?)(?:\n\1?\2[ \t]*|$)(?=\n|$)/gm, (m, ind, f, lang, body) => {
      S.code.push(`<pre class="md-pre"${lang.trim() ? ` data-lang="${E(UNE(lang.trim().split(/\s+/)[0]))}"` : ""}><code>${body.replace(/\n$/, "")}</code></pre>`);
      return "\u0000C" + (S.code.length - 1) + "\u0000";
    });
    // link references and footnote definitions
    text = text.replace(/^ {0,3}\[\^([^\]\s]+)\]:[ \t]*((?:.+)(?:\n(?: {2,}|\t).+)*)$/gm, (m, id, body) => { S.notes[id.toLowerCase()] = body.replace(/\n[ \t]+/g, "\n"); return "\u0000X\u0000"; });
    text = text.replace(/^ {0,3}\[([^\]\n]+)\]:[ \t]*(\S+)(?:[ \t]+["'(](.*?)["')])?[ \t]*$/gm, (m, label, href, title) => { S.refs[label.toLowerCase().trim()] = { href, title }; return "\u0000X\u0000"; });
    text = text.split("\n").filter(l => l.trim() !== "\u0000X\u0000").join("\n");
    let html = blocks(text.split("\n"), S, opt);
    if (S.order.length){
      html += `<section class="md-notes"><h2>Notes</h2><ol>` + S.order.map((id, i) =>
        `<li id="fn-${E(id)}">${inline(S.notes[id] || "", S, opt)} <a class="md-back" href="#fnref-${E(id)}" aria-label="Back to text">↩</a></li>`).join("") + `</ol></section>`;
    }
    return { html, headings: S.heads };
  }

  const HR = /^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/;
  const ATX = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
  const LI = /^(\s*)([-*+]|\d{1,9}[.)])([ \t]+)(.*)$/;
  const QUOTE = /^ {0,3}&gt;[ ]?/;   // "&gt;" because the source is escaped before it is parsed
  const CODEPH = /^\u0000C(\d+)\u0000$/;
  const DELIM = /^ {0,3}\|?[ \t]*:?-{1,}:?[ \t]*(\|[ \t]*:?-{1,}:?[ \t]*)*\|?[ \t]*$/;
  const isBlank = l => !l.trim();
  const starts = l => HR.test(l) || ATX.test(l) || LI.test(l) || QUOTE.test(l) || CODEPH.test(l);

  function blocks(lines, S, opt){
    const out = []; let i = 0;
    while (i < lines.length){
      const line = lines[i];
      if (isBlank(line)){ i++; continue; }
      let m;
      if ((m = line.match(CODEPH))){ out.push(S.code[+m[1]]); i++; continue; }
      if (HR.test(line) && !LI.test(line)){ out.push("<hr>"); i++; continue; }
      if ((m = line.match(ATX))){
        const lvl = m[1].length, body = inline(m[2], S, opt), id = slug(m[2]);
        S.heads.push({ level: lvl, text: UNE(m[2].replace(/<[^>]*>/g, "")), id });
        out.push(`<h${lvl} id="${E(id)}">${body}</h${lvl}>`); i++; continue;
      }
      if (QUOTE.test(line)){
        const buf = [];
        while (i < lines.length && (QUOTE.test(lines[i]) || (!isBlank(lines[i]) && buf.length && !starts(lines[i])))){ buf.push(lines[i].replace(QUOTE, "")); i++; }
        out.push(`<blockquote>${blocks(buf, S, opt)}</blockquote>`); continue;
      }
      if (LI.test(line)){ const r = list(lines, i, S, opt); out.push(r.html); i = r.i; continue; }
      if (line.includes("|") && i + 1 < lines.length && DELIM.test(lines[i + 1]) && lines[i + 1].includes("-")){
        const r = table(lines, i, S, opt); if (r){ out.push(r.html); i = r.i; continue; }
      }
      // paragraph (with setext headings)
      const buf = [];
      while (i < lines.length && !isBlank(lines[i])){
        const l = lines[i];
        if (buf.length && (starts(l) || (l.includes("|") && DELIM.test(lines[i + 1] || "")))) break;
        const st = buf.length && l.match(/^ {0,3}(=+|-+)[ \t]*$/);
        if (st){ const lvl = st[1][0] === "=" ? 1 : 2, txt = buf.join("\n"), id = slug(txt);
          S.heads.push({ level: lvl, text: UNE(txt), id }); out.push(`<h${lvl} id="${E(id)}">${inline(txt, S, opt)}</h${lvl}>`); buf.length = 0; i++; break; }
        buf.push(l); i++;
      }
      if (buf.length) out.push(`<p>${inline(buf.join("\n"), S, opt)}</p>`);
    }
    return out.join("\n");
  }

  function list(lines, start, S, opt){
    const items = []; let i = start, loose = false, pendingBlank = false;
    const first = lines[i].match(LI);
    const ordered = /\d/.test(first[2]);
    const startNo = ordered ? parseInt(first[2], 10) : 1;
    while (i < lines.length){
      const line = lines[i], m = line.match(LI);
      if (m){
        if (HR.test(line) && !/\d/.test(m[2]) && m[4].trim().replace(/[-*_ ]/g, "") === "") break;
        if (pendingBlank && items.length) loose = true;
        pendingBlank = false;
        items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), pad: m[1].length + m[2].length + m[3].length, lines: [m[4]] });
        i++; continue;
      }
      if (isBlank(line)){ pendingBlank = true; i++; continue; }
      const cur = items[items.length - 1];
      if (cur && /^\s+/.test(line) && (line.match(/^\s*/)[0].length >= Math.min(cur.pad, cur.indent + 2))){
        if (pendingBlank){ cur.lines.push(""); loose = true; pendingBlank = false; }
        cur.lines.push(line.slice(Math.min(cur.pad, line.match(/^\s*/)[0].length))); i++; continue;
      }
      if (!pendingBlank && cur && !starts(line)){ cur.lines.push(line); i++; continue; } // lazy continuation
      break;
    }
    // nest by indent
    const root = { ordered, start: startNo, items: [] }, stack = [{ indent: items[0].indent, list: root }];
    for (const it of items){
      while (stack.length > 1 && it.indent < stack[stack.length - 1].indent - 1) stack.pop();
      let top = stack[stack.length - 1];
      if (it.indent > top.indent + 1){
        const parent = top.list.items[top.list.items.length - 1];
        if (parent){ const sub = { ordered: it.ordered, start: it.ordered ? parseInt(it.lines[0], 10) || 1 : 1, items: [] }; parent.sub = parent.sub || sub; stack.push({ indent: it.indent, list: parent.sub }); top = stack[stack.length - 1]; }
      }
      top.list.items.push(it);
    }
    const draw = L => {
      const tag = L.ordered ? "ol" : "ul";
      const body = L.items.map(it => {
        let src = it.lines.join("\n"), task = "";
        const tm = src.match(/^\[([ xX])\]\s+/);
        if (tm){ task = `<input type="checkbox" disabled${tm[1].toLowerCase() === "x" ? " checked" : ""}> `; src = src.slice(tm[0].length); }
        let inner = blocks(src.split("\n"), S, opt);
        if (!loose){ const only = inner.match(/^<p>([\s\S]*)<\/p>$/); if (only && !/<\/p>/.test(only[1])) inner = only[1]; }
        return `<li${task ? ' class="md-task"' : ""}>${task}${inner}${it.sub ? draw(it.sub) : ""}</li>`;
      }).join("");
      return `<${tag}${L.ordered && L.start !== 1 ? ` start="${L.start}"` : ""}>${body}</${tag}>`;
    };
    return { html: draw(root), i };
  }

  const cells = row => { let s = row.trim(); if (s.startsWith("|")) s = s.slice(1); if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
    const out = []; let cur = ""; for (let k = 0; k < s.length; k++){ const c = s[k]; if (c === "\\" && s[k + 1] === "|"){ cur += "|"; k++; } else if (c === "|"){ out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out.map(x => x.trim()); };
  function table(lines, start, S, opt){
    const head = cells(lines[start]), al = cells(lines[start + 1]);
    if (al.length !== head.length) return null;
    const align = al.map(a => a.startsWith(":") && a.endsWith(":") ? "center" : a.endsWith(":") ? "right" : a.startsWith(":") ? "left" : "");
    let i = start + 2; const rows = [];
    while (i < lines.length && lines[i].includes("|") && !isBlank(lines[i])){ rows.push(cells(lines[i])); i++; }
    const th = head.map((h, k) => `<th${align[k] ? ` style="text-align:${align[k]}"` : ""}>${inline(h, S, opt)}</th>`).join("");
    const tb = rows.map(r => `<tr>${head.map((_, k) => `<td${align[k] ? ` style="text-align:${align[k]}"` : ""}>${inline(r[k] == null ? "" : r[k], S, opt)}</td>`).join("")}</tr>`).join("");
    return { html: `<div class="md-table"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`, i };
  }

  function inline(src, S, opt){
    const hold = []; const keep = h => { hold.push(h); return "\u0000H" + (hold.length - 1) + "\u0000"; };
    let s = String(src);
    s = s.replace(/\\([\\`*_{}\[\]()#+\-.!>~=|])/g, (m, c) => keep(E(c)));            // escapes
    s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (m, t, c) => keep(`<code>${c.replace(/^ | $/g, "")}</code>`)); // code spans
    s = s.replace(/!\[([^\]]*)\]\(\s*(\S+?)(?:\s+["'(](.*?)["')])?\s*\)/g, (m, alt, href, title) => {         // images
      const u = url(href); return u ? keep(`<img src="${u}" alt="${alt}"${title ? ` title="${title}"` : ""} loading="lazy">`) : m; });
    s = s.replace(/\{\s*\(([^)]*)\)\s*\[\s*([^\]\s]+)\s*\]\s*\}/g, (m, label, href) => {                      // {(label)[url]}
      const u = url(href); return u ? keep(`<a class="md-cta" href="${u}"${ext(u)}>${inline(label, S, opt)}</a>`) : m; });
    s = s.replace(/\[\^([^\]\s]+)\]/g, (m, id) => { const k = id.toLowerCase(); if (!S.notes[k]) return m;
      if (!S.order.includes(k)) S.order.push(k); const n = S.order.indexOf(k) + 1;
      return keep(`<sup class="md-fn"><a id="fnref-${E(k)}" href="#fn-${E(k)}">${n}</a></sup>`); });
    s = s.replace(/\[([^\]]*)\]\(\s*(<[^>]*>|\S+?)(?:\s+["'(](.*?)["')])?\s*\)/g, (m, txt, href, title) => {   // [text](url)
      const u = url(href); return u ? keep(`<a href="${u}"${ext(u)}${title ? ` title="${title}"` : ""}>${inline(txt, S, opt)}</a>`) : m; });
    s = s.replace(/\[([^\]]+)\]\[([^\]]*)\]/g, (m, txt, label) => { const r = S.refs[(label || txt).toLowerCase().trim()]; if (!r) return m;
      const u = url(r.href); return u ? keep(`<a href="${u}"${ext(u)}${r.title ? ` title="${r.title}"` : ""}>${inline(txt, S, opt)}</a>`) : m; });
    s = s.replace(/&lt;((?:https?:\/\/|mailto:)[^\s&]+)&gt;/g, (m, href) => { const u = url(href); return u ? keep(`<a href="${u}"${ext(u)}>${href.replace(/^mailto:/, "")}</a>`) : m; });
    s = s.replace(/&lt;([^\s@&]+@[^\s@&]+\.[^\s@&]+)&gt;/g, (m, a) => keep(`<a href="mailto:${a}">${a}</a>`));
    s = s.replace(/(^|[\s(])((?:https?:\/\/|www\.)[^\s<>"'`]*[^\s<>"'`.,;:!?)\]])/g, (m, pre, href) => pre + keep(`<a href="${url(href)}"${ext("https://")}>${href}</a>`)); // bare URLs
    s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, (m, t) => `<del>${t}</del>`);
    s = s.replace(/==(?=\S)([\s\S]*?\S)==/g, (m, t) => `<mark>${t}</mark>`);
    s = s.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, (m, t) => `<strong><em>${t}</em></strong>`);
    s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, (m, t) => `<strong>${t}</strong>`);
    s = s.replace(/\*(?=\S)([\s\S]*?\S|\S)\*/g, (m, t) => `<em>${t}</em>`);
    s = s.replace(/__(?=\S)([\s\S]*?\S)__/g, (m, t) => `<u>${t}</u>`);            // DIADEM: underscores underline
    s = s.replace(/(^|[^\w])_(?=\S)([\s\S]*?\S|\S)_(?![\w])/g, (m, pre, t) => pre + `<u>${t}</u>`);
    s = s.replace(/ {2,}\n/g, "<br>\n").replace(/\\\n/g, "<br>\n");
    s = s.replace(/\u0000H(\d+)\u0000/g, (m, n) => hold[+n]);
    return s;
  }

  return { render, inline: (s, o) => { const S = { refs: {}, notes: {}, order: [], code: [], heads: [] }; return inline(E(String(s || "")), S, o || {}); }, escape: E };
})();
