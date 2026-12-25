/* PCUBE 창작 작업대 — 아이패드용. 문항은 이 페이지에 없다. 로그인하면 DB(Supabase)에서 읽는다.
   보낸 요청은 상대의 앱 '받은 요청'에 쌓이고, 상대가 보고 맡긴 것만 Claude 가 작업한다. */
'use strict';
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ST=['아이디어 검토','형식 검토','추가 검토','완료'],stage=s=>ST.includes(s)?s:s==='확정'?'완료':ST[0];
const store={get(k){try{return localStorage.getItem('pcube.'+k)||''}catch(e){return ''}},set(k,v){try{v?localStorage.setItem('pcube.'+k,v):localStorage.removeItem('pcube.'+k)}catch(e){}}};
const A={url:'',key:'',tok:'',until:0,uid:'',name:'',docs:new Map(),seq:0,ready:false,sel:'',sub:'',off:false,rec:true,stt:'전체',sol:false,pen:false,lines:[],draft:{},y:0,was:'',err:'',busy:false};
let tt;const toast=t=>{const e=$('toast');e.textContent=t;e.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>e.classList.remove('on'),2600)};

/* ----- 통신 ----- */
const setup=()=>{const h=new URLSearchParams(location.hash.slice(1));A.url=(h.get('u')||store.get('u')).replace(/\/$/,'');A.key=h.get('k')||store.get('k');if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(A.url)&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(A.url))A.url='';if(A.url&&A.key){store.set('u',A.url);store.set('k',A.key)}};
async function http(path,body,auth=true){
  const h={apikey:A.key,'Content-Type':'application/json'};if(auth)h.Authorization='Bearer '+await access();
  let r;try{r=await fetch(A.url+path,{method:body?'POST':'GET',headers:h,body:body?JSON.stringify(body):undefined,cache:'no-store'})}catch(e){throw Object.assign(new Error('인터넷에 연결되지 않았습니다'),{net:1})}
  const j=await r.json().catch(()=>({}));if(r.ok)return j;
  const m=String(j.error_code||j.code||'')+' '+String(j.msg||j.message||j.error_description||'');
  throw Object.assign(new Error(r.status>=500||r.status===429?'DB가 잠시 답하지 않습니다':m),{net:r.status>=500||r.status===429,code:r.status})}
let ref=null;
async function access(){
  if(A.tok&&Date.now()<A.until-60000)return A.tok;
  ref=ref||http('/auth/v1/token?grant_type=refresh_token',{refresh_token:store.get('r')},false).then(keep).finally(()=>ref=null);
  try{await ref}catch(e){if(!e.net){store.set('r','');A.ready=false;A.tok='';draw()}throw e}return A.tok}
function keep(r){A.tok=r.access_token;A.until=Date.now()+(r.expires_in||3600)*1000;A.uid=r.user.id;store.set('r',r.refresh_token)}
const key=(k,i)=>k+'|'+i;
async function pull(){ // 바뀐 것만 받는다. 바뀐 것이 있으면 true
  let n=0;for(;;){const L=await http(`/rest/v1/pcube_docs?select=*&seq=gt.${A.seq}&order=seq.asc&limit=60`);for(const d of L){A.docs.set(key(d.kind,d.id),d);A.seq=d.seq;n++}if(L.length<60)return n>0}}
async function edit(kind,id,fn,fresh){ // 읽은 것을 고쳐 올린다. 그사이 바뀌었으면 새것에 다시 고친다
  for(let i=0;i<5;i++){const d=A.docs.get(key(kind,id)),b=fn(d?structuredClone(d.body):fresh);
    const r=await http('/rest/v1/rpc/pcube_put',{p_kind:kind,p_id:id,p_expect:d?d.rev:0,p_body:b});
    if(r.ok){A.docs.set(key(kind,id),{kind,id,rev:r.rev,seq:r.seq,body:b,by_name:A.name,at:new Date().toISOString()});return}
    A.docs.set(key(kind,id),r.doc)}
  throw new Error('다른 사람이 계속 고치는 중입니다. 잠시 뒤 다시 해 주세요')}

/* ----- 문항 ----- */
const cache=new WeakMap();
function item(d){if(cache.has(d))return cache.get(d);let x=null;try{const [s,f,n]=d.id.split('/'),q=JSON.parse(d.body.파일[n+'.json']);x={key:d.id,id:q.id,과목:s,폴더:f,번호:+n,제목:q.제목||'',배점:q.배점,정답:q.정답,버전:q.버전,상태:stage(q.상태),원:(q.변형||{}).원문항||'',쪽:d.body.쪽||{},누가:d.by_name,때:Date.parse(d.at)}}catch(e){}cache.set(d,x);return x}
const items=()=>[...A.docs.values()].filter(d=>d.kind==='문항').map(item).filter(Boolean).sort((a,b)=>a.key.localeCompare(b.key,'ko',{numeric:true}));
const off=x=>{const d=A.docs.get(key('뺌',x.id));return !!(d&&d.body.뺌)},short=x=>`${x.과목==='통합과학'?'':x.과목+' '}${x.폴더} ${x.번호}번`;
const tids=new Map();async function tid(id){if(!tids.has(id)){const h=await crypto.subtle.digest('SHA-1',new TextEncoder().encode(id));tids.set(id,'i-'+[...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,14))}return tids.get(id)}
const talk=x=>{for(const d of A.docs.values())if(d.kind==='대화'&&d.body.문항===x.id)return d;return null};
const when=x=>Math.max(...[talk(x)&&Date.parse(talk(x).at),x.때].filter(Boolean));
const ago=t=>{const m=Math.max(0,Math.floor((Date.now()-t)/60000));return m<1?'방금':m<60?m+'분 전':m<1440?Math.floor(m/60)+'시간 전':Math.floor(m/1440)+'일 전'};
const now=()=>{const p=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short'}).format(new Date());return p};
const pend=x=>{const d=talk(x);if(!d)return 0;const M=d.body.메시지,did=new Set(M.flatMap(m=>m.요청답||[]));return M.filter(m=>m.요청&&!did.has(m.요청)).length};

/* ----- 화면 ----- */
function draw(){const y=scrollY;document.title=A.sel&&cur()?short(cur())+' · PCUBE':'PCUBE 창작 작업대';
  $('app').innerHTML=!A.ready?login():cur()?detail(cur()):list();if(cur())mount();else if(A.ready)scrollTo(0,A.back?A.y:y);A.back=false}
const cur=()=>A.ready&&A.sel?items().find(x=>x.id===A.sel):null;
const login=()=>store.get('r')&&A.url&&!A.err?'<p class="wait">문항을 불러오는 중…</p>':`<form class="login" id="lg"><h1 style="font-size:24px;margin:0">PCUBE 창작 작업대</h1>
  ${A.url&&A.key?'':`<p class="bad">받은 주소 전체로 다시 들어오시거나, 아래에 적어 주세요.</p><label for="lu">프로젝트 주소</label><input id="lu" inputmode="url" autocapitalize="off" placeholder="https://….supabase.co"><label for="lk">공개용 키</label><input id="lk" autocapitalize="off">`}
  <label for="le">이메일</label><input id="le" type="email" autocomplete="username" autocapitalize="off" required><label for="lp">비밀번호</label><input id="lp" type="password" autocomplete="current-password" required>
  <button class="k">로그인</button><p class="bad" id="lx" role="alert">${esc(A.err)}</p></form>`;
const pills=(a,L,c)=>L.map(([v,t])=>`<button class="pill" aria-pressed="${v===c}" data-a="${a}" data-v="${esc(v)}">${esc(t)}</button>`).join('');
function tree(L){const has=new Set(L.map(x=>x.id)),o=[],s=new Set(),put=(x,d)=>{if(s.has(x.id))return;s.add(x.id);o.push([x,d]);L.filter(y=>y.원===x.id).forEach(y=>put(y,d+1))};L.filter(x=>!has.has(x.원)).forEach(x=>put(x,0));L.forEach(x=>put(x,0));return o}
function list(){
  const I=items(),S=[...new Set(I.map(x=>x.과목))].sort((a,b)=>(b==='통합과학')-(a==='통합과학'));if(!S.includes(A.sub))A.sub=S[0]||'';
  const B=I.filter(x=>x.과목===A.sub&&off(x)===A.off),L=A.rec?I.map(x=>[x,when(x)]).filter(p=>Date.now()-p[1]<7*864e5).sort((a,b)=>b[1]-a[1]).slice(0,80).map(p=>[p[0],0]):tree(B.filter(x=>A.stt==='전체'||x.상태===A.stt));
  return `<header><div class="row">${pills('sub',[['','최근 7일'],...S.map(s=>[s,s])],A.rec?'':A.sub)}<span class="g"></span><span class="f">${esc(A.name)}</span><button class="o" data-a="out">로그아웃</button></div>
    ${A.rec?'':`<div class="row" style="margin-top:8px">${pills('off',[['','작업대 '+I.filter(x=>x.과목===A.sub&&!off(x)).length],['1','빼 둔 문항 '+I.filter(x=>x.과목===A.sub&&off(x)).length]],A.off?'1':'')}<select id="fs" aria-label="단계">${['전체',...ST].map(s=>`<option value="${s}" ${s===A.stt?'selected':''}>${s==='전체'?'모든 단계':s} (${B.filter(x=>s==='전체'||x.상태===s).length})</option>`).join('')}</select></div>`}</header>
   <main class="list">${A.net?`<p class="bad">${esc(A.net)}</p>`:''}${L.map(([x,d])=>{const p=pend(x);return `<button class="it${x.id===A.was?' was':''}" style="padding-left:${8+d*22}px" data-a="open" data-v="${esc(x.id)}"><b>${d?'↳ ':''}${esc(short(x))}</b> ${esc(x.제목)}<br><span class="f"><span class="chip">${esc(x.상태)}</span> ${A.rec&&off(x)?'<span class="chip">빼 둔 문항</span> ':''}${p?`<span class="chip">요청 ${p}개 기다리는 중</span> `:''}${esc(x.배점)}점 · ${ago(when(x))}</span></button>`}).join('')||'<p class="wait">문항이 없습니다.</p>'}</main>`}
const inl=s=>esc(s).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'$1');
function md(t){let h='',l='';for(const s of String(t||'').split('```pcube')[0].split('\n')){const m=/^\s*([-*]|\d+\.)\s+(.*)/.exec(s),k=m?(/\d/.test(m[1])?'ol':'ul'):'';if(k!==l){h+=(l?`</${l}>`:'')+(k?`<${k}>`:'');l=k}if(m)h+=`<li>${inl(m[2])}</li>`;else if(/^#+\s/.test(s))h+=`<h4>${inl(s.replace(/^#+\s*/,''))}</h4>`;else if(s.trim())h+=`<p>${inl(s)}</p>`}return h+(l?`</${l}>`:'')}
function msgs(x){
  const d=talk(x),M=d?d.body.메시지:[],did=new Map(M.flatMap(m=>(m.요청답||[]).map(r=>[r,m])));
  return M.map(m=>{if(m.누구==='나'){const me=m.이름===A.name,a=m.요청&&did.get(m.요청);
      return `<div class="${me?'me':'ot'}"><span class="f">${me?'나':esc(m.이름||"상대")}${m.요청?' · 요청':m.의견?' · 의견':''}</span>\n${esc(m.글)}${m.표시?'\n<span class="f">문항에 표시함</span>':''}</div>${m.요청&&me?`<p class="f" style="text-align:right;margin:-6px 0 12px">${a?a.의견?'하지 않기로 함':'맡김':'기다리는 중'}</p>`:''}`}
    return `<div class="ai">${md(m.글)}${(m.결과||[]).map(r=>{const y=items().find(i=>i.id===r.id);return `<button class="made" data-a="open" data-v="${esc(r.id)}"><b>${esc(y?short(y):r.id)}</b> ${esc(r.제목)}<br><span class="f">${r.새것?'새 문항으로 만들었습니다':`고쳤습니다 (버전 ${esc(r.버전)})`}</span></button>`}).join('')}${m.실패?`<p class="bad">${esc(m.실패)}</p>`:''}</div>`}).join('')||'<p class="f">문항에 대한 <b>의견</b>을 남기거나, 고쳐 달라고 <b>요청</b>을 보내세요. 요청은 상대가 보고 Claude에게 맡깁니다.</p>'}
function detail(x){
  const I=items(),up=I.find(y=>y.id===x.원),dn=I.filter(y=>y.원===x.id),lk=(y,t)=>`<button class="o" data-a="open" data-v="${esc(y.id)}">${t} ${esc(short(y))}</button>`;
  return `<header id="hd"><div class="row"><button class="o" data-a="back">← 목록</button><b class="g">${esc(short(x))} · ${esc(x.제목)}</b><select id="fg" aria-label="단계">${ST.map(s=>`<option ${s===x.상태?'selected':''}>${s}</option>`).join('')}</select><button class="o" data-a="shelf">${off(x)?'작업대에 넣기':'빼 두기'}</button></div>
     ${up||dn.length?`<div class="row" style="margin-top:8px">${up?lk(up,'원문항'):''}${dn.map(y=>lk(y,'발전 ↳')).join('')}</div>`:''}</header>
   <div class="two"><section class="pane" id="pp"><div class="row" style="margin-bottom:12px"><button class="pill" aria-pressed="${A.sol}" data-a="sol">풀이 보기</button><button class="pill" aria-pressed="${A.pen}" data-a="pen">펜으로 표시</button><span id="pt"></span></div><div id="fit"><div class="paper" id="pa"><iframe id="fr" sandbox="allow-same-origin" title="문항"></iframe><canvas id="cv" hidden></canvas></div></div></section>
     <section class="pane talk"><div class="msgs" id="ms" aria-live="polite">${msgs(x)}</div><div class="say"><textarea id="ta" rows="3" aria-label="할 말" placeholder="예: ㄷ이 너무 쉬워요. 숨긴 것을 하나 더 만들어 발전시키면 좋겠어요.">${esc(A.draft[x.id]||'')}</textarea><div class="row" style="margin-top:8px"><span class="g f" id="mk"></span><button class="o" data-a="op">의견 남기기</button><button class="k" data-a="rq">요청 보내기</button></div></div></section></div>`}
let CSS='',MK='';
function mount(){
  const x=cur(),f=$('fr'),body=(A.sol?x.쪽.풀:x.쪽.문)||'<p style="padding:20px">아직 볼 수 없는 문항입니다. 상대의 앱이 켜지면 올라옵니다.</p>';
  f.srcdoc=`<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><link rel="stylesheet" href="${esc(new URL('item.css',location.href.split('#')[0]))}"><style>html{background:#fff;color-scheme:light}body{padding:14px 16px 18px}section{width:auto}.stu section{margin-bottom:0}.q{width:auto}.c svg{max-width:100%;height:auto}.op{flex-wrap:wrap;column-gap:12px}</style><body class="stu">${MK}${body}</body></html>`;
  const size=()=>{const d=f.contentDocument;if(!d||!d.body)return;f.style.height=Math.ceil(d.documentElement.getBoundingClientRect().height)+'px';fit()};
  f.onload=()=>{size();if(f.contentDocument.fonts)f.contentDocument.fonts.ready.then(size)};
  document.documentElement.style.setProperty('--h',$('hd').offsetHeight+'px');const m=$('ms');m.scrollTop=m.scrollHeight;tools()}
function fit(){const p=$('pa'),w=$('fit');if(!p)return;const k=Math.min(1.5,w.clientWidth/600);p.style.transform=`scale(${k})`;w.style.height=p.offsetHeight*k+'px';A.k=k;const c=$('cv'),r=devicePixelRatio||1;c.style.width='600px';c.style.height=p.clientHeight+'px';c.width=600*r*k;c.height=p.clientHeight*r*k;c.hidden=!A.pen&&!A.lines.length;c.style.pointerEvents=A.pen?'auto':'none';ink()}
function ink(){const c=$('cv');if(!c)return;const g=c.getContext('2d'),r=(devicePixelRatio||1)*A.k;g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,600,9999);g.strokeStyle='#e0202a';g.lineWidth=2.5;g.lineCap=g.lineJoin='round';for(const l of A.lines){g.beginPath();l.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));if(l.length===1)g.lineTo(l[0][0]+.1,l[0][1]);g.stroke()}
  if($('mk'))$('mk').textContent=A.lines.length?'표시한 것도 함께 보냅니다':''}
const tools=()=>{const e=$('pt');if(e)e.innerHTML=A.pen||A.lines.length?`<span class="row"><button class="o" data-a="undo" ${A.lines.length?'':'disabled'}>한 획 지우기</button><button class="o" data-a="wipe" ${A.lines.length?'':'disabled'}>모두 지우기</button></span>`:''};

/* ----- 펜 ----- 애플펜슬을 한 번 쓰면 손가락은 화면을 미는 데만 쓴다 */
let line=null,pencil=false;
const at=e=>{const r=$('cv').getBoundingClientRect();return [Math.round((e.clientX-r.left)/A.k*10)/10,Math.round((e.clientY-r.top)/A.k*10)/10]};
document.addEventListener('pointerdown',e=>{if(e.target.id!=='cv'||!A.pen)return;if(e.pointerType==='pen'&&!pencil){pencil=true;$('cv').style.touchAction='pan-x pan-y'}if(pencil&&e.pointerType==='touch')return;e.preventDefault();line=[at(e)];A.lines.push(line);try{e.target.setPointerCapture(e.pointerId)}catch(_){}ink();tools()});
document.addEventListener('pointermove',e=>{if(!line||(pencil&&e.pointerType==='touch'))return;const L=e.getCoalescedEvents?e.getCoalescedEvents():[];(L.length?L:[e]).forEach(v=>{const p=at(v),q=line[line.length-1];if(Math.hypot(p[0]-q[0],p[1]-q[1])>1.2)line.push(p)});ink()});
['pointerup','pointercancel'].forEach(k=>document.addEventListener(k,()=>line=null));
document.addEventListener('touchmove',e=>{if(e.target.id==='cv'&&A.pen&&line)e.preventDefault()},{passive:false});

/* ----- 누르기 ----- */
async function send(req){
  const x=cur(),t=$('ta').value.trim();if(A.busy)return;if(!t&&!(req&&A.lines.length))return toast(req?'무엇을 고칠지 적어 주세요':'의견을 적어 주세요');A.busy=true;
  document.querySelectorAll('.say button').forEach(b=>b.disabled=true);
  const m={때:now(),누구:'나',글:t||'표시한 곳을 고쳐 주세요.',이름:A.name,...(req?{요청:'r-'+[...crypto.getRandomValues(new Uint8Array(6))].map(b=>b.toString(16).padStart(2,'0')).join('')}:{의견:true}),...(A.lines.length?{표시:{폭:600,높이:$('pa').clientHeight,풀이:A.sol,선:A.lines},버전:x.버전}:{})};
  try{const i=await tid(x.id);await edit('대화',i,b=>{b.메시지.push(m);return b},{id:i,문항:x.id,제목:m.글.slice(0,46),메시지:[]});A.draft[x.id]='';A.lines=[];A.pen=false;toast(req?'요청을 보냈습니다. 상대가 보고 맡기면 결과가 여기에 나타납니다':'의견을 남겼습니다');A.busy=false;draw()}
  catch(e){toast(e.message);document.querySelectorAll('.say button').forEach(b=>b.disabled=false)}finally{A.busy=false}}
const go=id=>{if(!A.sel){A.y=scrollY;A.was=id}A.sel=id;A.sol=false;A.pen=false;A.lines=[];pencil=false;draw();scrollTo(0,0)};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b||b.disabled)return;const a=b.dataset.a,v=b.dataset.v,x=cur();
  if(a==='open'){if(!items().some(i=>i.id===v))return toast('아직 받지 못한 문항입니다');history.pushState({s:v},'');return go(v)}
  if(a==='back')return history.state&&history.state.s?history.back():(A.sel='',A.back=true,draw());
  if(a==='sub'){A.rec=!v;if(v)A.sub=v;A.stt='전체';draw();return scrollTo(0,0)}if(a==='off'){A.off=!!v;A.stt='전체';return draw()}
  if(a==='sol'){if(A.lines.length)return toast('표시한 것을 보내거나 지운 뒤 바꿔 주세요');A.sol=!A.sol;return draw()}
  if(a==='pen'){A.pen=!A.pen;b.setAttribute('aria-pressed',A.pen);fit();return tools()}
  if(a==='undo'){A.lines.pop();ink();return tools()}if(a==='wipe'){A.lines=[];ink();return tools()}
  if(a==='op')return send(false);if(a==='rq')return send(true);
  if(a==='shelf'){const n=!off(x);try{await edit('뺌',x.id,()=>({뺌:n}),{});toast(n?'빼 두었습니다':'작업대에 넣었습니다');draw()}catch(e){toast(e.message)}return}
  if(a==='out'){store.set('r','');Object.assign(A,{tok:'',ready:false,docs:new Map(),seq:0,sel:'',err:''});draw()}});
addEventListener('popstate',()=>{const s=history.state&&history.state.s;if(s)return go(s);A.sel='';A.back=true;draw()});
document.addEventListener('input',e=>{if(e.target.id==='ta')A.draft[A.sel]=e.target.value});
document.addEventListener('change',async e=>{if(e.target.id==='fs'){A.stt=e.target.value;return draw()}
  if(e.target.id==='fg'){const x=cur(),s=e.target.value,n=x.key.split('/')[2]+'.json';try{await edit('문항',x.key,b=>{const t=b.파일[n].replace(/^ "상태": "[^"]*"/m,` "상태": "${s}"`);if(JSON.parse(t).상태!==s)throw new Error('단계를 바꾸지 못했습니다');b.파일[n]=t;return b});toast(s+'로 옮겼습니다')}catch(er){toast(er.message)}draw()}});
document.addEventListener('submit',async e=>{e.preventDefault();const g=i=>$(i)?$(i).value.trim():'',b=e.target.querySelector('.k');if($('lu')){A.url=g('lu').replace(/\/$/,'');A.key=g('lk');if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(A.url)){$('lx').textContent='프로젝트 주소는 https://….supabase.co 꼴입니다';A.url='';return}}
  if(/^sb_secret_/.test(A.key)){A.key='';$('lx').textContent='비밀 키는 넣지 마세요. 공개용 키가 필요합니다';return}b.disabled=true;b.textContent='로그인하는 중…';
  try{keep(await http('/auth/v1/token?grant_type=password',{email:g('le'),password:$('lp').value},false));store.set('u',A.url);store.set('k',A.key);A.err='';await start()}
  catch(er){A.err=/invalid_credentials|Invalid login/.test(er.message)?'이메일이나 비밀번호가 맞지 않습니다':/API key/.test(er.message)?'공개용 키가 맞지 않습니다. 받은 주소로 다시 들어와 주세요':er.message;store.set('r','');const m=g('le');draw();if($('le'))$('le').value=m}});
addEventListener('resize',fit);

/* ----- 시작 ----- */
async function start(){
  draw();await access();const M=await http('/rest/v1/pcube_members?select=name&user_id=eq.'+A.uid);if(!M.length)throw new Error('함께 쓰는 사람으로 올라 있지 않습니다. 상대에게 알려 주세요');A.name=M[0].name;
  await pull();A.ready=true;draw()}
async function tick(){
  if(!A.ready||document.hidden||A.busy||line)return;let c;try{c=await pull();if(A.net){A.net='';c=true}}catch(e){A.net=e.message;return}
  if(!c)return;const x=cur();if(!x)return draw();if(A.pen||A.lines.length)return void($('ms').innerHTML=msgs(x));
  const t=$('ta'),f=document.activeElement===t,p=t&&t.selectionStart,y=$('pp').scrollTop,m=$('ms'),low=m.scrollHeight-m.scrollTop-m.clientHeight<60,my=m.scrollTop;draw();$('pp').scrollTop=y;if(!low)$('ms').scrollTop=my;if(f){$('ta').focus({preventScroll:true});$('ta').setSelectionRange(p,p)}}
setInterval(tick,8000);document.addEventListener('visibilitychange',tick);
(async()=>{setup();try{MK=await(await fetch('markers.svg')).text()}catch(e){}history.replaceState(null,'');
  if(!A.url||!A.key||!store.get('r'))return draw();try{await start()}catch(e){A.err=e.message;draw()}})();
