(async()=>{
const OD=JSON.parse(document.getElementById('od').textContent);
const $=(s,e=document)=>e.querySelector(s),$$=(s,e=document)=>[...e.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const go=(s,p='/')=>OD.domain?`https://${s==='main'?OD.domain:s+'.'+OD.domain}${p}`:(s==='main'?'':'/'+s)+p;
const api=async(p,b)=>{try{const r=await fetch('/api'+p,b===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});let j={};try{j=await r.json()}catch{}return r.ok?j:{error:j.error||'Something went wrong'}}catch{return{error:'No connection. Try again.'}}};
const ME=(await api('/me')).user||null;
const is=r=>!!ME&&(ME.roles.includes(r)||ME.roles.includes('secretariat')),pm=p=>!!ME&&ME.roles.includes('secretariat')&&(ME.perms.includes('*')||ME.perms.includes(p));
const app=$('#app'),V={},show=h=>{app.innerHTML=h};
const md=t=>esc(t).split(/\n{2,}/).map(b=>/^# /.test(b)?`<h3>${b.slice(2)}</h3>`:/^- /m.test(b)?`<ul>${b.split('\n').map(l=>`<li>${l.replace(/^- /,'')}</li>`).join('')}</ul>`:`<p>${b.replace(/\n/g,'<br>')}</p>`).join('');
const head=(t,l)=>`<h1>${esc(t)}</h1>${l?`<p class="lead">${esc(l)}</p>`:''}`;
const card=(h,b)=>`<article class="card"><h3>${esc(h)}</h3>${b}</article>`;
const fld=(n,l,t='text',x='')=>`<label>${l}<input name="${n}" type="${t}"${x}></label>`;
const fd=f=>Object.fromEntries(new FormData(f));
const lines=t=>String(t||'').split('\n').map(s=>s.trim()).filter(Boolean);
const dt=d=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const idx=(site,items)=>`<div class="grid">${items.map(([p,t,d])=>`<a class="card" href="${go(site,p)}"><h3>${t}</h3><p>${d}</p></a>`).join('')}</div>`;
const fmt=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');

/* header */
const NAV=ME?[['main','Home'],['committees','Committees'],['training','Training'],['sessions','Sessions'],['munsoc','MUNSoc'],['du','Debate Union'],['allotments','Allotments'],['newsletter','Newsletter'],['forum','Forum'],['applications','Apply'],...(is('eb')?[['eb','EB']]:[]),...(is('adjudicator')?[['adjudication','Adjudication']]:[]),...(ME.roles.includes('secretariat')?[['secretariat','Dashboard']]:[])]:[['main','Home'],['committees','Committees']];
$('#hd').innerHTML=`<a class="logo" href="${go('main')}">DIADEM Society</a><nav aria-label="Main">${NAV.map(([s,t])=>`<a href="${go(s)}"${OD.site===s&&!(s==='main'&&OD.path!=='/')?' aria-current="page"':''}>${t}</a>`).join('')}${ME?'':`<a href="${go('du','/about')}">About BP debate</a>`}</nav><div class="acct">${ME?`<span class="who">${esc(ME.id)}</span><button class="ghost" id="so">Sign out</button>`:`<a href="${go('main','/signin')}">Sign in</a><a class="btn" href="${go('main','/signup')}">Create account</a>`}</div>`;
if($('#so'))$('#so').onclick=async()=>{await api('/signout',{});location.href=go('main')};
$$('[data-go]').forEach(a=>{const[s,p]=a.dataset.go.split(':');a.href=go(s,p)});
if(ME)$$('[data-anon]').forEach(e=>e.remove());

/* documents */
async function doc(key,title){
 const d=await api('/doc/'+key),t=d.title||title;
 show(`<h1>${esc(t)}</h1>${d.body?md(d.body):'<p class="empty">Nothing published here yet.</p>'}`+(pm('content')?`<details class="ed"><summary>Edit this page</summary><form id="ef"><label>Title<input name="title" value="${esc(t)}"></label><label>Text (blank line between paragraphs, "# " for a heading, "- " for a list)<textarea name="body" rows="14">${esc(d.body||'')}</textarea></label><button>Save</button><p class="ok"></p></form></details>`:''));
 if($('#ef'))$('#ef').onsubmit=async e=>{e.preventDefault();const r=await api('/doc/'+key,fd(e.target));if(r.error)return;doc(key,title)};
}
const DOCS=[['about','About'],['rop','Rules of Procedure'],['policy','Conference policy'],['decorum','Decorum policy'],['constitution','Constitution']];
for(const s of['munsoc','du'])for(const[p,t]of DOCS)V[`${s}/${p}`]=()=>doc(`${s}_${p}`,p==='about'?(s==='du'?'About BP debate':'About MUNSoc'):t);
for(const[p,t]of[['mun','MUN'],['rop','Rules of Procedure'],['speeches','Speeches'],['debate','Debate']])V['training/'+p]=()=>doc('training_'+p,t);
V['munsoc/']=()=>show(head('MUNSoc','Model United Nations.')+idx('munsoc',DOCS.map(([p,t])=>['/'+p,p==='about'?'About MUNSoc':t,''])));
V['du/']=async()=>{const s=await api('/store');show(head('Debate Union','Competitive parliamentary debating.')+idx('du',DOCS.map(([p,t])=>['/'+p,p==='about'?'About BP debate':t,'']))+`<section><h2>Debate topics</h2>${(s.duTopics||[]).length?`<ol>${s.duTopics.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:'<p class="empty">No topics posted yet.</p>'}</section>`)};
V['training/']=()=>show(head('Training',"Always check the relevant conference's own Rules of Procedure.")+idx('training',[['/mun','MUN',''],['/rop','Rules of Procedure',''],['/speeches','Speeches',''],['/debate','Debate','']]));
V['sessions/']=()=>show(head('Sessions','Put the Committee Display up on the projector. It follows the Controls live.')+idx('sessions',[['/committee','Committee display','Speakers, clock and status for the committee.'],['/debate','Debate display','Speakers, clock and status for the debate.']]));

/* committees */
V['committees/']=async()=>{
 const r=await api('/committees'),n=r.next||{},c=(r.committees||[]).find(x=>x.id===n.committee||x.name===n.committee);
 show(head('Committees','The committees we simulate. Line-ups change from conference to conference.')+(n.committee?`<div class="card next"><h3>Next up: ${esc(c?c.name:n.committee)}</h3><p>${esc(c?c.full:'')}</p><p>${esc([n.date,n.venue].filter(Boolean).join(', '))}</p>${(n.agenda||[]).length?`<h3>Agenda</h3><ol>${n.agenda.map(a=>`<li>${esc(a)}</li>`).join('')}</ol>`:''}</div>`:'<p class="empty">No committee announced yet.</p>')+`<div class="grid">${(r.committees||[]).map(x=>card(x.name,`<p>${esc(x.full)}</p>`)).join('')}</div>`);
};

/* accounts */
V['main/signin']=()=>{
 show(`${head('Sign in','Use your OneDIADEM Member ID and password.')}<form class="login" id="f">${fld('id','Member ID','text',' required autocomplete="username" placeholder="DIA-XXXX"')}${fld('password','Password','password',' required autocomplete="current-password"')}<button>Sign in</button><p class="err" role="alert"></p></form><p>New here? <a href="${go('main','/signup')}">Create your OneDIADEM account</a>.</p>`);
 $('#f').onsubmit=async e=>{e.preventDefault();const r=await api('/signin',fd(e.target));if(r.error)return $('.err').textContent=r.error;location.href=go('main')};
};
let CARD=null;
async function pdf(c){
 if(!window.jspdf)await new Promise((r,j)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';s.onload=r;s.onerror=j;document.head.append(s)}).catch(()=>{});
 if(!window.jspdf)return;const p=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:[100,64]}),W=[239,230,220],M=[185,169,163],B=[201,164,92];
 p.setFillColor(14,6,8);p.rect(0,0,100,64,'F');p.setFillColor(...B);p.rect(0,0,3,64,'F');
 p.setTextColor(...W);p.setFont('times','bold');p.setFontSize(16);p.text('DIADEM',10,14);p.setFont('helvetica','normal');p.setFontSize(7);p.setTextColor(...M);p.text('Member credential',10,19);
 p.setTextColor(...W);p.setFont('times','bold');p.setFontSize(15);p.text(c.name,10,31);p.setFont('helvetica','normal');p.setFontSize(8);
 [['Grade',c.grade],['Membership',c.membership],['Experience',c.exp||'-']].forEach(([k,x],i)=>{p.setTextColor(...M);p.text(k,10,40+i*6);p.setTextColor(...W);p.text(String(x),34,40+i*6)});
 p.setTextColor(...B);p.text('Member ID '+c.id,10,59);p.setTextColor(...M);p.text(c.registered+'   Status: '+c.status,48,59);p.save('DIADEM-member-card.pdf');
}
V['main/signup']=()=>{
 const grades=[6,7,8,9,10,11,12,'College / university','Other'];
 show(`${head('Create your OneDIADEM account','This is a club registration. Your Member ID and password give you access to everything in DIADEM.')}<form id="f" class="reg">${fld('name','Full name','text',' required autocomplete="name"')}<label>Grade<select name="grade" required><option value="">\u2014</option>${grades.map(g=>`<option>${g}</option>`).join('')}</select></label>${fld('section','Section')}${fld('email','Email','email',' required autocomplete="email"')}${fld('phone','Phone / WhatsApp','tel',' autocomplete="tel"')}<div class="card"><h3>Membership</h3><p>MUNSoc + Debate Union. Included with every registration.</p></div><fieldset><legend>Experience</legend>${['First time','A few events','Seasoned'].map(x=>`<label><input type="radio" name="exp" value="${x}">${x}</label>`).join('')}</fieldset>${fld('muns','MUNs attended (optional)','text',' inputmode="numeric"')}${fld('debates','Debates / tournaments (optional)','text',' inputmode="numeric"')}<fieldset><legend>Want to help run things? (optional)</legend>${['Tech','Design','Media','Research','Logistics','Outreach'].map(x=>`<label><input type="checkbox" name="help" value="${x}">${x}</label>`).join('')}</fieldset><label>Why do you want to join? (optional)<textarea name="why" rows="3"></textarea></label><label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>${fld('password','Choose a password (8+ characters)','password',' required minlength="8" autocomplete="new-password"')}<label class="chk"><input type="checkbox" name="consent"> DIADEM can contact me about sessions and events.</label><button>Create account</button><p class="err" role="alert"></p></form><div id="done" hidden></div>`);
 $('#f').onsubmit=async e=>{e.preventDefault();const d=fd(e.target);d.help=new FormData(e.target).getAll('help');d.consent=!!d.consent;const r=await api('/signup',d);if(r.error)return $('.err').textContent=r.error;
  CARD=r.card;const c=CARD;$('#f').hidden=true;const o=$('#done');o.hidden=false;
  o.innerHTML=`<h2>You're on the roll.</h2><p class="lead">Your registration is in. Keep your Member ID: you sign in with it.</p><div class="row"><button id="rp">Download member card (PDF)</button><a class="btn ghost" href="${go('main')}">Continue</a></div><div class="card"><h3>DIADEM Member credential</h3><p>${[['Your name',c.name],['Grade',c.grade],['Membership',c.membership],['Experience',c.exp||'\u2014'],['Member ID',c.id],['Registered',c.registered],['Status',c.status]].map(([k,x])=>`${k}: <b>${esc(x)}</b>`).join('<br>')}</p></div>`;
  $('#rp').onclick=()=>pdf(c);pdf(c)};
};

/* members: allotments, newsletter, forum, applications */
V['allotments/']=async()=>{const a=await api('/allot/mine');show(head('Your allotments')+`<div class="grid">${card('Committee',`<p>${esc(a.committee?`${a.committee.name}, ${a.committee.full}`:'Not allotted yet.')}</p>`)}${card('Portfolio',`<p>${esc(a.portfolio||'Not allotted yet.')}</p>`)}${card('BP debate role',`<p>${esc(a.bpRole||'Not allotted yet.')}</p>`)}</div>`)};
V['newsletter/']=async()=>{const r=await api('/news');show(head('Newsletter')+((r.posts||[]).length?r.posts.map(p=>`<article class="card"><h3>${esc(p.title)}</h3><p class="mute">${dt(p.date)}</p>${md(p.body)}</article>`).join(''):'<p class="empty">No issues yet.</p>'))};
V['forum/']=async()=>{
 const r=await api('/forum');
 show(head('Forum','Everyone with an account can write here. Be kind; the Secretariat can remove posts.')+`<form id="nf"><label>Title<input name="title" maxlength="120" required></label><label>Message<textarea name="body" rows="3" maxlength="2000" required></textarea></label><button>Post</button><p class="err" role="alert"></p></form>`+(r.threads||[]).map(t=>`<article class="card"><h3>${esc(t.title)}</h3><p class="mute">${esc(t.name)}, ${dt(t.date)}</p><p>${esc(t.body).replace(/\n/g,'<br>')}</p>${t.replies.map(x=>`<p class="mute">${esc(x.name)}: <span style="color:var(--bone)">${esc(x.body)}</span>${pm('forum')?` <button class="ghost" data-del="${t.id}" data-rep="${x.id}">Delete</button>`:''}</p>`).join('')}<form class="rf" data-id="${t.id}"><input name="body" placeholder="Reply" maxlength="2000" required><button>Reply</button></form>${pm('forum')?`<button class="ghost" data-del="${t.id}">Delete thread</button>`:''}</article>`).join(''));
 $('#nf').onsubmit=async e=>{e.preventDefault();const x=await api('/forum',fd(e.target));x.error?$('.err').textContent=x.error:V['forum/']()};
 $$('.rf').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const x=await api('/forum/reply',{id:f.dataset.id,body:fd(f).body});x.error?alert(x.error):V['forum/']()});
 $$('[data-del]').forEach(b=>b.onclick=async()=>{await api('/forum/delete',{id:b.dataset.del,reply:b.dataset.rep});V['forum/']()});
};
V['applications/']=async()=>{
 const r=await api('/apps/mine');
 show(head('Apply to join the EB or adjudication','Apply here. The Secretariat reviews every application.')+`<form id="f"><label>Role<select name="type"><option value="eb">Executive Board (chair)</option><option value="adjudicator">Adjudicator</option></select></label><label>Why would you be good at it?<textarea name="text" rows="4" maxlength="1000" required></textarea></label><button>Send application</button><p class="err" role="alert"></p></form><h2>Your applications</h2>${(r.apps||[]).length?r.apps.map(a=>card(a.type==='eb'?'Executive Board':'Adjudicator',`<p>${esc(a.status)}, ${dt(a.date)}</p>`)).join(''):'<p class="empty">None yet.</p>'}`);
 $('#f').onsubmit=async e=>{e.preventDefault();const x=await api('/apply',fd(e.target));x.error?$('.err').textContent=x.error:V['applications/']()};
};

/* live: displays and controls */
function display(key,label){
 show(`${head(label)}<div class="card disp"><p class="mute" id="d-title"></p><p class="big" id="d-sp">\u2014</p><p class="huge" id="d-t">0:00</p><p id="d-st"></p></div><section><h3>Up next</h3><ol id="d-q"></ol></section><p class="lead" id="d-n"></p>`);
 let S=null,off=0;
 const draw=()=>{if(!S)return;const t=S.timer,left=t.end?Math.max(0,Math.round((t.end-(Date.now()+off))/1000)):t.left;$('#d-title').textContent=S.title;$('#d-sp').textContent=S.speaker||'\u2014';$('#d-t').textContent=fmt(left);$('#d-st').textContent=S.status;$('#d-n').textContent=S.note;$('#d-q').innerHTML=S.queue.map(x=>`<li>${esc(x)}</li>`).join('')};
 const set=s=>{S=s;off=s.now-Date.now();draw()};
 api('/live/'+key).then(set);const es=new EventSource('/api/live/'+key+'/stream');es.onmessage=e=>set(JSON.parse(e.data));setInterval(draw,250);
}
V['sessions/committee']=()=>display('committee','Committee display');
V['sessions/debate']=()=>display('debate','Debate display');
async function controls(key,label,disp){
 const S=await api('/live/'+key);if(S.error)return show(`<p class="err">${esc(S.error)}</p>`);
 show(`${head(label)}<p><a href="${go('sessions','/'+disp)}">Open the ${disp} display</a></p><form id="cf"><label>Title<input name="title" value="${esc(S.title)}" maxlength="140"></label><label>Status line<input name="status" value="${esc(S.status)}" maxlength="140"></label><label>Note<input name="note" value="${esc(S.note)}" maxlength="140"></label><button>Update display</button></form><section class="card"><h3>Speakers</h3><p>Now speaking: <b id="c-sp">\u2014</b></p><form id="qf"><label>Queue (one name per line)<textarea name="list" rows="5">${esc(S.queue.join('\n'))}</textarea></label><button>Save list</button></form><div class="row"><button id="nx">Next speaker</button><button class="ghost" id="cl">Clear speaker</button></div></section><section class="card"><h3>Clock</h3><p class="big" id="c-t">0:00</p><div class="row">${[60,90,120,180,300,420].map(n=>`<button class="ghost" data-n="${n}">${fmt(n)}</button>`).join('')}</div><div class="row"><button data-a="start">Start</button><button class="ghost" data-a="pause">Pause</button><button class="ghost" data-a="reset">Reset</button></div></section>`);
 const post=b=>api('/live/'+key,b);
 $('#cf').onsubmit=e=>{e.preventDefault();post({act:'set',...fd(e.target)})};
 $('#qf').onsubmit=e=>{e.preventDefault();post({act:'queue',list:lines(fd(e.target).list)})};
 $('#nx').onclick=async()=>{await post({act:'next'});const s=await api('/live/'+key);$('#qf').list.value=s.queue.join('\n')};$('#cl').onclick=()=>post({act:'clear'});
 $$('[data-n]').forEach(b=>b.onclick=()=>post({act:'dur',n:+b.dataset.n}));$$('[data-a]').forEach(b=>b.onclick=()=>post({act:b.dataset.a}));
 let L=S,off=S.now-Date.now();
 const draw=()=>{const t=L.timer;$('#c-t').textContent=fmt(t.end?Math.max(0,Math.round((t.end-(Date.now()+off))/1000)):t.left);$('#c-sp').textContent=L.speaker||'\u2014'};
 draw();const es=new EventSource('/api/live/'+key+'/stream');es.onmessage=e=>{L=JSON.parse(e.data);off=L.now-Date.now();draw()};setInterval(draw,250);
}
V['eb/controls']=()=>controls('committee','Committee controls','committee');
V['adjudication/controls']=()=>controls('debate','Debate controls','debate');
const table=(cols,rows)=>`<div class="scroll"><table><thead><tr>${cols.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
V['eb/']=async()=>{const[c,a,s]=await Promise.all([api('/committees'),api('/allot'),api('/store')]);const n=c.next||{},cm=(c.committees||[]).find(x=>x.id===n.committee||x.name===n.committee);
 show(head('EB dashboard')+`<p><a class="btn" href="${go('eb','/controls')}">Open committee controls</a></p><section><h2>Next committee</h2>${n.committee?`<div class="card next"><h3>${esc(cm?cm.name+', '+cm.full:n.committee)}</h3><p>${esc([n.date,n.venue].filter(Boolean).join(', '))}</p>${(n.agenda||[]).length?`<ol>${n.agenda.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:''}</div>`:'<p class="empty">No committee announced yet.</p>'}</section><section><h2>Portfolios in the next committee</h2>${table(['Portfolio','Delegate'],(a.rows||[]).filter(r=>cm&&r.committee===cm.id).map(r=>[r.portfolio,`${r.name} (${r.id})`]))}</section>`)};
V['adjudication/']=async()=>{const[a,s]=await Promise.all([api('/allot'),api('/store')]);
 show(head('Adjudication dashboard')+`<p><a class="btn" href="${go('adjudication','/controls')}">Open debate controls</a></p><section><h2>Debate topics</h2>${(s.duTopics||[]).length?`<ol>${s.duTopics.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:'<p class="empty">No topics posted yet.</p>'}</section><section><h2>BP roles</h2>${table(['Debater','Role'],(a.rows||[]).filter(r=>r.bpRole).map(r=>[`${r.name} (${r.id})`,r.bpRole]))}</section>`)};

/* secretariat dashboard */
const SEC=[['/registrations','Registrations','members'],['/content','Documents','content'],['/committees','Committees and next committee','committees'],['/portfolios','Portfolio matrices','committees'],['/topics','Debate topics','committees'],['/allotments','Allotments','allot'],['/newsletter','Newsletter','news'],['/applications','EB and adjudicator applications','apps'],['/forum','Forum moderation','forum']];
const secNav=()=>`<div class="sub"><a href="${go('secretariat')}">Dashboard</a>${SEC.filter(s=>pm(s[2])).map(s=>`<a href="${go('secretariat',s[0])}"${OD.path===s[0]?' aria-current="page"':''}>${s[1]}</a>`).join('')}</div>`;
V['secretariat/']=async()=>{const m=pm('members')?await api('/members'):{},a=pm('apps')?await api('/apps'):{};show(head('Secretariat dashboard')+`<div class="grid">${m.members?card('Accounts',`<p class="big">${m.members.length}</p>`):''}${a.apps?card('Pending applications',`<p class="big">${a.apps.filter(x=>x.status==='pending').length}</p>`):''}</div>${secNav()}`)};
const ROLEOPT=['eb','adjudicator','secretariat'],PERMS=['members','content','committees','allot','news','apps','forum','admin'];
V['secretariat/registrations']=async()=>{
 const r=await api('/members');if(r.error)return show(secNav()+`<p class="err">${esc(r.error)}</p>`);
 show(secNav()+head('Registrations',`${r.members.length} accounts.`)+table(['ID','Name','Grade','Section','Email','Phone','Experience','MUNs','Debates','Helping with','Why','Roles','Joined'],r.members.map(m=>[m.id,m.name,m.grade,m.section,m.email,m.phone,m.exp,m.muns,m.debates,(m.help||[]).join(', '),m.why,m.roles.filter(x=>x!=='member').join(', '),dt(m.created)]))+(pm('admin')?`<h2>Roles and permissions</h2><form id="rf"><label>Member<select name="member">${r.members.map(m=>`<option value="${esc(m.id)}">${esc(m.id)} ${esc(m.name)}</option>`).join('')}</select></label><fieldset><legend>Roles</legend>${ROLEOPT.map(x=>`<label><input type="checkbox" name="r" value="${x}">${x}</label>`).join('')}</fieldset><fieldset><legend>Secretariat permissions</legend>${PERMS.map(x=>`<label><input type="checkbox" name="p" value="${x}">${x}</label>`).join('')}</fieldset><button>Save</button><p class="ok"></p><p class="err"></p></form>`:''));
 if(!$('#rf'))return;const f=$('#rf'),fill=()=>{const m=r.members.find(x=>x.id===f.member.value);$$('[name=r]',f).forEach(c=>c.checked=m.roles.includes(c.value));$$('[name=p]',f).forEach(c=>c.checked=m.perms.includes('*')||m.perms.includes(c.value))};
 f.member.onchange=fill;fill();
 f.onsubmit=async e=>{e.preventDefault();const x=await api('/members/roles',{id:f.member.value,roles:$$('[name=r]:checked',f).map(c=>c.value),perms:$$('[name=p]:checked',f).map(c=>c.value)});$('.ok',f).textContent=x.error?'':'Saved.';$('.err',f).textContent=x.error||'';if(!x.error){const m=r.members.find(y=>y.id===f.member.value);m.roles=['member',...$$('[name=r]:checked',f).map(c=>c.value)];m.perms=$$('[name=p]:checked',f).map(c=>c.value)}};
};
V['secretariat/content']=async()=>{
 const keys=[...['munsoc','du'].flatMap(s=>DOCS.map(([p,t])=>[`${s}_${p}`,`${s==='du'?'Debate Union':'MUNSoc'}: ${t}`])),...[['mun','MUN'],['rop','Rules of Procedure'],['speeches','Speeches'],['debate','Debate']].map(([p,t])=>[`training_${p}`,`Training: ${t}`])];
 show(secNav()+head('Documents','Pick a page, then edit it.')+`<label>Page<select id="k">${keys.map(([k,t])=>`<option value="${k}">${esc(t)}</option>`).join('')}</select></label><form id="ef"><label>Title<input name="title" id="t"></label><label>Text (blank line between paragraphs, "# " for a heading, "- " for a list)<textarea name="body" id="b" rows="16"></textarea></label><button>Save</button><p class="ok"></p></form>`);
 const ld=async()=>{const d=await api('/doc/'+$('#k').value);$('#t').value=d.title||'';$('#b').value=d.body||''};$('#k').onchange=ld;ld();
 $('#ef').onsubmit=async e=>{e.preventDefault();const r=await api('/doc/'+$('#k').value,fd(e.target));$('.ok').textContent=r.error||'Saved.'};
};
V['secretariat/committees']=async()=>{
 const s=await api('/store'),n=s.next||{};
 show(secNav()+head('Committees and next committee')+`<form id="cf"><label>Committees (one per line: short name | full name)<textarea name="c" rows="6">${esc((s.committees||[]).map(c=>`${c.name} | ${c.full}`).join('\n'))}</textarea></label><button>Save committees</button><p class="ok"></p></form><h2>Next committee</h2><form id="nf"><label>Committee (short name)<input name="committee" value="${esc(n.committee||'')}"></label>${fld('date','Date and time','text',` value="${esc(n.date||'')}"`)}${fld('venue','Venue','text',` value="${esc(n.venue||'')}"`)}<label>Agenda (one item per line)<textarea name="agenda" rows="4">${esc((n.agenda||[]).join('\n'))}</textarea></label><button>Save next committee</button><p class="ok"></p></form>`);
 $('#cf').onsubmit=async e=>{e.preventDefault();const v=lines(fd(e.target).c).map(l=>{const[a,b]=l.split('|').map(x=>x.trim());return{name:a,full:b||''}});const r=await api('/store/committees',{value:v});$('#cf .ok').textContent=r.error||'Saved.'};
 $('#nf').onsubmit=async e=>{e.preventDefault();const d=fd(e.target);const c=(s.committees||[]).find(x=>x.name.toLowerCase()===d.committee.trim().toLowerCase());const r=await api('/store/next',{value:{committee:c?c.id:d.committee,date:d.date,venue:d.venue,agenda:lines(d.agenda)}});$('#nf .ok').textContent=r.error||'Saved.'};
};
V['secretariat/portfolios']=async()=>{
 const s=await api('/store');show(secNav()+head('Portfolio matrices','One portfolio (country or character) per line, per committee.')+`<label>Committee<select id="k">${(s.committees||[]).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label><form id="pf"><textarea name="p" rows="14"></textarea><button>Save</button><p class="ok"></p></form>`);
 const ld=()=>{$('#pf textarea').value=((s.portfolios||{})[$('#k').value]||[]).join('\n')};$('#k').onchange=ld;ld();
 $('#pf').onsubmit=async e=>{e.preventDefault();s.portfolios=s.portfolios||{};s.portfolios[$('#k').value]=lines(fd(e.target).p);const r=await api('/store/portfolios',{value:s.portfolios});$('.ok').textContent=r.error||'Saved.'};
};
V['secretariat/topics']=async()=>{
 const s=await api('/store');show(secNav()+head('Debate topics','One motion per line.')+`<form id="tf"><textarea name="t" rows="12">${esc((s.duTopics||[]).join('\n'))}</textarea><button>Save</button><p class="ok"></p></form>`);
 $('#tf').onsubmit=async e=>{e.preventDefault();const r=await api('/store/duTopics',{value:lines(fd(e.target).t)});$('.ok').textContent=r.error||'Saved.'};
};
V['secretariat/allotments']=async()=>{
 const r=await api('/allot/people');if(r.error)return show(secNav()+`<p class="err">${esc(r.error)}</p>`);
 const cn=id=>(r.committees.find(c=>c.id===id)||{name:id||''}).name;
 show(secNav()+head('Allotments','Give a member a committee and portfolio, and a BP role.')+`<form id="af"><label>Member<select name="member">${r.people.map(p=>`<option value="${esc(p.id)}">${esc(p.id)} ${esc(p.name)}</option>`).join('')}</select></label><label>Committee<select name="committee"><option value="">None</option>${r.committees.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>${fld('portfolio','Portfolio','text',' list="pl"')}<datalist id="pl"></datalist>${fld('bpRole','BP debate role')}<button>Save allotment</button><p class="ok"></p></form><h2>Current allotments</h2>${table(['Member','Committee','Portfolio','BP role'],Object.entries(r.allot).map(([id,a])=>[`${id} ${(r.people.find(p=>p.id===id)||{}).name||''}`,cn(a.committee),a.portfolio,a.bpRole]))}`);
 const f=$('#af'),fill=()=>{const a=r.allot[f.member.value]||{};f.committee.value=a.committee||'';f.portfolio.value=a.portfolio||'';f.bpRole.value=a.bpRole||'';pl()},pl=()=>{$('#pl').innerHTML=(r.portfolios[f.committee.value]||[]).map(x=>`<option value="${esc(x)}">`).join('')};
 f.member.onchange=fill;f.committee.onchange=pl;fill();
 f.onsubmit=async e=>{e.preventDefault();const x=await api('/allot',{...fd(f),id:f.member.value});if(x.error)return $('.ok').textContent=x.error;V['secretariat/allotments']()};
};
V['secretariat/newsletter']=async()=>{
 const r=await api('/news');show(secNav()+head('Newsletter')+`<form id="nf"><label>Title<input name="title" required></label><label>Text<textarea name="body" rows="8"></textarea></label><button>Publish</button><p class="err"></p></form>`+(r.posts||[]).map(p=>`<article class="card"><h3>${esc(p.title)}</h3><p class="mute">${dt(p.date)}</p><button class="ghost" data-id="${p.id}">Delete</button></article>`).join(''));
 $('#nf').onsubmit=async e=>{e.preventDefault();const x=await api('/news',fd(e.target));x.error?$('.err').textContent=x.error:V['secretariat/newsletter']()};
 $$('[data-id]').forEach(b=>b.onclick=async()=>{await api('/news/delete',{id:b.dataset.id});V['secretariat/newsletter']()});
};
V['secretariat/applications']=async()=>{
 const r=await api('/apps');show(secNav()+head('Applications')+((r.apps||[]).length?r.apps.map(a=>card(`${a.name} (${a.member}) for ${a.type==='eb'?'Executive Board':'adjudicator'}`,`<p>${esc(a.text)}</p><p class="mute">${esc(a.status)}, ${dt(a.date)}</p>${a.status==='pending'?`<div class="row"><button data-id="${a.id}" data-d="approve">Approve</button><button class="ghost" data-id="${a.id}" data-d="decline">Decline</button></div>`:''}`)).join(''):'<p class="empty">No applications yet.</p>'));
 $$('[data-d]').forEach(b=>b.onclick=async()=>{await api('/apps/decide',{id:b.dataset.id,decision:b.dataset.d});V['secretariat/applications']()});
};
V['secretariat/forum']=async()=>{
 const r=await api('/forum');show(secNav()+head('Forum moderation')+(r.threads||[]).map(t=>`<article class="card"><h3>${esc(t.title)}</h3><p class="mute">${esc(t.name)} (${esc(t.by)}), ${dt(t.date)}</p><p>${esc(t.body)}</p>${t.replies.map(x=>`<p class="mute">${esc(x.name)}: ${esc(x.body)} <button class="ghost" data-t="${t.id}" data-r="${x.id}">Delete</button></p>`).join('')}<button class="ghost" data-t="${t.id}">Delete thread</button></article>`).join(''));
 $$('[data-t]').forEach(b=>b.onclick=async()=>{await api('/forum/delete',{id:b.dataset.t,reply:b.dataset.r});V['secretariat/forum']()});
};

const view=V[OD.site+OD.path];
if(view)await view();
const T={main:'DIADEM Society',committees:'Committees',training:'Training',sessions:'Sessions',munsoc:'MUNSoc',du:'Debate Union',allotments:'Allotments',newsletter:'Newsletter',forum:'Forum',applications:'Apply',eb:'EB',adjudication:'Adjudication',secretariat:'Secretariat'};
document.title=(OD.site==='main'?'':T[OD.site]+' | ')+'DIADEM Society';
})();
