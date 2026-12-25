'use strict';
/* Chillar: screens and budget maths.
   All data lives in SQLite (Db.java), reached through window.ChillarDb:
     load()      -> JSON {meta, pots, accounts, months, entries}
     apply(json) -> '' or an error; the whole list of changes is one transaction
   Money is whole paise. Days are whole-day numbers since 1970, in local time. */
{
const $=i=>document.getElementById(i), NS='http://www.w3.org/2000/svg', DB=window.ChillarDb;
const esc=t=>String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const rs=p=>{const n=Math.round(p)/100||0;return(n<0?'-':'')+'₹'+Math.abs(n).toLocaleString('en-IN',{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2})};
const plain=p=>String(p/100);
const num=t=>{const s=String(t).replace(/[₹,\s]/g,'');const n=s===''?NaN:Math.round(Number(s)*100);return n>=0&&n<=1e12?n:NaN};
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const byId=(l,id)=>l.find(q=>q.id===id);
const sum=(l,f)=>l.reduce((a,q)=>a+f(q),0);

/* ---------- dates ---------- */
const ser=(y,m,d)=>Date.UTC(y,m,d)/864e5;
const real=()=>{const d=new Date();return ser(d.getFullYear(),d.getMonth(),d.getDate())};
const fmt=(d,o={day:'numeric',month:'short'})=>new Date(d*864e5).toLocaleDateString('en-GB',{...o,timeZone:'UTC'});
const nextReset=(start,rd)=>{const t=new Date(start*864e5),y=t.getUTCFullYear(),m=t.getUTCMonth(),e=ser(y,m,rd);return e>start?e:ser(y,m+1,rd)};
const lastReset=(d,rd)=>{const t=new Date(d*864e5),y=t.getUTCFullYear(),m=t.getUTCMonth(),e=ser(y,m,rd);return e<=d?e:ser(y,m-1,rd)};

/* ---------- data ---------- */
const starter=()=>({meta:{budget:'1600000',reset:'24',hero:'food'},months:[],entries:[],
  pots:[['food','Food',600000,1,'food'],['fuel','Bike petrol',300000,0,'fuel'],['subs','Recharge + Claude',300000,0,'phone'],['misc','Misc',400000,0,'bag']]
    .map(([id,name,amt,daily,icon],pos)=>({id,name,amt,daily,icon,pos,gone:0})),
  accounts:[{id:'spend',name:'Spend',pos:0,gone:0},{id:'savings',name:'Savings',pos:1,gone:0}]});
let G,ready=false,today=real(),day=today,view='home',shown=null,seen=null,undo=null;
const opening={spend:1600000,savings:0};
const KEYS={meta:'k',pots:'id',accounts:'id',entries:'id',months:'start'};
const load=()=>{
  const d=JSON.parse(DB.load());ready=d.months.length>0;
  G=ready?{...d,meta:Object.fromEntries(d.meta.map(m=>[m.k,m.v]))}:starter();
  G.pots.sort((a,b)=>a.pos-b.pos);G.accounts.sort((a,b)=>a.pos-b.pos);G.months.sort((a,b)=>a.start-b.start);
};
// one call = one transaction; afterwards the screen is rebuilt from what the database holds
const write=ops=>{
  if(!ready){ // still setting up: nothing is stored until Start
    for(const o of ops){if(o.t==='meta'){G.meta[o.row.k]=o.row.v;continue}
      const l=G[o.t],i=l.findIndex(q=>q[KEYS[o.t]]===o.row[KEYS[o.t]]);if(i<0)l.push(o.row);else l[i]=o.row}
    return true}
  const err=DB.apply(JSON.stringify(ops));if(err){toast('Could not save: '+err);return false}
  load();return true;
};
const meta=(k,v)=>({t:'meta',row:{k,v:String(v)}});
const month=()=>G.months[G.months.length-1];
const pots=()=>G.pots.filter(p=>!p.gone), accounts=()=>G.accounts.filter(a=>!a.gone);
const balance=(id,l=G.entries)=>sum(l,e=>(e.dst===id?e.amt:0)-(e.src===id?e.amt:0));
const spent=(m,upto=1e9)=>sum(G.entries,e=>e.kind==='spend'&&e.day>=m.start&&e.day<m.end&&e.day<=upto?e.amt:0);

// budget resets by opening the next month; accounts are never touched
const roll=()=>{
  if(!ready)return false;const add=[];let m=month();
  while(m.end<=today){m={start:m.end,end:nextReset(m.end,+G.meta.reset),budget:+G.meta.budget};add.push({t:'months',row:m})}
  return add.length>0&&write(add);
};

/* limit = what was left this morning / days left, today included */
const calc=(p,d=day,l=G.entries)=>{
  const m=month();let before=0,now=0;
  for(const e of l)if(e.kind==='spend'&&e.pot===p.id&&e.day>=m.start&&e.day<m.end){if(e.day<d)before+=e.amt;else if(e.day===d)now+=e.amt}
  const days=m.end-d,morning=p.amt-before,rest=morning-now,limit=days>0?Math.max(0,morning/days):0;
  return{today:now,rest,limit,left:limit-now,days,tomorrow:days>1?Math.max(0,rest/(days-1)):null};
};

/* ---------- shapes ---------- */
const ICON={food:'M3 11H21C21 16 17 20 12 20C7 20 3 16 3 11Z M8 8C7 6 9 5 8 3 M13 8C12 6 14 5 13 3',fuel:'M4 21V4H13V21Z M6 7H11V11H6Z M13 12H16V17C16 19 20 19 20 17V9L16 6',phone:'M7 2H17V22H7Z M10 19H14',bag:'M5 8H19L20 21H4Z M9 8C9 2 15 2 15 8',home:'M4 11L12 4L20 11V20H4Z',log:'M4 6H20 M4 12H20 M4 18H14',plan:'M4 7H20 M4 17H20 M9 3V11 M15 13V21',wallet:'M3 7H21V20H3Z M3 7L16 3V7 M15 13.5H21',plus:'M12 4V20 M4 12H20',prev:'M15 5L8 12L15 19',next:'M9 5L16 12L9 19'};
const icon=k=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]||ICON.bag}"/></svg>`;
const star=Array.from({length:28},(_,i)=>{const a=i*Math.PI/14,q=i%2?37:50;return(50+q*Math.cos(a)).toFixed(1)+','+(50+q*Math.sin(a)).toFixed(1)}).join(' ');
const burst=(a,b)=>`<div class="burst"><svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="${star}"/></svg>${a}<small>${b}</small></div>`;
const bar=(part,over)=>`<span class="bar${over?' over':''}"><i style="width:${Math.min(100,Math.max(0,part*100))}%"></i></span>`;
const head=(a,b,side='')=>`<div class="row sp head"><h2><span>${a}</span>${b}</h2>${side}</div>`;
const arrows=(act,back,fwd,what)=>`<div class="arr"><button data-act="${act}" data-id="-1" data-k="paper" aria-label="Previous ${what}" ${back?'':'disabled'}>${icon('prev')}</button><button data-act="${act}" data-id="1" data-k="paper" aria-label="Next ${what}" ${fwd?'':'disabled'}>${icon('next')}</button></div>`;

/* ---------- screens ---------- */
const hero=()=>{const d=pots().filter(p=>p.daily);return byId(d,G.meta.hero)||d[0]};
const potRow=p=>{const c=calc(p);return`<button class="pot" data-act="spend" data-id="${esc(p.id)}">${icon(p.icon)}<b>${esc(p.name)}<br><small>${p.daily?rs(c.limit)+' a day':'of '+rs(p.amt)}</small></b><span style="text-align:right">${c.rest<0?rs(-c.rest)+' over':rs(c.rest)}${p.daily?`<br><small>of ${rs(p.amt)}</small>`:''}</span>${bar(p.amt?(p.amt-c.rest)/p.amt:0,c.rest<0)}</button>`};
const V={
home(){
  const m=month(),p=hero(),now=day===today,left=m.end-day,used=spent(m,day),rest=m.budget-used;
  let h=head(now?'Today':fmt(day,{weekday:'long'}),fmt(day),arrows('day',day>m.start,left>1,'day'))+(now?'':'<button class="now" data-act="now" data-k="ink">Back to today</button>')+
  `<div class="cols"><div><div class="month" id="month" data-k="paper"><p>${rest<0?'Over budget this month':'Left this month'}</p><b>${rs(Math.abs(rest))}</b> <small>of ${rs(m.budget)}</small>${bar(m.budget?used/m.budget:0,rest<0)}</div>`;
  if(p){const c=calc(p),over=c.left<-.4,d=pots().filter(q=>q.daily),df=c.tomorrow===null?0:Math.round(c.tomorrow)-Math.round(c.limit),t=rs(Math.abs(c.left));
    if(d.length>1)h+=`<div class="row tabs">${d.map(q=>`<button data-act="hero" data-id="${esc(q.id)}" aria-pressed="${q===p}" data-k="${q===p?'ink':'paper'}">${esc(q.name)}</button>`).join('')}</div>`;
    h+=`<div class="hero" id="hero" data-k="yel">${burst(left,left===1?'day left':'days left')}<p>${esc(p.name)} ${over?'over':'left'}${now?' today':''}${over?' by':''}</p><div class="big${t.length>7?' long':''}">${t}</div>${bar(c.limit?c.today/c.limit:c.today?1:0,over)}<p>${rs(c.today)} of ${rs(c.limit)} spent</p>
    <p class="tm" style="margin-top:8px">${c.tomorrow===null?(c.rest<0?rs(-c.rest)+' over':rs(c.rest)+' left')+' this month':`${now?'Tomorrow':'Next day'} ${rs(c.tomorrow)}${df?` <small>${df>0?'+':'-'}${rs(Math.abs(df))}</small>`:''}`}</p></div>
    <div class="dark" data-k="dark"><div class="row sp"><span>Daily spend</span><p id="read"></p></div><svg id="chart" role="img" aria-label="Daily ${esc(p.name)} spending against the daily limit"></svg></div>`}
  return h+'</div><div><h3>Pots</h3>'+pots().map(potRow).join('')+'</div></div>'},
money(){
  const l=accounts(),k=['yel','dark'];
  return head('All accounts',rs(sum(l,a=>balance(a.id))))+l.map((a,i)=>{const b=balance(a.id);return`<div class="acct" data-k="${k[i]||'paper'}"><button class="nm" data-act="acct" data-id="${esc(a.id)}">${esc(a.name)}</button><b>${rs(b)}</b><div class="row"><button data-act="add" data-id="${esc(a.id)}" data-k="paper" style="color:var(--ink)">Add</button>${l.length>1?`<button data-act="move" data-id="${esc(a.id)}" data-k="paper" style="color:var(--ink)">Transfer</button>`:''}</div></div>`}).join('')+
  '<button class="wide" data-act="acct" data-k="paper">New account</button>'},
log(){
  const i=shown===null?G.months.length-1:shown,m=G.months[i],l=G.entries.filter(e=>e.day>=m.start&&e.day<m.end).sort((a,b)=>b.day-a.day||b.made-a.made),nm=(t,id)=>esc(byId(G[t],id)?.name||'');
  let h=head(`${fmt(m.start)} to ${fmt(m.end-1)}`,rs(spent(m))+' spent',G.months.length>1?arrows('month',i>0,i<G.months.length-1,'month'):''),d;
  if(!l.length)return h+'<p style="padding:6px">Nothing here yet</p>';
  for(const e of l){if(e.day!==d){d=e.day;h+=`<p class="day">${fmt(d,{weekday:'short',day:'numeric',month:'short'})}</p>`}
    const what=e.kind==='spend'?nm('pots',e.pot):e.kind==='add'?'Added to '+nm('accounts',e.dst):nm('accounts',e.src)+' to '+nm('accounts',e.dst);
    const sub=[e.note?what:'',e.kind==='spend'&&e.src!=='spend'?nm('accounts',e.src):''].filter(Boolean).join(', ');
    h+=`<div class="tx"><button data-act="edit" data-id="${esc(e.id)}"><b>${esc(e.note)||what}${sub?`<small>${sub}</small>`:''}</b><span>${e.kind==='add'?'+':''}${rs(e.amt)}</span></button><button class="del" data-act="del" data-id="${esc(e.id)}" aria-label="Delete">×</button></div>`}
  return h},
plan(){
  const m=month(),fld=(id,l,v,mode='decimal')=>`<label class="fld" data-k="fill"><small>${l}</small><input id="${id}" inputmode="${mode}" autocomplete="off" value="${v}"></label>`;
  return head(ready?`${fmt(m.start)} to ${fmt(m.end-1)}`:'Set up your',ready?'Plan':'budget')+
  `<div class="two">${fld('budget','Monthly budget',plain(+G.meta.budget))}${fld('reset','Resets on day',G.meta.reset,'numeric')}</div>`+
  (ready?'':`<h3>Money you have now</h3><div class="two">${G.accounts.map(a=>fld('o-'+a.id,a.name+' account',plain(opening[a.id]))).join('')}</div><h3>Pots</h3>`)+
  `<div class="asg" id="asg"></div>`+pots().map(p=>`<div class="pe" data-k="fill"><div class="row"><input type="text" id="n-${esc(p.id)}" data-f="name" data-id="${esc(p.id)}" maxlength="24" aria-label="Pot name" value="${esc(p.name)}"><input type="text" class="am" id="a-${esc(p.id)}" data-f="amt" data-id="${esc(p.id)}" inputmode="decimal" aria-label="Amount for ${esc(p.name)}" value="${plain(p.amt)}"></div>
  <div class="row sp"><label><input type="checkbox" id="d-${esc(p.id)}" data-act="daily" data-id="${esc(p.id)}" ${p.daily?'checked':''}>Split by day</label>${pots().length>1?`<button data-act="delpot" data-id="${esc(p.id)}">Remove</button>`:''}</div></div>`).join('')+
  '<button class="wide" data-act="addpot" data-k="paper">Add pot</button>'+
  (ready?'<div class="row foot"><button data-act="backup" data-k="paper">Save backup</button><button data-act="restore" data-k="paper">Restore</button></div>'
    :'<button class="wide" data-act="start" data-k="yel" style="min-height:54px;font-size:20px;margin-top:10px">Start</button><button class="wide" data-act="restore" style="margin-top:6px">Restore a backup</button>')}
};
const assign=()=>{const e=$('asg');if(!e)return;const d=+G.meta.budget-sum(pots(),p=>p.amt);e.hidden=d===0;e.textContent=d>0?rs(d)+' unassigned':rs(-d)+' over budget';e.dataset.k=d<0?'red':'yel'};

const ro=new ResizeObserver(()=>chart());
function chart(){
  const v=$('chart'),p=hero();if(!v||!p)return;const w=v.clientWidth,H=v.clientHeight||170,m=month(),n=m.end-m.start,now=day-m.start;if(!w)return;
  const a=[];for(let i=0;i<=Math.min(now,n-1);i++)a.push(calc(p,m.start+i));
  const fut=a[a.length-1].tomorrow,top=Math.max(...a.map(c=>Math.max(c.limit,c.today)),100)*1.12;
  const L=46,B=26,bw=(w-L-4)/n,x=i=>L+i*bw,y=q=>H-B-(q/top)*(H-B-8);
  v.replaceChildren();v.setAttribute('viewBox',`0 0 ${w} ${H}`);
  const add=(tag,o)=>{const e=document.createElementNS(NS,tag);for(const k in o)e.setAttribute(k,o[k]);v.append(e);return e};
  add('defs',{}).innerHTML='<pattern id="hat" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 0H5" stroke="#fff" stroke-width="2"/></pattern>';
  const txt=(t,X,Y,an='start')=>{add('text',{x:X,y:Y,fill:'#c9c9c9','font-size':13,'text-anchor':an}).textContent=t};
  const pow=10**Math.floor(Math.log10(top)),tick=[5,2,1].map(k=>k*pow).find(k=>k<=top);
  txt(rs(tick),0,y(tick)+4);txt('₹0',0,y(0)+4);add('path',{d:`M${L} ${y(0)}H${w-2}`,stroke:'#8a8a8a'});
  a.forEach((c,i)=>{if(c.today>0){const over=c.today>c.limit+.4,k=Math.max(2,y(0)-y(c.today)),b=Math.max(3,bw-3),q=Math.min(3,k/2);add('path',{d:`M${x(i)+1.5} ${y(0)}v${q-k}q0 ${-q} ${q} ${-q}h${b-2*q}q${q} 0 ${q} ${q}v${k-q}Z`,fill:over?'#ff4b1f':'url(#hat)',stroke:over?'#ff4b1f':'#fff','stroke-width':1.2})}});
  const pts=a.map((c,i)=>[x(i)+bw/2,y(c.limit)]),pl=(q,o)=>add('polyline',{points:q.join(' '),fill:'none',stroke:'#f1f52a','stroke-linejoin':'round',...o});
  if(pts.length>1)pl(pts,{'stroke-width':2.8});
  const e=pts[pts.length-1];if(fut!==null)pl([e,[x(now+1)+bw/2,y(fut)],[w-4,y(fut)]],{'stroke-width':1.6,'stroke-dasharray':'5 6'});
  add('circle',{cx:e[0],cy:e[1],r:6,fill:'#f1f52a'});
  txt(fmt(m.start),L,H-5);txt(fmt(m.start+Math.floor(n/2)),x(n/2),H-5,'middle');txt(fmt(m.end-1),w-2,H-5,'end');
  const read=i=>$('read').textContent=`${fmt(m.start+i)}  ${rs(a[i].today)} of ${rs(a[i].limit)}`;
  read(seen===null||seen>=a.length?a.length-1:seen);
  v.onpointermove=v.onpointerdown=ev=>{seen=Math.max(0,Math.min(a.length-1,Math.floor((ev.clientX-v.getBoundingClientRect().left-L)/bw)));read(seen)};
}
function render(){
  $('app').classList.toggle('wide',ready&&view==='home');$('nav').hidden=!ready;
  $('view').innerHTML=ready?V[view]():V.plan();
  $('nav').innerHTML=[['home','Home','home'],['money','Accounts','wallet'],['','Spend','plus'],['log','Log','log'],['plan','Plan','plan']].map(([k,t,i])=>k?`<button id="nav-${k}" data-act="go" data-id="${k}" ${view===k?'aria-current="page" data-k="ink"':''}>${icon(i)}${t}</button>`:`<button id="add" data-act="spend" data-k="yel">${icon(i)}${t}</button>`).join('');
  assign();if($('chart')){chart();ro.disconnect();ro.observe($('chart'))}
}
let tt;
const toast=(m,back)=>{undo=back||null;$('toast').firstElementChild.textContent=m;$('toast').lastElementChild.hidden=!back;$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,6000)};
$('toast').lastElementChild.onclick=()=>{if(undo)write(undo);undo=null;$('toast').hidden=true;render()};

/* ---------- the sheet: spend, add, move, account, restore ---------- */
let mode,edit=null;
const FIELDS={spend:['amt','pot','src','note'],add:['amt','dst','note'],move:['amt','src','dst','note'],acct:['name'],newacct:['name','amt'],restore:[]};
const pick=k=>document.querySelector(`#p-${k} input:checked`)?.value;
const chips=(k,l,sel)=>{$('p-'+k).innerHTML=l.map(q=>`<label><input type="radio" name="${k}" value="${esc(q.id)}" ${q.id===sel?'checked':''}>${esc(q.name)}</label>`).join('')};
const mark=()=>{document.querySelectorAll('.picks label').forEach(l=>l.dataset.k=l.firstElementChild.checked?'yel':'paper');preview()};
const draft=()=>{const old=edit&&byId(G.entries,edit);return{id:edit||newId(),kind:mode,amt:num($('amt').value),src:mode==='add'?null:pick('src'),dst:mode==='spend'?null:pick('dst'),pot:mode==='spend'?pick('pot'):null,note:$('note').value.trim(),day:old?old.day:Math.min(day,today),made:old?old.made:Date.now()}};
const problem=e=>{
  if(!(e.amt>0))return'Enter an amount';
  if(e.kind==='move'){if(e.src===e.dst)return'Pick two different accounts';
    const b=balance(e.src,G.entries.filter(q=>q.id!==e.id));if(e.amt>b)return`Only ${rs(Math.max(0,b))} in ${byId(G.accounts,e.src).name}`}
  return''};
const preview=()=>{
  $('pv').textContent='';if(!['spend','add','move'].includes(mode))return;const e=draft();if(!(e.amt>0))return;
  const bad=problem(e);if(bad){$('pv').textContent=bad;return}
  const l=G.entries.filter(q=>q.id!==e.id).concat(e);
  if(mode!=='spend'){$('pv').textContent=[e.src,e.dst].filter(Boolean).map(id=>`${byId(G.accounts,id).name} ${rs(balance(id,l))}`).join(', ');return}
  const p=byId(G.pots,e.pot),m=month();if(e.day<m.start)return;const c=calc(p,e.day,l);
  $('pv').textContent=!p.daily?(c.rest<0?rs(-c.rest)+' over':rs(c.rest)+' left'):(c.left<-.4?rs(-c.left)+' over':rs(c.left)+' left')+(c.tomorrow===null?'':`, then ${rs(c.tomorrow)} a day`)};
const sheet=(m,o={})=>{
  mode=m;edit=o.id||null;$('toast').hidden=true;
  const a=accounts(),keep=(l,all,id)=>id&&!byId(l,id)?l.concat(byId(all,id)):l,first=id=>(a.find(q=>q.id!==id)||a[0]).id;
  for(const f of['name','amt','pot','src','dst','note'])$('f-'+f).hidden=!FIELDS[m].includes(f);
  $('dt').innerHTML={spend:'Spend',add:'Add money',move:'Transfer',acct:'Account',newacct:'New account',restore:'Restore'}[m]+(m==='spend'?` <small>${fmt(o.day??Math.min(day,today))}</small>`:'');
  $('amtl').textContent=m==='newacct'?'Money in it now':'Amount';
  $('amt').value=o.amt?plain(o.amt):'';$('note').value=o.note||'';$('name').value=o.name||'';
  $('msg').hidden=m!=='restore';$('msg').textContent=m==='restore'?'This replaces everything in the app with the backup you choose.':'';
  if(m==='spend')chips('pot',keep(pots(),G.pots,o.pot),o.pot||(hero()||pots()[0]).id);
  const src=o.src||(byId(a,'spend')||a[0]).id;
  if(m==='spend'||m==='move')chips('src',keep(a,G.accounts,o.src),src);
  if(m==='add'||m==='move')chips('dst',keep(a,G.accounts,o.dst),o.dst||(m==='move'?first(src):src));
  $('save').textContent=m==='restore'?'Choose file':'Save';
  $('drop').hidden=!(m==='acct'&&a.length>1&&balance(edit)===0);
  if(!$('dlg').open)$('dlg').showModal();mark();
  const f=FIELDS[m][0];if(f&&!edit)$(f).focus()};
$('form').onchange=mark;$('amt').oninput=preview;
$('close').onclick=()=>$('dlg').close();$('dlg').onclick=e=>{if(e.target===$('dlg'))$('dlg').close()};
$('form').onsubmit=e=>{e.preventDefault();
  const done=ops=>{if(write(ops)){$('dlg').close();render()}};
  if(mode==='restore'){$('dlg').close();DB.restore();return}
  if(mode==='acct'||mode==='newacct'){
    const name=$('name').value.trim();if(!name){$('pv').textContent='Enter a name';$('name').focus();return}
    if(mode==='acct')return done([{t:'accounts',row:{...byId(G.accounts,edit),name}}]);
    const id=newId(),amt=$('amt').value.trim()?num($('amt').value):0;if(!(amt>=0)){$('pv').textContent='Check the amount';return}
    return done([{t:'accounts',row:{id,name,pos:G.accounts.length,gone:0}},...(amt?[{t:'entries',row:{id:newId(),kind:'add',amt,src:null,dst:id,pot:null,note:'Opening balance',day:today,made:Date.now()}}]:[])])}
  tick();const q=draft(),bad=problem(q);if(bad){$('pv').textContent=bad;$('amt').focus();return}
  const p=q.pot&&byId(G.pots,q.pot);
  done([{t:'entries',row:q},...(p&&p.daily&&!edit?[meta('hero',p.id)]:[])]);
};
$('drop').onclick=()=>{const a=byId(G.accounts,edit);if(write([{t:'accounts',row:{...a,gone:1}}])){$('dlg').close();render();toast(a.name+' removed',[{t:'accounts',row:a}])}};

/* ---------- actions ---------- */
const ACT={
  go(id){view=id;shown=null;render();scrollTo(0,0)},
  day(id){day+=+id;seen=null;render();document.querySelector(`[data-act=day][data-id="${id}"]`)?.focus()},
  month(id){shown=(shown===null?G.months.length-1:shown)+ +id;render()},
  now(){day=today;seen=null;render()},
  hero(id){seen=null;write([meta('hero',id)]);render()},
  spend(id){sheet('spend',{pot:id})},add(id){sheet('add',{dst:id})},move(id){sheet('move',{src:id})},
  acct(id){const a=id&&byId(G.accounts,id);sheet(a?'acct':'newacct',a||{})},
  edit(id){const e=byId(G.entries,id);sheet(e.kind,e)},
  del(id){const e=byId(G.entries,id);if(write([{t:'entries',del:id}])){render();toast('Deleted',[{t:'entries',row:e}])}},
  daily(id){const p=byId(G.pots,id);write([{t:'pots',row:{...p,daily:p.daily?0:1}}]);render();$('d-'+id)?.focus()},
  delpot(id){const p=byId(G.pots,id);if(write([{t:'pots',row:{...p,gone:1}}])){render();toast(p.name+' removed',[{t:'pots',row:p}])}},
  addpot(){const id=newId();if(write([{t:'pots',row:{id,name:'New pot',amt:0,daily:0,icon:'bag',pos:G.pots.length,gone:0}}])){render();$('n-'+id).select()}},
  start(){
    const reset=+G.meta.reset,start=lastReset(today,reset),ops=[...Object.entries(G.meta).map(([k,v])=>meta(k,v)),
      ...pots().map((row,pos)=>({t:'pots',row:{...row,pos}})),...G.accounts.map(row=>({t:'accounts',row})),
      {t:'months',row:{start,end:nextReset(start,reset),budget:+G.meta.budget}},
      ...G.accounts.filter(a=>opening[a.id]>0).map((a,i)=>({t:'entries',row:{id:newId()+i,kind:'add',amt:opening[a.id],src:null,dst:a.id,pot:null,note:'Opening balance',day:today,made:Date.now()+i}}))];
    ready=true;if(write(ops)){view='home';day=today;render();scrollTo(0,0)}else ready=false},
  backup(){DB.backup('chillar-'+fmt(today,{year:'numeric',month:'short',day:'numeric'}).replace(/ /g,'-')+'.json')},
  restore(){sheet('restore')}
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)ACT[b.dataset.act](b.dataset.id)});
$('view').addEventListener('input',e=>{const t=e.target,p=t.dataset.f&&byId(G.pots,t.dataset.id),n=num(t.value),ops=[];
  if(p){if(t.dataset.f==='name'){if(t.value.trim())ops.push({t:'pots',row:{...p,name:t.value.trim()}})}else if(n>=0)ops.push({t:'pots',row:{...p,amt:n}})}
  else if(t.id==='budget'&&n>=0){ops.push(meta('budget',n));if(ready)ops.push({t:'months',row:{...month(),budget:n}})}
  else if(t.id==='reset'){const d=Math.floor(n/100);if(d>=1&&d<=28)ops.push(meta('reset',d))}
  else if(t.id.startsWith('o-')&&n>=0)opening[t.id.slice(2)]=n;
  if(ops.length)write(ops);assign()});
// leaving a field shows the value that was really kept
$('view').addEventListener('change',e=>{const t=e.target,p=t.dataset.f&&byId(G.pots,t.dataset.id);
  if(p)t.value=t.dataset.f==='amt'?plain(p.amt):p.name;else if(t.id==='budget')t.value=plain(+G.meta.budget);else if(t.id==='reset')t.value=G.meta.reset;else if(t.id.startsWith('o-'))t.value=plain(opening[t.id.slice(2)])});

/* ---------- called by the Android side ---------- */
const tick=()=>{const n=real();if(n!==today){if(day===today||(ready&&n>=month().end))day=n;today=n}
  const fresh=roll();if(ready)day=Math.max(month().start,Math.min(day,month().end-1));return fresh};
const welcome=f=>{if(f)toast('New month. Budget is back to '+rs(+G.meta.budget))};
window.onShow=()=>{const was=today,f=tick();if((f||was!==today)&&!$('dlg').open)render();welcome(f)};
window.onBack=()=>{if($('dlg').open){$('dlg').close();return true}if(ready&&view!=='home'){ACT.go('home');return true}return false};
window.onBackup=m=>toast(m);
window.onRestored=err=>{if(err){toast(err);return}load();view='home';day=today=real();shown=null;tick();render();toast('Backup restored')};
setInterval(()=>{if(real()!==today)window.onShow()},30000);

load();const f0=tick();render();welcome(f0);
}
