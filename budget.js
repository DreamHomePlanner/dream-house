/* Dream House Planner: construction budget.
   Measures the drawing, prices every part of the build for the chosen ZIP code,
   and keeps the figures current with monthly government price data (see data/). */
(()=>{'use strict';
const API=window.__dhAPI;if(!API)return;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=s=>document.querySelector(s);
const money=v=>'$'+Math.round(v).toLocaleString('en-US');
const uMoney=v=>v<10?'$'+v.toFixed(2):v<100?'$'+v.toFixed(1).replace(/\.0$/,''):'$'+Math.round(v).toLocaleString('en-US');
const kMoney=v=>Math.abs(v)>=1e6?'$'+(v/1e6).toFixed(2)+'M':'$'+Math.round(v/1000).toLocaleString('en-US')+'K';
const nf=(v,d=0)=>(+v).toLocaleString('en-US',{maximumFractionDigits:d});

/* ---------------- choices ---------------- */
const OPT={
 tier:[['basic','Builder grade',0.8],['std','Standard',1],['prem','Premium',1.6],['lux','Luxury',2.5]],
 found:[['auto','Automatic'],['slab','Slab'],['crawl','Crawl space'],['pier','Pier and beam'],['base','Full basement']],
 slope:[['flat','Flat'],['gentle','Gently sloped'],['steep','Steep']],
 roof:[['asphalt','Asphalt shingles'],['mshingle','Metal shingles'],['metal','Standing seam metal'],['tile','Clay or concrete tile'],['slate','Slate']],
 pitch:[['4','4/12 (low)'],['6','6/12 (typical)'],['8','8/12'],['10','10/12'],['12','12/12 (steep)']],
 sid:[['vinyl','Vinyl'],['fiber','Fiber cement'],['engwood','Engineered wood'],['wood','Cedar'],['brick','Brick'],['stone','Stone'],['stucco','Stucco'],['metal','Metal']],
 hvac:[['hp','Heat pump'],['fac','Gas furnace and AC'],['dual','Dual fuel'],['geo','Geothermal'],['mini','Ductless mini-splits']],
 ins:[['code','Code minimum (batts)'],['open','Open-cell spray foam'],['closed','Closed-cell spray foam']],
 wh:[['tank','Tank'],['tankless','Tankless']],
 flr:[['lvp','Luxury vinyl plank'],['carpet','Carpet'],['oak','Engineered wood'],['hard','Solid hardwood'],['tile','Tile']],
 beam:[['auto','Automatic'],['lvl','Engineered wood (LVL)'],['steel','Steel']],
 pool:[['vinyl','Vinyl liner'],['fiber','Fiberglass'],['concrete','Concrete']],
 drive:[['concrete','Concrete'],['asphalt','Asphalt'],['gravel','Gravel'],['none','None']],
 water:[['city','City water'],['well','Well']],
 sewer:[['city','City sewer'],['septic','Septic (conventional)'],['aerobic','Septic (aerobic)'],['mound','Septic (mound or engineered)']],
 etype:[['oh','Overhead'],['ug','Underground']],
 gas:[['none','None (all electric)'],['natural','Natural gas'],['propane','Propane tank']],
 clear:[['none','Already clear'],['light','Lightly wooded'],['heavy','Heavily wooded']],
 plans:[['stock','Stock plans + engineering'],['designer','Home designer'],['arch','Architect']],
 impact:[['typ','Typical'],['none','None in my area'],['high','High-growth area']],
 builder:[['custom','Custom home builder'],['owner','I am the builder']]
};
const DEF={zip:'',st:'',tier:'std',found:'auto',slope:'flat',wallh:9,roof:'asphalt',pitch:'6',sid:'vinyl',hvac:'hp',ins:'code',wh:'tank',flr:'lvp',beam:'auto',pool:'fiber',drive:'concrete',dlen:60,water:'city',wdepth:250,sewer:'city',etype:'oh',edist:100,gas:'none',gdist:100,clear:'none',acres:0.5,plans:'stock',impact:'typ',builder:'custom',fee:15,cont:10,fin:true,rate:7.5,months:12,ltv:80,land:0,ev:0,gen:0,solar:0,laundry:true};
let B={...DEF};
let C=null,P=null,R=null,zipArea=null,loading=null,last=null,openNow=false,saveT=0,showSrc=false;

/* ---------------- data ---------------- */
const getJSON=u=>fetch(u,{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error(u);return r.json()});
function load(){if(loading)return loading;loading=Promise.all([getJSON('data/costs.json'),getJSON('data/prices.json').catch(()=>null),getJSON('data/regions.json').catch(()=>null)]).then(([c,p,r])=>{C=c;P=p;R=r;return lookupZip()}).then(()=>{rerender()}).catch(e=>{console.warn(e);loading=null});return loading}
const zipCache={};
function lookupZip(){const z=(B.zip||'').trim();zipArea=null;if(!/^\d{5}$/.test(z))return Promise.resolve();const sh=z.slice(0,2);const p=zipCache[sh]||(zipCache[sh]=getJSON('data/zip/'+sh+'.json').catch(()=>({})));return p.then(m=>{const v=m[z];zipArea=v?{st:v[0],area:v[1]||''}:{missing:true}})}

/* ---------------- price factors ---------------- */
function region(){const st=(zipArea&&zipArea.st)||B.st||'';const s=R&&R.states&&R.states[st]||null;const a=zipArea&&zipArea.area&&R&&R.areas&&R.areas[zipArea.area]||null;return{st,s,a,name:a?a.n:(s?s.n:'')}}
function ppiRatio(id,base){const ser=P&&P.ppi&&(P.ppi[id]||P.ppi.WPUIP23110013);if(!ser)return 1;const h=ser.h,ks=Object.keys(h).sort();if(!ks.length)return 1;const now=h[ks[ks.length-1]];let b=h[base];if(!b){const k=ks.find(k=>k>=base)||ks[0];b=h[k]}return b?now/b:1}
function natWage(soc,year){const n=P&&P.wage&&P.wage.nat||{};const y=n[String(year)]||n[Object.keys(n).sort()[0]]||{};return y[soc]||y['47-0000']||null}
function laborF(trade,base,rg){if(!C||!P||!P.wage)return 1;const t=C.trades[trade]||C.trades.all;const soc=t[0];const by=C.wageBase[base]||2024;const baseW=natWage(soc,by);if(!baseW)return 1;
 const pick=o=>o&&o.w&&(o.w[soc]?o.w[soc]:(o.w['47-0000']&&natWage('47-0000',P.wage.year)?o.w['47-0000']/natWage('47-0000',P.wage.year)*(natWage(soc,P.wage.year)||baseW):null));
 const local=pick(rg.a)||pick(rg.s);const now=local||natWage(soc,P.wage.year)||baseW;return now/baseW}
function matF(rg){const g=rg.a&&rg.a.rpp&&rg.a.rpp.goods||rg.s&&rg.s.rpp&&rg.s.rpp.goods;return g?1+0.5*(g/100-1):1}
function feeF(rg){const g=rg.a&&rg.a.rpp&&rg.a.rpp.all||rg.s&&rg.s.rpp&&rg.s.rpp.all;return g?1+0.7*(g/100-1):1}
function tierM(){return (OPT.tier.find(x=>x[0]===B.tier)||OPT.tier[1])[2]}
function unitPrice(L,rg){let u=L.mid*(L.tier?tierM():1);if(L.pct)return u;if(L.fee)return u*feeF(rg);const m=L.mat??0.5;return u*(m*ppiRatio(L.ppi||'WPUIP23110013',L.b)*matF(rg)+(1-m)*laborF(L.trade||'all',L.b,rg))}

/* ---------------- take-off: measure the drawing ---------------- */
const CELL=0.5;
const OUT=new Set(['porch','deck','patio','lawn','garden','drive']);
function classify(r){if(r.bt&&r.bt!=='auto')return r.bt;const n=(r.name||'').toLowerCase().trim(),m=r.mat;const hard=m==='concrete'||m==='stone';
 if(/\b(street|road|alley|neighbor|property line|easement)\b/.test(n))return'none';
 if(/garage|carport|workshop/.test(n))return'garage';
 if(/porch|veranda|lanai|covered|screened/.test(n))return'porch';
 if(/drive ?way|\bdrive\b|parking/.test(n))return'drive';
 if(m==='deck'||/\bdeck|balcony/.test(n))return hard?'patio':'deck';
 if(/garden|flower|vegetable|fruit|herb|\bbeds?\b/.test(n))return'garden';
 if(m==='grass'||/lawn|yard|field|grass|frisbee|pasture|meadow/.test(n))return'lawn';
 if(/patio|terrace|court|walk|path|sidewalk|pool|slab|fire ?pit/.test(n))return'patio';
 if(!n&&r.nw)return hard?'patio':m&&m!=='grass'?'living':'lawn';
 if(r.nw&&hard&&!/kitchen|living|dining|foyer|hall|entry|great|family/.test(n))return'patio';
 return'living'}
function inPoly(x,y,p){let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c}return c}
function polyLen(p){let s=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];s+=Math.hypot(b[0]-a[0],b[1]-a[1])}return s}
function floorKind(f){return /basement|cellar|lower level/i.test(f.name||'')?'base':'up'}
const FLMAP={hard:'fl_hard',oak:'fl_oak',walnut:'fl_walnut',herring:'fl_herring',tile:'fl_tile',lgtile:'fl_lgtile',marble:'fl_marble',carpet:'fl_carpet',stone:'fl_stone',concrete:'fl_concrete',lvp:'fl_lvp'};

function takeoff(){
 const all=API.items(),floors=API.floors(),wh=Math.max(7,Math.min(14,+B.wallh||9));
 const fl=floors.map(f=>({f,kind:floorKind(f),rooms:[],furn:[],open:[],walls:[]}));const byId={};fl.forEach(x=>byId[x.f.id]=x);
 for(const it of all){const F=byId[it.f||'main'];if(!F)continue;if(it.t==='room')F.rooms.push(it);else if(it.t==='furn')F.furn.push(it);else if(it.t==='open')F.open.push(it);else if(it.t==='wall')F.walls.push(it)}
 // global grid
 let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;const polys=new Map();
 for(const F of fl)for(const r of F.rooms){const p=API.corners(r);polys.set(r,p);for(const [x,y] of p){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}}
 const Q={A:0,G:0,E:0,FP:0,R:0,roofFoot:0,SID:0,DRY:0,LI:0,gutter:0,FX:0,win:0,winEst:false,dext:0,dextEst:false,dslide:0,dgar:0,dgarEst:false,dint:0,dintEst:false,cased:0,cab:0,ct:0,kitEst:false,kitchens:0,fl:{},toilet:0,ksink:0,vanity:0,vanity2:0,tub:0,jtub:0,shower:0,fire:0,stairs:0,stairsEst:false,laundry:0,porch:0,deck:0,patio:0,lawn:0,garden:0,drive:0,pool:0,hottub:0,hoop:0,trees:0,SP:0,beam:0,beamSpans:[],floorsUp:0,base:false,notes:[],rooms:0,wh};
 if(x0>x1){return Q}
 const W=Math.ceil((x1-x0)/CELL)+2,H=Math.ceil((y1-y0)/CELL)+2;if(W*H>4e6){Q.notes.push('The drawing is very large, so the budget measured it at lower detail.')}
 const S=W*H>4e6?Math.sqrt(W*H/4e6)*CELL:CELL;const gw=Math.ceil((x1-x0)/S)+2,gh=Math.ceil((y1-y0)/S)+2,ca=S*S;
 const roofU=new Uint8Array(gw*gh);
 const CAT={living:1,garage:2,porch:3,deck:4,patio:5,lawn:6,garden:7,drive:8,none:9};
 const enc=c=>c===1||c===2;
 let topEnc=0;const encFloors=[];
 for(const F of fl){
  const cat=new Uint8Array(gw*gh),own=new Int32Array(gw*gh).fill(-1);
  const rs=F.rooms.map((r,i)=>({r,i,c:classify(r),p:polys.get(r)})).sort((a,b)=>(OUT.has(a.c)||a.c==='none'?0:1)-(OUT.has(b.c)||b.c==='none'?0:1)||(a.r.z||0)-(b.r.z||0)||(a.r.at||0)-(b.r.at||0));
  for(const o of rs){const p=o.p;let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const [x,y] of p){a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)}
   const i0=Math.max(0,Math.floor((a-x0)/S)),i1=Math.min(gw-1,Math.ceil((c-x0)/S)),j0=Math.max(0,Math.floor((b-y0)/S)),j1=Math.min(gh-1,Math.ceil((d-y0)/S));
   const code=CAT[o.c]||1;
   for(let j=j0;j<=j1;j++){const cy=y0+(j+.5)*S;for(let i=i0;i<=i1;i++){const cx=x0+(i+.5)*S;if(inPoly(cx,cy,p)){const k=j*gw+i;if(OUT.has(o.c)&&enc(cat[k]))continue;cat[k]=code;own[k]=o.i}}}}
  // tally
  let cond=0,gar=0,ext=0,extC=0,extG=0,intE=0;const outA={porch:0,deck:0,patio:0,lawn:0,garden:0,drive:0};const mat={};
  const roomOf=k=>own[k]>=0?F.rooms[own[k]]:null;
  for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const k=j*gw+i,c=cat[k];if(!c)continue;
   if(c===1){cond++;const r=roomOf(k);let m=r&&r.mat;const n=(r&&r.name||'').toLowerCase();if(!m||m==='grass'||m==='deck')m=/bath|powder|laundry|mud|wc|toilet/.test(n)?'tile':B.flr;mat[m]=(mat[m]||0)+1}
   else if(c===2)gar++;
   else{const key=Object.keys(CAT).find(x=>CAT[x]===c);if(key in outA)outA[key]++}
   if(enc(c)){if(F.kind!=='base'&&c===1)roofU[k]=1;if(F.kind!=='base'&&c===2)roofU[k]=1;
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const ii=i+di,jj=j+dj;const nk=jj*gw+ii;const nc=(ii<0||jj<0||ii>=gw||jj>=gh)?0:cat[nk];
     if(!enc(nc)){ext++;if(c===1)extC++;else extG++}
     else if(di+dj>0&&own[nk]!==own[k]){const ra=roomOf(k),rb=roomOf(nk);if(!(ra&&ra.nw&&rb&&rb.nw))intE++}}}
   else if(c===3)roofU[k]=Math.max(roofU[k],2)}
  const A=cond*ca,G=gar*ca,per=ext*S,perC=extC*S,perG=extG*S,LI=intE*S;
  if(A+G>0){encFloors.push({F,A,G});if(F.kind==='base')Q.base=true;else Q.floorsUp++}
  Q.A+=A;Q.G+=G;Q.LI+=LI;Q.rooms+=F.rooms.filter(r=>classify(r)==='living').length;
  for(const m in mat){const id=FLMAP[m]||FLMAP[B.flr]||'fl_lvp';Q.fl[id]=(Q.fl[id]||0)+mat[m]*ca}
  for(const k in outA)Q[k]+=outA[k]*ca;
  if(F.kind!=='base'){Q.E+=A+G;Q.SID+=per*wh}else{Q.E+=(A+G)*0.3}
  Q.DRY+=A+G+perC*wh+perG*wh+2*LI*wh;
  // openings
  const look=(x,y)=>{const i=Math.floor((x-x0)/S),j=Math.floor((y-y0)/S);return(i<0||j<0||i>=gw||j>=gh)?0:cat[j*gw+i]};
  for(const o of F.open){const r=(o.r||0)*Math.PI/180,cx=o.x+o.w/2,cy=o.y+o.h/2,nx=-Math.sin(r),ny=Math.cos(r),d=o.h/2+0.9;const a=look(cx+nx*d,cy+ny*d),b=look(cx-nx*d,cy-ny*d);const exterior=!(enc(a)&&enc(b));const garSide=(a===2&&!enc(b))||(b===2&&!enc(a));
   if(o.k==='window')Q.win+=1;else if(o.k==='window2')Q.win+=1.6;
   else if(o.k==='door'){if(exterior)Q.dext++;else Q.dint++}
   else if(o.k==='door2'){if(garSide&&o.w>=7)Q.dgar++;else if(exterior)Q.dext+=1.5;else Q.dint+=2}
   else if(o.k==='slide'){if(garSide&&o.w>=7)Q.dgar++;else if(exterior)Q.dslide++;else Q.dint+=1.5}
   else if(o.k==='arch'||o.k==='cased')Q.cased++;
   if((o.k==='arch'||o.k==='cased'||o.k==='door2'||o.k==='slide')&&!exterior&&o.w>=8){Q.beam+=o.w+1;Q.beamSpans.push(o.w)}}
  // fixtures and features
  let st=0;
  for(const it of F.furn){const k=it.k;switch(k){
   case'toilet':Q.toilet++;break;case'sink':Q.ksink++;break;case'vanity':Q.vanity++;break;case'vanity2':Q.vanity2++;break;case'tub':Q.tub++;break;case'jtub':Q.jtub++;break;case'shower':Q.shower++;break;
   case'fire':Q.fire++;break;case'stairs':st++;break;case'washer':Q.laundry=1;break;case'pool':Q.pool+=it.w*it.h;break;case'hottub':Q.hottub++;break;case'hoop':Q.hoop++;break;case'tree':Q.trees++;break;
   case'counter':Q.cab+=it.w;Q.ct+=it.w*Math.max(it.h,2.08);break;case'island':Q.cab+=it.w;Q.ct+=it.w*it.h;break;
   case'stove':Q.kitchens=Math.max(Q.kitchens,0)+1;break}}
  Q.stairs=Math.max(Q.stairs,st);
  if(F.furn.some(it=>['fridge','dw','counter','island'].includes(it.k))&&!F.furn.some(it=>it.k==='stove'))Q.kitchens=Math.max(Q.kitchens,1);
  for(const w of F.walls){const L=Math.hypot(w.x2-w.x1,w.y2-w.y1);const m=look((w.x1+w.x2)/2,(w.y1+w.y2)/2);if(enc(m)){Q.LI+=L;Q.DRY+=2*L*(w.half?3.5:wh)}if(w.snd)Q.SP+=L*wh}
  for(const r of F.rooms)if(r.snd)Q.SP+=polyLen(polys.get(r))*wh;
  // clear spans on lower floors need beams
  F._spans=F.rooms.filter(r=>classify(r)==='living').map(r=>{const p=polys.get(r);let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const [x,y] of p){a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)}return Math.min(c-a,d-b)});
  topEnc=Math.max(topEnc,F.f.o||0);
 }
 // floors with another enclosed floor above
 const ups=encFloors.filter(x=>x.F.kind!=='base').sort((a,b)=>(a.F.f.o||0)-(b.F.f.o||0));
 for(let i=0;i<ups.length-1;i++)for(const s of ups[i].F._spans||[])if(s>20){Q.beam+=s;Q.beamSpans.push(s)}
 if(Q.base&&ups.length)for(const s of (encFloors.find(x=>x.F.kind==='base').F._spans||[]))if(s>20){Q.beam+=s;Q.beamSpans.push(s)}
 // foundation footprint: ground floor (or basement if bigger)
 const ground=ups[0];const baseF=encFloors.find(x=>x.F.kind==='base');
 Q.FP=Math.max(ground?ground.A+ground.G:0,baseF?baseF.A+baseF.G:0);
 // roof: union of all enclosed floors + covered porches
 let ru=0,rp=0,rper=0;for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const v=roofU[j*gw+i];if(!v)continue;if(v===1)ru++;else rp++;for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=gw||jj>=gh||!roofU[jj*gw+ii])rper++}}
 const pf=Math.sqrt(1+Math.pow((+B.pitch||6)/12,2));Q.roofFoot=(ru+rp)*ca;Q.gutter=rper*S;Q.R=(Q.roofFoot+Q.gutter*1.5)*pf;
 // estimates where the drawing has no detail
 if(Q.A>0){
  if(!Q.win){Q.win=Math.max(6,Math.round(Q.A/140));Q.winEst=true}
  if(!Q.dext){Q.dext=2;Q.dextEst=true}
  if(!Q.dint){Q.dint=Math.max(4,Math.round(Q.rooms*0.9));Q.dintEst=true}
  if(Q.G>0&&!Q.dgar){Q.dgar=Math.max(1,Math.round(Q.G/480));Q.dgarEst=true}
  if(!Q.kitchens){Q.kitchens=1;Q.kitEst=true}
  if(Q.cab<10*Q.kitchens){Q.cab=22*Q.kitchens;Q.ct=Math.max(Q.ct,50*Q.kitchens);Q.kitEst=true}
  if(!Q.toilet&&!Q.vanity&&!Q.vanity2){const baths=Math.max(1,Math.round(Q.A/1000));Q.toilet=baths;Q.vanity=baths;Q.shower=baths;Q.notes.push(`No bathroom fixtures are drawn, so the budget assumes ${baths} full bathroom${baths>1?'s':''}.`)}
  if(!Q.ksink&&Q.kitchens)Q.ksink=Q.kitchens;
  if(Q.floorsUp+(Q.base?1:0)>1&&!Q.stairs){Q.stairs=Q.floorsUp+(Q.base?1:0)-1;Q.stairsEst=true}
 }
 // siding: subtract openings, add gables
 Q.SID=Math.max(0,Q.SID*1.1-Q.win*15-Q.dext*21-Q.dslide*40-Q.dgar*56);
 Q.FX=Q.toilet+Q.ksink+Q.vanity+Q.vanity2*2+Q.tub+Q.jtub+Q.shower+(Q.kitchens?Q.kitchens:0)+(Q.laundry||B.laundry?1:0)+3;
 return Q}

/* ---------------- budget ---------------- */
function lines(Q){const L=[];const add=(id,q,note,est)=>{if(!C.lines[id]||!(q>0))return;L.push({id,q,note,est})};
 const ov=id=>B['o_'+id];
 const found=B.found==='auto'?(Q.base?'base':'slab'):B.found;
 add('permit',Q.A);add('impact',B.impact==='none'?0:B.impact==='high'?3:1);add('survey',Q.A>0?1:0);
 if(B.clear!=='none')add(B.clear==='heavy'?'clear_h':'clear_l',+B.acres||0);
 if(B.plans==='stock')add('plans_stock',Q.A>0?1:0);else if(B.plans==='designer')add('plans_designer',Q.A);
 add('found_'+found,Q.FP);
 add('framing',Q.E);add('trusses',Q.R);add('metal',Q.E);
 const steel=B.beam==='steel'||(B.beam==='auto'&&Q.beamSpans.some(s=>s>20));add(steel?'beam_steel':'beam_lvl',Q.beam,Q.beam?`${Q.beamSpans.length} wide span${Q.beamSpans.length>1?'s':''} found`:'');
 add('sid_'+B.sid,Q.SID);add('roof_'+B.roof,Q.R);add('gutters',Q.gutter);
 add('windows',Q.win,Q.winEst?'None drawn yet, estimated from size':'',Q.winEst);
 add('door_ext',Q.dext,Q.dextEst?'Estimated':'',Q.dextEst);add('door_slide',Q.dslide);add('door_garage',Q.dgar,Q.dgarEst?'Estimated from garage size':'',Q.dgarEst);
 add('plumb_rough',Q.A);add('plumb_fix',Q.FX);add(B.wh==='tankless'?'wh_tankless':'wh_tank',Q.A>0?Math.max(1,Math.ceil(Q.A/4000)):0);
 add('elec',Q.A);add('elec_gar',Q.G);add('lighting',Q.A);add('hvac_'+B.hvac,Q.A);
 add('ins_'+B.ins,Q.A);add('drywall',Q.DRY);add('sound',Q.SP);add('trim',Q.A);add('door_int',Q.dint,Q.dintEst?'Estimated from room count':'',Q.dintEst);add('cased',Q.cased);add('paint',Q.A);
 add('stairs',Q.stairs,Q.stairsEst?'Estimated':'',Q.stairsEst);add('cabinets',Q.cab,Q.kitEst?'Estimated typical kitchen':'',Q.kitEst);add('counters',Q.ct,'',Q.kitEst);add('appl',Q.kitchens);add('laundry',B.laundry&&(Q.laundry||Q.A>0)?1:0);add('fireplace',Q.fire);
 for(const id in Q.fl)add(id,Q.fl[id]);
 add('fx_toilet',Q.toilet);add('fx_ksink',Q.ksink);add('fx_vanity',Q.vanity);add('fx_vanity2',Q.vanity2);add('fx_tub',Q.tub);add('fx_jtub',Q.jtub);add('fx_shower',Q.shower);
 add('patio',Q.patio);add('deck',Q.deck);add('porch',Q.porch);
 if(B.drive!=='none')add('drive_'+B.drive,Q.drive||(Q.A>0?(+B.dlen||0)*(Q.G>500?20:12):0),Q.drive?'':'From the length you entered');
 add('landscape',Q.A>0?1:0);add('lawn',Q.lawn);add('garden',Q.garden);add('trees',Q.trees);
 if(Q.pool){add('pool_'+B.pool,Q.pool);add('pool_extra',1)}add('hottub',Q.hottub);add('hoop',Q.hoop);
 if(Q.A>0){
  if(B.water==='city')add('water_city',1);else{add('well',+B.wdepth||250);add('well_pump',1)}
  if(B.sewer==='city')add('sewer_city',1);else{add('septic_'+(B.sewer==='septic'?'conv':B.sewer==='aerobic'?'aer':'mound'),1);add('perc',1)}
  add('elec_svc',1);add(B.etype==='ug'?'elec_ug':'elec_oh',+B.edist||0);
  const gas=B.gas!=='none'||B.hvac==='fac'||B.hvac==='dual';if(gas){if(B.gas==='propane'||(B.gas==='none'))add('propane',1);else{add('gas_hook',1);add('gas_line',+B.gdist||0)}}
 }
 add('ev',+B.ev||0);add('gen',+B.gen||0);add('solar',+B.solar||0);
 add('cleanup',Q.A);add('other',Q.A);
 for(const l of L){const o=ov(l.id);if(o!=null&&o!==''&&isFinite(+o)){l.q0=l.q;l.q=+o;l.over=true}}
 return L}

function compute(){if(!C)return null;const Q=takeoff();const rg=region();const L=lines(Q);let hard=0,dl=0,dh=0;const groups={};
 for(const l of L){const D=C.lines[l.id];l.n=D.n;l.g=D.g;l.u=D.u;l.src=D.src;l.unit=unitPrice(D,rg);l.cost=l.unit*l.q;l.lo=l.cost*D.lo;l.hi=l.cost*D.hi;
  const qt=B['q_'+l.id];if(qt!=null&&qt!==''&&isFinite(+qt)){l.quote=+qt;l.cost=l.lo=l.hi=+qt}
  if(B['x_'+l.id]){l.off=true;continue}
  hard+=l.cost;dl+=Math.pow(l.cost-l.lo,2);dh+=Math.pow(l.hi-l.cost,2);groups[l.g]=(groups[l.g]||0)+l.cost}
 // percent lines
 let found=0;for(const l of L)if(!l.off&&l.id.startsWith('found_'))found+=l.cost;
 const soft=[];const pl=(id,base,mult,note)=>{const D=C.lines[id];const v=base*D.mid*mult;soft.push({id,n:D.n,g:D.g,cost:v,lo:v*D.lo,hi:v*D.hi,note,src:D.src});return v};
 let slopeV=0;if(B.slope!=='flat'){slopeV=pl('slope',found,B.slope==='steep'?2.3:1,'Added to the foundation');hard+=slopeV;groups.Foundation=(groups.Foundation||0)+slopeV;dl+=Math.pow(slopeV*.5,2);dh+=Math.pow(slopeV,2)}
 let design=0;if(B.plans==='arch'&&Q.A>0){design=pl('plans_arch',hard,1);groups.Design=(groups.Design||0)+design}
 const fee=B.builder==='owner'?0:hard*(Math.max(0,+B.fee||0)/100);
 const cont=(hard+fee+design)*(Math.max(0,+B.cont||0)/100);
 const build=hard+design+fee+cont;
 const loan=B.fin?(build+(+B.land||0))*(Math.max(0,Math.min(100,+B.ltv||0))/100):0;
 const interest=loan*(Math.max(0,+B.rate||0)/100)*(Math.max(0,+B.months||0)/12)*0.55;const orig=loan*0.01;
 const fin=B.fin?interest+orig:0;
 const total=build+fin;
 const mk=0.05*hard,mkh=0.08*hard;const sc=hard?total/hard:1;
 const lo=total-Math.sqrt(dl+mk*mk)*sc,hi=total+Math.sqrt(dh+mkh*mkh)*sc;
 const ests=L.filter(l=>l.est&&!l.off).map(l=>l.n.toLowerCase());
 last={Q,L,soft,rg,hard,design,fee,cont,build,fin,interest,orig,loan,total,lo,hi,groups,per:Q.A?total/Q.A:0,ests,land:+B.land||0};
 return last}

/* ---------------- spreadsheet ---------------- */
function csv(){const r=last||compute();if(!r)return;const rows=[['Group','Item','Quantity','Unit','Price per unit','Total','Low','High','Your quote','Notes','Price source']];
 for(const l of r.L)rows.push([l.g,l.n,(+l.q).toFixed(1),l.u,l.unit.toFixed(2),l.off?'excluded':l.cost.toFixed(0),l.lo.toFixed(0),l.hi.toFixed(0),l.quote??'',l.note||'',l.src||'']);
 for(const s of r.soft)rows.push([s.g,s.n,'','',' ',s.cost.toFixed(0),s.lo.toFixed(0),s.hi.toFixed(0),'',s.note||'',s.src||'']);
 rows.push([]);rows.push(['','Construction subtotal','','','',r.hard.toFixed(0)]);
 if(r.design)rows.push(['','Architect',' ','','',r.design.toFixed(0)]);
 rows.push(['','Builder fee ('+(B.builder==='owner'?0:B.fee)+'%)','','','',r.fee.toFixed(0)]);rows.push(['','Contingency ('+B.cont+'%)','','','',r.cont.toFixed(0)]);
 if(B.fin)rows.push(['','Construction loan interest and fees','','','',r.fin.toFixed(0)]);
 rows.push(['','Total to build','','','',r.total.toFixed(0),r.lo.toFixed(0),r.hi.toFixed(0)]);
 if(r.land)rows.push(['','Land','','','',r.land.toFixed(0)]);
 rows.push([]);rows.push(['Location',r.rg.name||'National average']);rows.push(['Prices updated',P&&P.updated||'base prices']);
 const q=v=>{const s=String(v??'');return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
 const blob=new Blob(['\ufeff'+rows.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(API.settings().name||'Dream house').replace(/[^A-Za-z0-9 _.-]/g,'').trim().slice(0,40)+' budget.csv';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}

/* ---------------- UI ---------------- */
function sel(k,label){return `<label class="bq"><span>${label}</span><select data-b="${k}">${OPT[k].map(([v,n])=>`<option value="${v}"${String(B[k])===v?' selected':''}>${esc(n)}</option>`).join('')}</select></label>`}
function numIn(k,label,step=1,suffix=''){return `<label class="bq"><span>${label}${suffix?` <i>${suffix}</i>`:''}</span><input type="number" min="0" step="${step}" data-b="${k}" value="${esc(B[k])}"></label>`}
function chk(k,label){return `<label class="bq ck"><input type="checkbox" data-b="${k}"${B[k]?' checked':''}> ${label}</label>`}
function choicesHTML(r){const rg=r?r.rg:region();const loc=zipArea&&zipArea.missing?'<b class="warn">ZIP code not found. Pick a state instead.</b>':rg.name?`Prices for <b>${esc(rg.name)}</b>${rg.a&&rg.s?`, ${esc(rg.st)}`:''}`:'National average prices. Add a ZIP code for local prices.';
 return `<section><h4>Location</h4><div class="bgrid"><label class="bq"><span>Build site ZIP code</span><input data-b="zip" inputmode="numeric" maxlength="5" placeholder="e.g. 37201" value="${esc(B.zip)}"></label><label class="bq"><span>Or state</span><select data-b="st"><option value="">-</option>${Object.entries((R&&R.states)||{}).filter(([k])=>k.length===2).sort((a,b)=>a[1].n.localeCompare(b[1].n)).map(([k,v])=>`<option value="${k}"${B.st===k?' selected':''}>${esc(v.n)}</option>`).join('')}</select></label></div><p class="bmut">${loc}</p></section>
 <section><h4>Quality and structure</h4><div class="bgrid">${sel('tier','Finish level')}${sel('found','Foundation')}${numIn('wallh','Ceiling height',0.5,'ft')}${sel('slope','Lot slope')}${sel('roof','Roof')}${sel('pitch','Roof pitch')}${sel('sid','Siding')}${sel('beam','Beams for wide spans')}${sel('flr','Floors with no material picked')}</div></section>
 <section><h4>Systems</h4><div class="bgrid">${sel('hvac','Heating and cooling')}${sel('ins','Insulation')}${sel('wh','Water heater')}${sel('gas','Gas')}</div>${chk('laundry','Include washer and dryer')}</section>
 <section><h4>Land and utilities</h4><div class="bgrid">${sel('water','Water')}${B.water==='well'?numIn('wdepth','Well depth',10,'ft'):''}${sel('sewer','Wastewater')}${sel('etype','Power line')}${numIn('edist','Power line length',10,'ft')}${B.gas==='natural'?numIn('gdist','Gas line length',10,'ft'):''}${sel('clear','Trees on the lot')}${B.clear!=='none'?numIn('acres','Acres to clear',0.25):''}${sel('drive','Driveway')}${B.drive!=='none'&&!(r&&r.Q.drive)?numIn('dlen','Driveway length',5,'ft'):''}${r&&r.Q.pool?sel('pool','Pool type'):''}</div></section>
 <section><h4>Extras</h4><div class="bgrid">${numIn('ev','EV chargers')}${numIn('gen','Standby generators')}${numIn('solar','Solar',1,'kW')}</div></section>
 <section><h4>Design, builder and fees</h4><div class="bgrid">${sel('plans','House plans')}${sel('builder','Builder')}${B.builder!=='owner'?numIn('fee','Builder fee',1,'%'):''}${numIn('cont','Contingency',1,'%')}${sel('impact','Impact fees')}</div></section>
 <section><h4>Financing and land</h4>${chk('fin','Construction loan')}${B.fin?`<div class="bgrid">${numIn('rate','Interest rate',0.125,'%')}${numIn('months','Build time',1,'months')}${numIn('ltv','Amount borrowed',5,'%')}</div>`:''}<div class="bgrid">${numIn('land','Land price (optional)',1000,'$')}</div></section>`}
function resultHTML(r){if(!r)return '<p class="bmut">Loading prices…</p>';if(!r.Q.A)return '<div class="bempty"><b>Draw at least one room to see a budget.</b><p class="bmut">The budget measures the rooms, walls, doors, windows and fixtures in your plan.</p></div>';
 const G=Object.entries(r.groups).sort((a,b)=>b[1]-a[1]);const cols=['#ff5a3c','#2f6bff','#0f9d76','#a847d1','#d99100','#e0457b','#00a3c4','#6a4cff','#5d6d7e','#2b8a3e','#c2185b','#8b5e3c'];
 const tot=G.reduce((s,x)=>s+x[1],0)||1;
 const date=P&&P.updated?new Date(P.updated+'T12:00:00').toLocaleDateString('en-US',{month:'long',year:'numeric'}):null;
 const byG={};for(const l of r.L){(byG[l.g]=byG[l.g]||[]).push(l)}
 const ro=API.role()==='view';
 return `<div class="btot"><div><span class="bmut">Estimated cost to build</span><b>${money(r.total)}</b><span class="bmut">Likely range ${kMoney(r.lo)} to ${kMoney(r.hi)} · ${money(r.per)} per sq ft of living space</span></div><div class="bfacts"><span><b>${nf(r.Q.A)}</b> sq ft living</span>${r.Q.G?`<span><b>${nf(r.Q.G)}</b> sq ft garage</span>`:''}<span><b>${nf(r.Q.FP)}</b> sq ft foundation</span><span><b>${nf(r.Q.R)}</b> sq ft roof</span></div></div>
 <div class="bbar">${G.map(([g,v],i)=>`<i style="width:${v/tot*100}%;background:${cols[i%cols.length]}" title="${esc(g)} ${money(v)}"></i>`).join('')}</div>
 <div class="blegend">${G.map(([g,v],i)=>`<span><i style="background:${cols[i%cols.length]}"></i>${esc(g)} ${kMoney(v)}</span>`).join('')}</div>
 ${r.ests.length||r.Q.notes.length?`<p class="bnote">${r.Q.notes.map(esc).join(' ')} ${r.ests.length?'Some lines are estimated because they aren’t drawn yet: '+esc(r.ests.join(', '))+'. Draw them, or type the number in the Qty box.':''}</p>`:''}
 <table class="btab"><thead><tr><th>Item</th><th>Qty</th><th class="r">Each</th><th class="r">Total</th><th class="r">Your quote</th><th title="Leave out of the total"></th></tr></thead>
 ${Object.keys(byG).map(g=>`<tbody><tr class="bgh"><td colspan="6">${esc(g)}<span>${money(byG[g].filter(l=>!l.off).reduce((s,l)=>s+l.cost,0))}</span></td></tr>${byG[g].map(l=>`<tr class="${l.off?'off':''}${l.quote!=null?' q':''}"><td>${esc(l.n)}${l.note?`<small>${esc(l.note)}</small>`:''}</td><td class="nq"><input type="number" min="0" step="any" data-o="${l.id}" value="${+(+l.q).toFixed(l.q<10?1:0)}" ${ro?'disabled':''} title="Change the quantity"><span>${esc(l.u)}</span></td><td class="r">${uMoney(l.unit)}</td><td class="r">${l.off?'<s>'+money(l.cost)+'</s>':money(l.cost)}</td><td class="r"><input type="number" min="0" step="100" data-q="${l.id}" value="${l.quote??''}" placeholder="-" ${ro?'disabled':''} title="Got a real quote? Type it here and it replaces the estimate"></td><td><input type="checkbox" data-x="${l.id}" ${l.off?'':'checked'} ${ro?'disabled':''} title="Include in the total"></td></tr>`).join('')}</tbody>`).join('')}
 <tbody><tr class="bgh"><td colspan="6">Builder, contingency and financing</td></tr>
 ${r.soft.filter(s=>s.id!=='slope').map(s=>`<tr><td>${esc(s.n)}</td><td></td><td></td><td class="r">${money(s.cost)}</td><td></td><td></td></tr>`).join('')}
 <tr><td>Builder overhead and profit <small>${B.builder==='owner'?'You are the builder':esc(B.fee)+'% of construction'}</small></td><td></td><td></td><td class="r">${money(r.fee)}</td><td></td><td></td></tr>
 <tr><td>Contingency <small>${esc(B.cont)}% for surprises and changes</small></td><td></td><td></td><td class="r">${money(r.cont)}</td><td></td><td></td></tr>
 ${B.fin?`<tr><td>Construction loan interest and fees <small>${esc(B.ltv)}% borrowed at ${esc(B.rate)}% for ${esc(B.months)} months</small></td><td></td><td></td><td class="r">${money(r.fin)}</td><td></td><td></td></tr>`:''}
 <tr class="btotal"><td>Total to build</td><td></td><td></td><td class="r">${money(r.total)}</td><td></td><td></td></tr>
 ${r.land?`<tr><td>Land</td><td></td><td></td><td class="r">${money(r.land)}</td><td></td><td></td></tr><tr class="btotal"><td>Total with land</td><td></td><td></td><td class="r">${money(r.total+r.land)}</td><td></td><td></td></tr>`:''}</tbody></table>
 <p class="bmut bfoot">${date?`Material prices and wages updated ${esc(date)} from U.S. government data.`:'Using base prices.'} This is a planning estimate, not a bid. Real quotes from local builders usually land within about 15% to 25% of an estimate like this. <a href="#" data-a="src">How this is calculated</a></p>`}
function srcHTML(){const ppi=P&&P.ppi||{};const ks=Object.keys(ppi);const lm=ks.map(k=>ppi[k].latest).sort().pop();
 return `<div class="bsrc"><h4>How this budget is calculated</h4>
 <p><b>Quantities</b> come from your drawing: floor area by room type and flooring, wall lengths, the outside walls, the roof (with your roof pitch and a 1½ ft overhang), doors, windows and fixtures. Items not drawn yet are estimated from the size of the house and marked as estimates.</p>
 <p><b>Base prices</b> are national averages. Lines marked "NAHB 2024" are calibrated to the National Association of Home Builders' <i>Cost of Constructing a Home 2024</i> survey (average home 2,647 sq ft, construction cost $428,215). The others come from published 2026 national cost guides. Each line lists its source in the spreadsheet download.</p>
 <p><b>Material prices</b> move with the U.S. Bureau of Labor Statistics Producer Price Index for that material (lumber, drywall, concrete, copper wire, plumbing fixtures and more)${lm?`, latest month ${esc(lm)}`:''}.</p>
 <p><b>Labor</b> moves with the median hourly wage for that trade (carpenters, electricians, plumbers and so on) in your metro or rural area, from the BLS Occupational Employment and Wage Statistics${P&&P.wage&&P.wage.year?` (May ${P.wage.year})`:''}.</p>
 <p><b>Local price level</b> for materials and fees comes from the Bureau of Economic Analysis Regional Price Parities${R&&R.rppYear?` (${R.rppYear})`:''}. ZIP codes are matched to areas using Census Bureau ZIP code files.</p>
 <p><b>The likely range</b> combines each line's own low and high prices with a 5% to 8% swing for the overall market.</p>
 <p><b>Not included:</b> furniture, decor, moving costs, property taxes, utility bills, and local rules that a government source doesn't cover (some permit, impact and tap fees, special soil or flood work). Replace any line with a real quote when you get one.</p>
 <p class="bmut">All government data is public domain and refreshed automatically each month. Sources: U.S. Bureau of Labor Statistics, U.S. Bureau of Economic Analysis, U.S. Census Bureau, National Association of Home Builders.</p></div>`}

function ensureModal(){if($('#bud'))return;const d=document.createElement('div');d.id='bud';d.hidden=true;d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-label','Build budget');
 d.innerHTML=`<div class="bwrap"><div class="bhd"><h3>Build budget</h3><span class="bmut" id="budSub"></span><div class="bact"><button type="button" data-a="csv">Download spreadsheet</button><button type="button" data-a="close" aria-label="Close" class="bx">×</button></div></div><div class="bbody"><div class="bside" id="budChoices"></div><div class="bmain" id="budRes"></div></div></div>`;
 document.body.appendChild(d);
 d.addEventListener('click',e=>{const a=e.target.closest('[data-a]');if(e.target===d){close();return}if(!a)return;e.preventDefault();if(a.dataset.a==='close')close();else if(a.dataset.a==='csv')csv();else if(a.dataset.a==='src'){showSrc=!showSrc;rerender()}});
 d.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 d.addEventListener('change',onEdit);d.addEventListener('input',e=>{if(e.target.matches('input[type=number],input[data-b=zip]'))onEdit(e,true)})}
function onEdit(e,typing){const t=e.target;if(API.role()==='view'){if(t.matches('input,select'))API.toast('You have view-only access to this plan.');return}
 let ch=false;
 if(t.dataset.b){const k=t.dataset.b;let v=t.type==='checkbox'?t.checked:t.type==='number'?(t.value===''?'':+t.value):t.value;if(k==='zip'){v=String(v).replace(/\D/g,'').slice(0,5);if(typing&&v.length<5&&v.length>0)return}B[k]=v;ch=true;if(k==='zip')return lookupZip().then(()=>{save();rerender(true)})}
 if(t.dataset.o){const v=t.value;B['o_'+t.dataset.o]=v===''?null:+v;ch=true}
 if(t.dataset.q){const v=t.value;B['q_'+t.dataset.q]=v===''?null:+v;ch=true}
 if(t.dataset.x){B['x_'+t.dataset.x]=t.checked?null:true;ch=true}
 if(ch){save();if(!typing||t.type!=='number')rerender(true);else{clearTimeout(rerender.t);rerender.t=setTimeout(()=>rerender(true),500)}}}
function clean(o){const out={};for(const k in o){const v=o[k];if(v===null||v===undefined||v==='')continue;if(!/^[A-Za-z0-9_]{1,40}$/.test(k))continue;if(typeof v==='string')out[k]=v.slice(0,40);else if(typeof v==='number'&&isFinite(v))out[k]=v;else if(typeof v==='boolean')out[k]=v}return out}
function save(){clearTimeout(saveT);saveT=setTimeout(()=>{const db=API.db();if(!db)return;const d=clean(B);db.doc('settings/budget').set(d).catch(()=>{})},600)}
function rerender(keepFocus){if(!openNow){API.budgetChanged&&API.budgetChanged();return}
 const r=compute();const ae=document.activeElement;const key=ae&&(ae.dataset.b||ae.dataset.o&&'o'+ae.dataset.o||ae.dataset.q&&'q'+ae.dataset.q);const ss=ae&&ae.selectionStart;
 const ch=$('#budChoices'),rs=$('#budRes');const st=rs.scrollTop,cst=ch.scrollTop;
 ch.innerHTML=choicesHTML(r);rs.innerHTML=(showSrc?srcHTML():'')+resultHTML(r);rs.scrollTop=st;ch.scrollTop=cst;
 $('#budSub').textContent=r&&r.rg.name?r.rg.name:'';
 if(keepFocus&&key){const sel=ae.dataset.b?`[data-b="${key}"]`:ae.dataset.o?`[data-o="${ae.dataset.o}"]`:`[data-q="${ae.dataset.q}"]`;const n=document.querySelector('#bud '+sel);if(n){n.focus();try{if(ss!=null&&n.setSelectionRange)n.setSelectionRange(ss,ss)}catch(e){}}}
 const ro=API.role()==='view';document.querySelectorAll('#budChoices input,#budChoices select').forEach(n=>n.disabled=ro);
 API.budgetChanged&&API.budgetChanged()}
function open(){ensureModal();openNow=true;$('#bud').hidden=false;document.body.classList.add('budopen');$('#budRes').innerHTML='<p class="bmut">Loading prices…</p>';load().then(()=>{rerender();$('#bud .bx').focus()})}
function close(){openNow=false;const d=$('#bud');if(d)d.hidden=true;document.body.classList.remove('budopen')}

function normalize(d){const o={...DEF};for(const k in d){const v=d[k];if(!/^[A-Za-z0-9_]{1,40}$/.test(k))continue;
  if(/^[oq]_/.test(k)){if(typeof v==='number'&&isFinite(v)&&v>=0)o[k]=v;continue}
  if(/^x_/.test(k)){if(v===true)o[k]=true;continue}
  if(!(k in DEF))continue;const dv=DEF[k];
  if(typeof dv==='number'){const n=+v;if(isFinite(n)&&n>=0&&n<1e9)o[k]=n}
  else if(typeof dv==='boolean')o[k]=v===true;
  else if(k==='zip')o[k]=String(v).replace(/\D/g,'').slice(0,5);
  else if(k==='st')o[k]=/^[A-Z]{2}$/.test(v)?v:'';
  else if(OPT[k]&&OPT[k].some(x=>x[0]===String(v)))o[k]=String(v)}
 return o}
window.__dhBudget={open,close,
 onData(d){B=normalize(d||{});const z=B.zip;if(C)lookupZip().then(()=>rerender(true));else rerender(true)},
 summary(){if(!C){load();return null}const r=compute();return r&&r.Q.A?{total:r.total,lo:r.lo,hi:r.hi,per:r.per,place:r.rg.name,A:r.Q.A}:null},
 itemsChanged(){if(openNow){clearTimeout(rerender.i);rerender.i=setTimeout(()=>rerender(true),400)}},
 _compute:compute,_B:()=>B};
})();
