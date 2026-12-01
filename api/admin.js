// Secretary-General only: accounts + every editable part of the site.
const C = require('../lib/core');
const E = { motions: { text: 's', infoslide: 's', cat: 's', format: 's', hidden: 'b', sort: 'n' }, docs: { title: 's', kicker: 's', version: 's', body: 's', published: 'b', sort: 'n' }, training: { track: 's', title: 's', summary: 's', body: 's', sort: 'n', staff: 'b' } };
const val = (t, v) => t === 's' ? String(v ?? '').slice(0, 200000) : t === 'n' ? (parseInt(v) || 0) : t === 'b' ? !!v
  : JSON.stringify((Array.isArray(v) ? v : String(v || '').split('\n')).map(x => String(x).trim()).filter(Boolean).slice(0, 60));
const syncPageLink = async (slug, published) => {
  if (!slug) return;
  const settings = await C.getSettings(), path = '/' + slug.replace(/^\/+|\/+$/g, ''); let changed = false;
  settings.nav = (settings.nav || []).map(item => {
    const target = String(item.href || '').split('#')[0].replace(/\/+$/, '');
    if (target !== path) return item;
    const hidden = !published; if (!!item.hidden !== hidden) changed = true;
    return { ...item, hidden };
  });
  if (changed) await C.saveSettings(settings);
};
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    const me = await C.guard(req, res, C.ACCESS.admin); if (!me) return;
    const q = req.query || {}, e = q.e, id = parseInt(q.id), D = C.db(), b = req.method === 'GET' || req.method === 'DELETE' ? {} : await C.bodyOf(req);
    if (e === 'status') { const n = async t => (await D.query(`select count(*)::int n from ${t}`)).rows[0].n;
      const [users, pages, committees, motions, training, registrations, applications] = await Promise.all(['users', 'pages', 'committees', 'motions', 'training', 'registrations', 'applications'].map(n));
      const applicationStatus = (await D.query('select status,count(*)::int total from applications group by status')).rows;
      const roles = (await D.query('select role, count(*)::int total, count(*) filter (where last_login is not null)::int used, count(*) filter (where preset and email is null and last_login is null)::int free from users where active group by role')).rows;
      return send(200, { database: 'connected', host: process.env.VERCEL ? 'Vercel' : process.env.RENDER ? 'Render' : 'Node', ai: require('./ai').configured(), counts: { users, pages, committees, motions, training, registrations, applications }, applicationStatus, roles }); }
    if (e === 'audit') return send(200, (await D.query('select id,actor,action,detail,created_at from audit order by id desc limit 300')).rows);
    if (e === 'accounts') {
      if (req.method === 'GET') return send(200, (await D.query('select id,handle,name,email,role,active,banned,reg_id,must_change,preset,last_login,created_at from users order by role desc, handle')).rows);
      const sgLeft = async skip => (await D.query("select count(*)::int n from users where role='sg' and active and not banned and id<>$1", [skip])).rows[0].n;
      // Giving someone Secretary-General power is the most sensitive thing an account can do, so it needs the acting SG's own password again.
      const confirmSg = async () => { if (C.limited('sgconfirm:' + me.id, 8, 15 * 60e3)) return 'Too many attempts. Try again in a few minutes.'; return (await C.checkPw(String(b.confirm || ''), me.pass)) ? '' : 'Your own password is needed to give Secretary-General access, and it was not correct.'; };
      if (req.method === 'POST' && b.sync === 'members') {   // give every registered member without one a DIA-XXXXXX account
        const todo = "select r.id, r.data from registrations r where not exists (select 1 from users u where u.reg_id=r.id)";
        const made = []; for (const r of (await D.query(todo + ' order by r.id limit 40')).rows) { const d = r.data || {};
          const acc = await C.memberAccount(D, r.id, String(d.name || 'Member').slice(0, 120), d.email);
          if (acc) made.push({ memberId: 'DIA-' + String(r.id).padStart(6, '0'), name: d.name || '', email: d.email || '', handle: acc.handle, password: acc.password }); }
        const left = (await D.query(todo.replace('r.id, r.data', 'count(*)::int n'))).rows[0].n;
        C.audit(me.handle, 'member-accounts-created', String(made.length)); return send(200, { made, left });
      }
      if (req.method === 'POST' && b.role === 'sg') {
        const bad = await confirmSg(); if (bad) return send(403, { error: bad });
        const name = String(b.name || '').trim(); if (!name) return send(400, { error: 'Enter the new Secretary-General\'s name.' });
        let handle = String(b.handle || '').trim().toLowerCase().replace(/^@/, '');
        if (!handle) { const used = new Set((await D.query("select handle from users where handle like 'diadem-sec-%'")).rows.map(r => r.handle)); let n = 1; while (used.has('diadem-sec-' + String(n).padStart(2, '0'))) n++; handle = 'diadem-sec-' + String(n).padStart(2, '0'); }
        if (!/^[a-z0-9][a-z0-9-]{2,30}$/.test(handle)) return send(400, { error: 'Handle: 3-31 characters, lowercase letters, numbers and dashes.' });
        const given = String(b.password || ''), password = given || C.newPassword(); if (password.length < C.MIN_PW) return send(400, { error: `Password must be ${C.MIN_PW}+ characters.` });
        try { const { rows: [u] } = await D.query("insert into users(handle,email,name,pass,role,must_change) values($1,$2,$3,$4,'sg',true) returning id", [handle, String(b.email || '').trim() || null, name, await C.hashPw(password)]);
          C.audit(me.handle, 'sg-created', '@' + handle + ' (#' + u.id + ')'); return send(200, { id: u.id, handle, password: given ? undefined : password }); }
        catch (x) { if (x.code === '23505') return send(409, { error: 'That handle is taken.' }); throw x; }
      }
      if (req.method === 'POST') {
        const handle = String(b.handle || '').trim().toLowerCase().replace(/^@/, ''), name = String(b.name || '').trim(), pw = String(b.password || '');
        { const bad = C.handleCheck(handle); if (bad) return send(400, { error: bad }); }
        if (!name || !C.ROLES.includes(b.role) || pw.length < C.MIN_PW) return send(400, { error: `Name, role and an initial password (${C.MIN_PW}+ characters) are required.` });
        try { const { rows: [u] } = await D.query('insert into users(handle,email,name,pass,role,must_change) values($1,$2,$3,$4,$5,true) returning id', [handle, String(b.email || '').trim() || null, name, await C.hashPw(pw), b.role]); return send(200, { id: u.id }); }
        catch (x) { if (x.code === '23505') return send(409, { error: 'That handle is taken.' }); throw x; }
      }
      if (!id) return send(400, { error: 'Missing id.' });
      if (req.method === 'DELETE') { if (id === me.id) return send(400, { error: "You can't delete your own account." }); if (!(await sgLeft(id))) return send(400, { error: 'At least one active Secretary-General must remain.' });
        await D.query('delete from users where id=$1', [id]); C.audit(me.handle, 'account-deleted', '#' + id); return send(200, { ok: true }); }
      if (req.method === 'PUT') {
        const role = C.ROLES.includes(b.role) ? b.role : null, active = b.active !== false, banned = typeof b.banned === 'boolean' ? b.banned : null;
        if (typeof b.handle === 'string') {   // handles are customisable
          const nh = b.handle.trim().toLowerCase().replace(/^@/, ''), cur = (await D.query('select handle,reg_id from users where id=$1', [id])).rows[0];
          if (!cur) return send(404, { error: 'No such account.' });
          if (nh && nh !== cur.handle) { const bad = C.handleCheck(nh, cur.reg_id ? C.memberHandle(cur.reg_id) : ''); if (bad) return send(400, { error: bad });
            try { await D.query('update users set handle=$2, sid_key=coalesce(sid_key,$3) where id=$1', [id, nh, cur.handle]); C.audit(me.handle, 'handle-changed', '#' + id + ' @' + cur.handle + ' -> @' + nh); }
            catch (x) { if (x.code === '23505') return send(409, { error: 'That handle is taken.' }); throw x; } } }
        if (banned && id === me.id) return send(400, { error: "You can't ban your own account." });
        if (banned && !(await sgLeft(id))) { const t = (await D.query('select role from users where id=$1', [id])).rows[0]; if (t && t.role === 'sg') return send(400, { error: 'At least one active Secretary-General must remain.' }); }
        if (role === 'sg') { const t = (await D.query('select role from users where id=$1', [id])).rows[0]; if (t && t.role !== 'sg') { const bad = await confirmSg(); if (bad) return send(403, { error: bad }); C.audit(me.handle, 'sg-promoted', '#' + id); } }
        if (id === me.id && (!active || (role && role !== 'sg'))) return send(400, { error: "You can't deactivate or demote yourself." });
        if ((!active || (role && role !== 'sg')) && !(await sgLeft(id))) { const t = (await D.query('select role from users where id=$1', [id])).rows[0]; if (t && t.role === 'sg') return send(400, { error: 'At least one active Secretary-General must remain.' }); }
        await D.query('update users set name=coalesce(nullif($2,\'\'),name), email=nullif($3,\'\'), role=coalesce($4,role), active=$5, banned=coalesce($6,banned), pv=case when $6 is true then pv+1 else pv end where id=$1', [id, String(b.name || '').trim(), String(b.email || '').trim(), role, active, banned]);
        if (banned !== null) C.audit(me.handle, banned ? 'account-banned' : 'account-unbanned', '#' + id);
        let issued;
        if (b.reset) { issued = C.newPassword(); b.password = issued; }
        if (b.password) { if (String(b.password).length < C.MIN_PW) return send(400, { error: `Password must be ${C.MIN_PW}+ characters.` });
          await D.query('update users set pass=$2, pv=pv+1, must_change=true, fails=0, locked_until=null where id=$1', [id, await C.hashPw(String(b.password))]); }
        C.audit(me.handle, issued ? 'password-reset' : 'account-updated', '#' + id);
        return send(200, { ok: true, password: issued });
      }
      return send(405, { error: 'Method not allowed.' });
    }
    if (e === 'settings') {
      if (req.method === 'GET') return send(200, await C.getSettings());
      if (req.method !== 'PUT' && req.method !== 'POST') return send(405, { error: 'Method not allowed.' });
      if (b.paths !== undefined) {
        const pc = C.checkPaths(b.paths); if (pc.error) return send(400, { error: pc.error });
        for (const a of Object.values(pc.value)) if ((await D.query('select 1 from pages where slug=$1 or slug like $2 limit 1', [a, a + '/%'])).rowCount) return send(409, { error: `"${a}" is already the path of one of your custom pages. Pick another path.` });
      }
      const old = await C.getSettings(), next = C.cleanSettings(b, old); await C.saveSettings(next);
      await C.remember('settings', 1, 'Site appearance', old, me.handle); return send(200, next);
    }
    if (e === 'override') {
      if (req.method === 'GET') return send(200, (await C.getSettings()).ov);
      if (req.method !== 'POST') return send(405, { error: 'Method not allowed.' });
      // One change at a time under a row lock: add or replace a rule, remove one, or reset everything on a page.
      if (b.remove) {
        const raw = b.remove, rk = [C.ovPage(raw.p), raw.t, raw.t === 'attr' ? String(raw.a || '') : '', String(raw.f ?? '').trim(), Number.isInteger(raw.n) ? raw.n : ''].join('\u0001');
        const next = await C.updateSettings(cur => ({ ...cur, ov: cur.ov.filter(r => C.ovKey(r) !== rk) })); C.audit(me.handle, 'override-removed', String(raw.f ?? '').slice(0, 120)); return send(200, { ov: next.ov }); }
      if (b.reset) { const pg = C.ovPage(b.reset.p); if (!pg) return send(400, { error: 'Bad page.' });
        const next = await C.updateSettings(cur => ({ ...cur, ov: cur.ov.filter(r => r.p !== pg) })); C.audit(me.handle, 'override-reset', pg); return send(200, { ov: next.ov }); }
      const rule = C.cleanRule(b.rule); if (!rule) return send(400, { error: 'That change is not allowed. Links must start with https://, / or #, and pictures must be https:// links or uploaded files.' });
      const next = await C.updateSettings(cur => ({ ...cur, ov: C.cleanOverrides([...cur.ov.filter(r => C.ovKey(r) !== C.ovKey(rule)), rule]) }));
      C.audit(me.handle, 'override-saved', (rule.a || 'text') + ' on ' + rule.p + ': ' + rule.f.slice(0, 100)); return send(200, { ov: next.ov, rule });
    }
    if (e === 'history') {
      if (req.method === 'GET') { const ent = String(q.entity || ''), rid = parseInt(q.id) || null;
        return send(200, (await D.query('select id,entity,entity_id,label,actor,created_at,data from revisions where entity=$1 and entity_id is not distinct from $2 order by id desc limit 25', [ent,rid])).rows); }
      if (req.method === 'POST' && b.restore) {
        const v = (await D.query('select * from revisions where id=$1', [parseInt(b.restore)])).rows[0]; if (!v) return send(404, { error: 'That saved version was not found.' });
        if (v.entity === 'settings') { const current=await C.getSettings(); await C.remember('settings',1,'Before restore',current,me.handle); await C.saveSettings(v.data); return send(200, { ok:true }); }
        if (v.entity === 'pages') { const current=(await D.query('select * from pages where id=$1',[v.entity_id])).rows[0];if(current)await C.remember('pages',v.entity_id,'Before restore',{slug:current.slug,title:current.title,data:current.data,published:current.published,sort:current.sort},me.handle);await D.query('update pages set slug=$2,title=$3,data=$4,published=$5,sort=$6,updated_at=now(),updated_by=$7 where id=$1', [v.entity_id,v.data.slug,v.data.title,v.data.data,v.data.published,v.data.sort,me.handle]);if(current&&current.slug!==v.data.slug)await syncPageLink(current.slug,false);await syncPageLink(v.data.slug,!!v.data.published); return send(200,{ok:true}); }
        if (v.entity === 'committees') { const current=(await D.query('select * from committees where id=$1',[v.entity_id])).rows[0];if(current)await C.remember('committees',v.entity_id,'Before restore',{...current.data,hidden:current.hidden,sort:current.sort},me.handle);const x=C.cleanCommittee(v.data), slug=x.slug || 'committee';
          await D.query('update committees set slug=$2,ab=$3,name=$4,data=$5,hidden=$6,sort=$7 where id=$1',[v.entity_id,slug,x.ab,x.name,x,v.data.hidden===true,v.data.sort||0]); return send(200,{ok:true}); }
        if (v.entity === 'motions') { const current=(await D.query('select * from motions where id=$1',[v.entity_id])).rows[0];if(current)await C.remember('motions',v.entity_id,'Before restore',current,me.handle);const x=v.data; await D.query('update motions set text=$2,infoslide=$3,cat=$4,format=$5,hidden=$6,sort=$7 where id=$1',[v.entity_id,x.text,x.infoslide||'',x.cat||'',x.format||'BP',!!x.hidden,x.sort||0]); return send(200,{ok:true}); }
        if (v.entity === 'docs' || v.entity === 'training') { const S=E[v.entity], cols=Object.keys(S), x=v.data, current=(await D.query(`select * from ${v.entity} where id=$1`,[v.entity_id])).rows[0];if(current)await C.remember(v.entity,v.entity_id,'Before restore',current,me.handle);
          await D.query(`update ${v.entity} set ${cols.map((c,i)=>`${c}=$${i+2}`).join(',')} where id=$1`,[v.entity_id,...cols.map(c=>val(S[c],x[c]))]); return send(200,{ok:true}); }
        return send(400,{error:'This version cannot be restored here.'});
      }
      return send(405, { error: 'Method not allowed.' });
    }
    if (e === 'pages') {
      if (req.method === 'GET') return send(200,(await D.query('select id,slug,title,data,published,sort,updated_at,updated_by from pages order by sort,id')).rows);
      if (req.method === 'POST' || req.method === 'PUT') {
        const isNew=req.method==='POST', id=isNew?null:parseInt(q.id); if(!isNew&&!id)return send(400,{error:'Missing page.'});
        const old=isNew?null:(await D.query('select * from pages where id=$1',[id])).rows[0]; if(!isNew&&!old)return send(404,{error:'Page not found.'});
        const title=String(b.title||'').trim().slice(0,120), slug=C.pageSlug(b.slug||title), data={description:String(b.data&&b.data.description||'').trim().slice(0,300),blocks:require('../public/assets/blocks').clean(b.data&&b.data.blocks)};
        if(!title||!C.slugOk(slug))return send(400,{error:'Enter a title and a safe page path. Paths use lowercase letters, numbers and dashes.'});
        if(Object.values((await C.getSettings()).paths||{}).includes(slug.split('/')[0]))return send(409,{error:'That path is used by one of the built-in pages. Pick another.'});
        const published=!!b.published,sort=parseInt(b.sort)||0;
        try {
          if(isNew){const r=await D.query('insert into pages(slug,title,data,published,sort,updated_by) values($1,$2,$3,$4,$5,$6) returning id',[slug,title,data,published,sort,me.handle]); await C.remember('pages',r.rows[0].id,title,{slug,title,data,published,sort},me.handle); await syncPageLink(slug,published);return send(200,{id:r.rows[0].id});}
          await C.remember('pages',id,old.title,{slug:old.slug,title:old.title,data:old.data,published:old.published,sort:old.sort},me.handle);
          await D.query('update pages set slug=$2,title=$3,data=$4,published=$5,sort=$6,updated_at=now(),updated_by=$7 where id=$1',[id,slug,title,data,published,sort,me.handle]); if(old.slug!==slug) await syncPageLink(old.slug,false); await syncPageLink(slug,published);return send(200,{ok:true});
        }catch(x){if(x.code==='23505')return send(409,{error:'That page path is already in use.'});throw x;}
      }
      if(req.method==='DELETE'){if(!id)return send(400,{error:'Missing page.'});const gone=(await D.query('select slug from pages where id=$1',[id])).rows[0];await D.query('delete from pages where id=$1',[id]);if(gone)await syncPageLink(gone.slug,false);return send(200,{ok:true});}
      return send(405,{error:'Method not allowed.'});
    }
    if (e === 'committees') {
      if (req.method === 'GET') return send(200,(await D.query('select id,slug,ab,name,data,hidden,sort from committees order by sort,id')).rows.map(r=>({...r.data,id:r.id,slug:r.slug,ab:r.ab,name:r.name,hidden:r.hidden,sort:r.sort})));
      if (req.method === 'POST' || req.method === 'PUT') {
        const isNew=req.method==='POST', id=isNew?null:parseInt(q.id); if(!isNew&&!id)return send(400,{error:'Missing committee.'});
        const old=isNew?null:(await D.query('select * from committees where id=$1',[id])).rows[0];if(!isNew&&!old)return send(404,{error:'Committee not found.'});
        const x=C.cleanCommittee(b), sort=parseInt(b.sort)||0, hidden=!!b.hidden, data={...x,sort,hidden};
        try{if(isNew){const r=await D.query('insert into committees(slug,ab,name,data,hidden,sort) values($1,$2,$3,$4,$5,$6) returning id',[x.slug,x.ab,x.name,data,hidden,sort]);await C.remember('committees',r.rows[0].id,x.name,data,me.handle);return send(200,{id:r.rows[0].id});}
          await C.remember('committees',id,old.name,{...old.data,hidden:old.hidden,sort:old.sort},me.handle);await D.query('update committees set slug=$2,ab=$3,name=$4,data=$5,hidden=$6,sort=$7 where id=$1',[id,x.slug,x.ab,x.name,data,hidden,sort]);return send(200,{ok:true});
        }catch(xerr){if(xerr.code==='23505')return send(409,{error:'That committee path or abbreviation is already in use.'});throw xerr;}
      }
      if(req.method==='DELETE'){if(!id)return send(400,{error:'Missing committee.'});await D.query('delete from committees where id=$1',[id]);return send(200,{ok:true});}
      return send(405,{error:'Method not allowed.'});
    }
    if (e === 'motions') {
      if (req.method === 'GET') return send(200,(await D.query('select * from motions order by sort,id')).rows);
      if (req.method === 'POST' || req.method === 'PUT') {
        const isNew=req.method==='POST', id=isNew?null:parseInt(q.id);if(!isNew&&!id)return send(400,{error:'Missing motion.'});
        const old=isNew?null:(await D.query('select * from motions where id=$1',[id])).rows[0];if(!isNew&&!old)return send(404,{error:'Motion not found.'});
        const x={text:String(b.text||'').trim().slice(0,2000),infoslide:String(b.infoslide||'').slice(0,12000),cat:String(b.cat||'').trim().slice(0,100),format:String(b.format||'BP').slice(0,40),hidden:!!b.hidden,sort:parseInt(b.sort)||0};
        if(!x.text)return send(400,{error:'Enter a motion or debate topic.'});
        if(isNew){const r=await D.query('insert into motions(text,infoslide,cat,format,hidden,sort) values($1,$2,$3,$4,$5,$6) returning id',[x.text,x.infoslide,x.cat,x.format,x.hidden,x.sort]);await C.remember('motions',r.rows[0].id,x.text,x,me.handle);return send(200,{id:r.rows[0].id});}
        await C.remember('motions',id,old.text,old,me.handle);await D.query('update motions set text=$2,infoslide=$3,cat=$4,format=$5,hidden=$6,sort=$7 where id=$1',[id,x.text,x.infoslide,x.cat,x.format,x.hidden,x.sort]);return send(200,{ok:true});
      }
      if(req.method==='DELETE'){if(!id)return send(400,{error:'Missing motion.'});await D.query('delete from motions where id=$1',[id]);return send(200,{ok:true});}
      return send(405,{error:'Method not allowed.'});
    }
    const S = E[e]; if (!S) return send(404, { error: 'Unknown section.' });
    const cols = Object.keys(S);
    if (req.method === 'GET') return send(200, (await D.query(`select * from ${e} order by sort,id`)).rows);
    if (req.method === 'POST') { const vs = cols.map(c => val(S[c], b[c]));
      const { rows: [r] } = await D.query(`insert into ${e}(${cols.join(',')}) values(${cols.map((c, i) => '$' + (i + 1) + (S[c] === 'a' ? '::jsonb' : '')).join(',')}) returning id` , vs);
      if(e==='docs'||e==='training'){const x=Object.fromEntries(cols.map((c,i)=>[c,vs[i]]));await C.remember(e,r.id,x.title||x.track||e,x,me.handle);} return send(200, { id: r.id }); }
    if (!id) return send(400, { error: 'Missing id.' });
    if (req.method === 'PUT') { if(e==='docs'||e==='training'){const old=(await D.query(`select * from ${e} where id=$1`,[id])).rows[0];if(old)await C.remember(e,id,old.title||old.track||e,old,me.handle);}
      await D.query(`update ${e} set ${cols.map((c, i) => `${c}=$${i + 2}${S[c] === 'a' ? '::jsonb' : ''}`).join(',')} where id=$1`, [id, ...cols.map(c => val(S[c], b[c]))]); return send(200, { ok: true }); }
    if (req.method === 'DELETE') { await D.query(`delete from ${e} where id=$1`, [id]); return send(200, { ok: true }); }
    send(405, { error: 'Method not allowed.' });
  } catch (err) { console.error(err); send(500, { error: 'Admin error.' }); }
};
