import { calculateDailyAds as compute } from "./lib/dailyAds.ts";
import { daysInPlanMonth, PEAK_STORAGE_MULTIPLIER } from "./lib/salesPlan.ts";

const el=id=>document.getElementById(id), show=(id,v)=>el(id).textContent=v, put=(id,v)=>el(id).innerHTML=v, val=id=>el(id).valueAsNumber;
let rounds=[10,20,30,50,60,80,100,150,200],ccy='USD';
const fm=(n,d=2)=>n==null||!Number.isFinite(n)?'—':n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}),qty=n=>n==null?'—':n.toLocaleString('en-US',{maximumFractionDigits:2}),money=n=>n==null?'—':(n<-.0000001?'−':'')+({USD:'$',CAD:'C$',GBP:'£',EUR:'€',JPY:'¥'}[ccy])+fm(Math.abs(n)),pc=n=>n==null?'—':fm(100*n)+'%',delta=n=>(n>0.000001?'+':'')+money(n),cls=n=>n<-.0000001?'neg':'pos',fix=v=>Math.round(v*1e9)/1e9;
const kpis=(id,items)=>put(id,items.map(([label,v,n,k])=>'<div class="kpi '+(k||'')+'"><span>'+label+'</span><b>'+v+'</b><small>'+n+'</small></div>').join(''));
const mini=(id,items)=>put(id,items.map(([key,v])=>'<div><span>'+key+'</span><b>'+v+'</b></div>').join(''));
const lines=(id,items)=>put(id,items.map(([key,v,color])=>'<div class="line"><span>'+key+'</span><b class="'+(color||'')+'">'+v+'</b></div>').join(''));
const blank=(id,yes)=>el(id).hidden=!!yes, idVal=id=>el(id).value, on=(id,handler)=>el(id).addEventListener('click',handler);
const fields=[['price','实际成交价',24.99],['buy','采购成本 / 件',3.84],['first','头程成本 / 件',0.61],['stock','仓储费 / 件（淡季）',0],['fba','FBA 配送费 / 件',5.52],['comm','Amazon 佣金率（%）',15],['commission','Amazon 佣金 / 件'],['ret','预计退货损失 / 件',0.80],['other','其他单件变动成本率（%）',3.7],['variable','其他变动成本 / 件'],['normal','单件 Break-even CPO/CPA'],['peak','当月单件保本 CPO/CPA']];
const rowNames=['目标日销','目标自然单占比','CPO','CPC'];
const fixedHtml=specs=>specs.map(([id,label,v])=>v==null?'<div class="field">'+label+'<output id="'+id+'">—</output></div>':'<label>'+label+'<input type="number" required step="any" min="'+(id==='price'?'0.000001':'0')+'" '+(label.includes('%')?'max="100"':'')+' id="'+id+'" value="'+v+'"></label>').join('');
put('fields',fixedHtml(fields));
const mdl=[['30, 60',rounds],['40, 60',[20,30,40,50,60,70,80,100]],['10.2',[6,8,10,10.2,12,14]],['0.53',[.4,.5,.53,.6,.7,.8]]];
put('combos',mdl.map(([v,a],i)=>'<div><label>'+rowNames[i]+['（件）','（%）',' / 广告单成本',' / 点击单价'][i]+'<input id="multi'+i+'" maxlength="220" value="'+v+'"></label><div class="chips">'+a.map(n=>'<button data-i="'+i+'" data-val="'+n+'">'+n+(i===1?'%':'')+'</button>').join('')+'</div>').join(''));
const start=[[60,60,10.2,.53]];
const infoIds=['month','sku','currency','name','override',...fields.filter(r=>r.length===3).map(r=>r[0])];
let next=0, plans=[],result=[],valid=[],base=null,ref=1,focus=1,modified=false,only=false,undo=null,saveKey='daily-ad-sales-v2',tim;
function toast(message) {
  show("toast", message);
  const frame = window.frameElement;
  // The same-origin frame expands to its content, so anchor feedback to the visible area.
  const below = frame ? frame.getBoundingClientRect().bottom - window.parent.innerHeight : 0;
  el("toast").style.bottom = Math.max(0, below) + 24 + "px";
  blank("toast", false);
  clearTimeout(tim);
  tim = setTimeout(() => blank("toast", true), 2700);
}
function create(values,m=true){return {id:++next,values:values.map(String),selected:m}}
function letter(n){let a='';for(;n>0;n=Math.floor((n-1)/26))a=String.fromCharCode(65+(n-1)%26)+a;return a}
const label=p=>letter(p.id),planDesc=p=>label(p)+' · '+qty(p.q)+' 件',selected=()=>plans.filter(p=>p.selected);
const snapshot=()=>({params:Object.fromEntries(infoIds.map(id=>[id,idVal(id)])),plans,ref,focus,only,next,modified});
function backup(){undo=JSON.stringify(snapshot());blank('undo',false)}
function restore(obj){
 if(!obj||!Array.isArray(obj.plans)||!obj.plans.length||obj.plans.length>500||!obj.plans.every(p=>Number.isSafeInteger(p.id)&&p.id>0&&p.id<1000000&&Array.isArray(p.values)&&p.values.length===4)||!Number.isSafeInteger(obj.next)||!obj.params)throw Error('Invalid data');
 for(let id of infoIds)el(id).value=String(obj.params[id]??'');
 next=Math.max(obj.next,...obj.plans.map(p=>p.id));plans=obj.plans.map(p=>({id:p.id,values:p.values.map(v=>String(v)),selected:!!p.selected}));ref=obj.ref;focus=obj.focus;modified=!!obj.modified;only=!!obj.only;el('only').checked=only;blank('extra',!idVal('override'));show('moreBase',el('extra').hidden?'产品名称与当月费用率':'收起更多信息');el('moreBase').setAttribute('aria-expanded',!el('extra').hidden);build();
}
function init(){
 document.querySelectorAll('input:not([type=checkbox])').forEach(e=>e.value=e.defaultValue);
 el('currency').selectedIndex=0;next=0;plans=start.map(r=>create(r));ref=1;focus=1;modified=false;only=false;el('only').checked=false;
 blank('extra',true);show('moreBase','产品名称与当月费用率');el('moreBase').setAttribute('aria-expanded','false');toggleBatch(false);build();
}
const outs=['自然销量','广告销量','日点击量','Ad CVR','ACoS','TACoS','日广告花费','日订单毛利','日订单毛利率'];
function build(){
 put('planRows',plans.map(p=>'<tr id="r'+p.id+'" data-id="'+p.id+'"><td><label><input type="checkbox" aria-label="选择方案 '+label(p)+'" '+(p.selected?'checked':'')+'>'+label(p)+'</label></td>'+rowNames.map((v,i)=>'<td class="entry" data-label="'+['日销','自然占比 %','CPO','CPC'][i]+'"><input type="number" data-col="'+i+'" aria-label="方案 '+label(p)+' '+v+'" required min="0" step="any" '+(i===1?'max="100"':'')+'></td>').join('')+outs.map((k,i)=>'<td data-label="'+k+'" class="out '+(i===6?'cash':i===8?'rate':'')+'"></td>').join('')+'<td class="ops"><button data-action="clone" aria-label="复制方案 '+label(p)+'">复制</button><button data-action="remove" aria-label="删除方案 '+label(p)+'" '+(plans.length===1?'disabled':'')+'>删除</button></td></tr>').join(''));
 for(const p of plans)el('r'+p.id).querySelectorAll('[data-col]').forEach((v,i)=>v.value=p.values[i]);
 draw();
}
function basis(){
 ccy=idVal('currency');const invalid=Array.from(document.querySelectorAll('#basic input')).find(v=>!v.validity.valid);
 if(invalid||!daysInPlanMonth(idVal('month'))){
  for(const id of ['commission','normal','peak','variable','storage'])show(id,'—');
  show('basis','基础信息待完善');show('baseError','请检查'+(invalid?'“'+invalid.parentElement.textContent.trim()+'”':'月份')+'。成交价须大于 0，费用不可为负，百分比须在 0 至 100 之间。');
  blank('baseError',false);return null
 }
 blank('baseError',true);
 const a={productName:idVal('name'),productId:idVal('sku'),currency:ccy,actualSellingPrice:val('price'),productCostPerUnit:val('buy'),storageCostPerUnit:val('stock'),fbaFeePerUnit:val('fba'),firstMileCostPerUnit:val('first'),referralFeeRate:val('comm')/100,expectedRefundLossPerUnit:val('ret'),otherVariableCostRate:val('other')/100};
 const month=idVal('month'),override=idVal('override')===''?null:val('override')/100;
 const run=(q,s,cpo,cpc)=>compute(a,month,q,s/100,cpo,cpc,override),m=run(1,100,0,0).m;
 for(const [id,v] of Object.entries({commission:m.referralFeePerUnit,normal:m.breakEvenCpo,peak:m.monthlyBreakEvenCpo,variable:m.otherVariableCostPerUnit,storage:a.storageCostPerUnit*m.storageMultiplier})){
 show(id,money(v));el(id).title=ccy+' '+qty6(v);el(id).className=v<0?'neg':id==='peak'?'positive':''}
 show('basis','当月仓储系数 × '+m.storageMultiplier+'，仓储费 '+money(a.storageCostPerUnit*m.storageMultiplier)+'/件。'+(override===null?'其他变动成本率 ':'已覆盖当月其他费用率 ')+pc(m.effectiveOtherVariableCostRate)+'。单件保本值按未四舍五入的成本计算。');
 return {run,a,m,month}
}
const qty6=v=>Number(v.toFixed(8)).toString();
function evaluate(p){
 const tr=el('r'+p.id),boxes=[...tr.querySelectorAll('[data-col]')],x=boxes.map(v=>v.valueAsNumber);
 let invalid=boxes.findIndex(b=>!b.validity.valid),msg=invalid>=0?rowNames[invalid]+'待修正':'';
 if(!msg&&x[0]>0&&x[1]<100&&(!x[2]||!x[3])){msg='有广告销量，CPO 和 CPC 须大于 0';invalid=!x[2]?2:3}
 boxes.forEach((b,i)=>b.setAttribute('aria-invalid',i===invalid?'true':'false'));
 tr.querySelector('input[type=checkbox]').checked=p.selected;tr.hidden=only&&!p.selected;tr.className=p.selected?'':'off';const cells=tr.querySelectorAll('.out');
 tr.cells[3].classList.remove('warnC');tr.cells[3].title='';
 if(!base||msg){cells.forEach(c=>c.textContent='—');cells[0].textContent='待核';return {...p,msg:msg||'基础信息待补'};}
 const t=base.run(...x),m=t.m;
 if(t.ad>0&&t.cpo>t.be){tr.cells[3].classList.add('warnC');tr.cells[3].title='该行 CPO 高于单件保本值'}
 const display=[qty(t.nat),qty(t.ad),qty(t.click),pc(m.adCvr),pc(m.acos),pc(m.tacos),money(t.sp),money(t.gp),pc(m.profitMargin)];
 cells.forEach((c,i)=>{c.textContent=display[i];c.classList.toggle('neg',(i>=7&&t.gp<0)||(i===3&&m.adCvr>1));c.classList.toggle('pos',i>=7&&t.gp>0)});
 return {...p,...t,msg:''}
}
function options(id,arr,want){
 const s=arr.map(p=>'<option value="'+p.id+'">'+planDesc(p)+'</option>').join('');
 if(el(id).innerHTML!==s)put(id,s);
 const v=arr.some(p=>p.id===want)?want:arr[0]?.id;
 if(v!=null)el(id).value=String(v);return v??null;
}
function draw(){
 base=basis();result=plans.map(evaluate);valid=result.filter(p=>p.selected&&!p.msg);
 let sel=selected().length;el('all').checked=sel===plans.length;el('all').indeterminate=!!sel&&sel!==plans.length;
 show('count','已选 '+sel+' / '+plans.length+' 套');blank('empty',!(only&&!sel));show('demo',modified?'自定义试算':'演示数据');
 show('compareTip',!sel?'请勾选要导出的方案':plans.length===1?'新增方案后可对比花费与毛利':'下方对比 '+valid.length+' 套有效方案');
 el('duplicate').disabled=!sel;el('export').disabled=!sel||valid.length!==sel;
 const invalids=result.filter(v=>v.msg),bad=result.filter(v=>v.m?.adCvr>1);
 let tips=[];
 if(invalids.length&&base)tips.push('请检查 '+invalids.slice(0,4).map(v=>label(v)+'（'+v.msg+'）').join('、')+'。未完成行不纳入对比。');
 if(bad.length)tips.push('方案 '+bad.slice(0,8).map(label).join('、')+' 的 Ad CVR 超过 100%，请核对 CPO 和 CPC。');
 if(result.some(v=>v.ad>0&&v.cpo>v.be))tips.push('橙色下划线表示 CPO 高于当月单件保本值，整款盈亏请看日订单毛利率。');
 show('rowAlert',tips.join(' '));blank('rowAlert',!tips.length);
 ref=options('ref',valid,ref);const opts=result.filter(v=>!v.msg);focus=options('focus',opts,focus);el('ref').disabled=!valid.length;blank('look',!opts.length);comparison();detail();
 if(!el('builder').hidden)combos(false)
}
function comparison(){
 blank("compare",plans.length<2);
 blank('compEmpty',!!valid.length);blank('compArea',!valid.length);if(!valid.length)return;
 const pivot=valid.find(v=>v.id===ref)||valid[0],winner=(arr,score)=>arr.reduce((w,t)=>!w||score(t)>score(w)?t:w,null),best=winner(valid,v=>v.gp),rate=winner(valid.filter(v=>v.m.profitMargin!=null),v=>v.m.profitMargin),cheap=winner(valid.filter(v=>v.q>0),v=>-v.sp);
 kpis('kpis',[['日订单毛利最高',money(best.gp),planDesc(best)],['日订单毛利率最高',rate?pc(rate.m.profitMargin):'—',rate?planDesc(rate):'无销量'],['日广告花费最低',cheap?money(cheap.sp):'—',cheap?planDesc(cheap):'无销量']]);
 const group=new Map();for(let v of valid){if(!group.has(v.q))group.set(v.q,[]);group.get(v.q).push(v)}
 const pair=[group.get(pivot.q),...group.values()].find(a=>a?.length>1&&a[0].q>0);
 let msg=valid.length===1?'当前只选了一个方案。再勾选一行即可比较日广告费和毛利差额。':'不同日销下，日毛利反映每天赚多少钱，毛利率反映每一元销售额能留下多少。';
 if(pair){const lo=winner(pair,v=>-v.sp),hi=winner(pair,v=>v.sp);
 msg='同为日销 '+qty(lo.q)+' 件，'+(hi.sp-lo.sp>.00001?'方案 '+label(lo)+' 比方案 '+label(hi)+' 每天少花 '+money(hi.sp-lo.sp)+' 广告费，日订单毛利多 '+money(lo.gp-hi.gp)+'，毛利率高 '+fm(100*(lo.m.profitMargin-hi.m.profitMargin))+' 个百分点。':'各方案日广告费相同。单独调整 CPC 会改变点击量与 Ad CVR，广告花费由广告销量与 CPO 决定。');}
 if(best.gp<0)msg+=' 已选方案均亏损。';
 show('insight',msg);const sorted=valid.slice(0,12);
 for(const [id,key] of [['spends','sp'],['profits','gp']]){
 const top=Math.max(.00001,...sorted.map(t=>Math.abs(t[key])));
 put(id,sorted.map(t=>'<div class="bar"><span>'+planDesc(t)+'</span><div class="track '+(t[key]<0?'loss':key==='gp'?'profit':'')+'"><i style="width:'+100*Math.abs(t[key])/top+'%"></i></div><b class="'+(t[key]<0?'neg':'')+'">'+money(t[key])+'</b></div>').join('')+(valid.length>12?'<span class="hint">图示前 12 套，下表列出全部已选方案。</span>':''));
 }
 put('deltaRows',valid.map(t=>'<tr><td>'+label(t)+(t.id===pivot.id?' · 基准':'')+'</td>'+[qty(t.q),money(t.sale),money(t.sp),delta(t.sp-pivot.sp),money(t.gp),delta(t.gp-pivot.gp),t.m.profitMargin==null||pivot.m.profitMargin==null?'—':fm(100*(t.m.profitMargin-pivot.m.profitMargin))+' 个百分点',money(t.sp*7),money(t.m.adSpend),money(t.m.monthlyProfit)].map(v=>'<td>'+v+'</td>').join('')+'</tr>').join(''));
}

function detail(){
 const t=result.find(p=>p.id===focus&&!p.msg);if(!t)return;
 const m=t.m,d=m.days;show('monthTitle',m.month+' · '+d+' 天');
 lines('breakdown',[['日销售额',money(t.sale)],['采购成本',money(m.productCostTotal/d)],['头程成本',money(m.firstMileCostTotal/d)],['FBA 配送费',money(m.fbaCostTotal/d)],['Amazon 佣金',money(m.referralFeeTotal/d)],['仓储费',money(m.storageCostTotal/d)],['预计退货损失',money(m.expectedRefundLossTotal/d)],['其他变动成本',money(m.promotionCostTotal/d)],['广告前毛利',money(t.before)],['日广告花费',money(t.sp)],['日订单毛利',money(t.gp),cls(t.gp)]]);
 lines('monthly',[['当月销量',qty(m.monthlyUnits)+' 件'],['自然销量',qty(m.naturalUnits)+' 件'],['广告销量',qty(m.adUnits)+' 件'],['广告点击量',qty(m.adClicks)+' 次'],['销售额',money(m.salesRevenue)],['广告销售额',money(m.adSales)],['月推广费用（其他变动成本）',money(m.promotionCostTotal)],['广告前毛利',money(m.profitBeforeAds)],['广告费',money(m.adSpend)],['当月订单毛利',money(m.monthlyProfit),cls(m.monthlyProfit)],['订单毛利率',pc(m.profitMargin)]]);
 show('judge',t.q===0?'当日暂停销售。':t.ad===0?'全自然成交，广告费与点击量为 0，Ad CVR 和 ACoS 不适用。':'方案 '+label(t)+' 按日销 '+qty(t.q)+' 件测算，当月单件保本 CPO 为 '+money(t.be)+'，预计每天'+(t.gp<0?'亏损 ':'盈利 ')+money(Math.abs(t.gp))+'。');
}
function addRows(rows,at=plans.length){
 if(!rows.length)return;if(plans.length+rows.length>500)return toast('一次最多保留 500 个方案，请减少组合。');
 backup();modified=true;const news=rows.map(v=>create(v));plans.splice(at,0,...news);focus=news[0].id;build();
 const tr=el('r'+focus);tr.scrollIntoView({block:'nearest'});if(news.length===1){const k=tr.querySelector('[data-col]');k.focus({preventScroll:true});k.select()}
}
function combos(commit){
 const fields=mdl.map((_,i)=>[...new Set(idVal('multi'+i).trim().split(/[,，、;；\s]+/).filter(Boolean).map(v=>Number(v.replace(/[％%]$/,''))))]);
 for(const b of document.querySelectorAll('.chips button')){let a=fields[+b.dataset.i].includes(+b.dataset.val);b.classList.toggle('on',a);b.setAttribute('aria-pressed',a)}
 const count=fields.reduce((n,v)=>n*v.length,1),numValid=fields.every((vs,i)=>vs.every(n=>Number.isFinite(n)&&n>=0&&(i!==1||n<=100)));
 const taken=new Set(plans.filter(p=>p.values.every(x=>x!=='')).map(p=>p.values.map(Number).join('|')));const fresh=[];let old=0,skip=0;
 if(count>0&&count<=2000&&numValid){
 for(let q of fields[0])for(let s of fields[1])for(let cpo of fields[2])for(let cpc of fields[3]){
 let v=[q,s,cpo,cpc];if(q>0&&s<100&&(!cpo||!cpc)){skip++;continue}if(taken.has(v.join('|'))){old++;continue}fresh.push(v)
 }}
 let error=!count?'每项至少填写一个数值。':!numValid?'请检查数值，比例限 0 至 100。':count>2000||fresh.length+plans.length>500?'组合较多，请缩小选择范围，使总方案数不超过 500。':'';
 show('batchTip',error||'将新增 '+fresh.length+' 套，已跳过 '+old+' 套重复方案、'+skip+' 套无效方案。');el('generate').disabled=!!error||!fresh.length;
 if(commit&&!error&&fresh.length){toggleBatch(false);addRows(fresh);toast('已新增并勾选 '+fresh.length+' 套方案')}
}
function toggleBatch(open){blank('builder',!open);el('batch').setAttribute('aria-expanded',open);show('batch',open?'收起组合':'批量组合');if(open)combos(false)}
el('builder').addEventListener('click',e=>{const b=e.target.closest('button[data-i]');if(!b)return;let k=el('multi'+b.dataset.i),v=+b.dataset.val;
 let a=k.value.trim().split(/[,，、;；\s]+/).filter(Boolean).map(u=>Number(u.replace(/[％%]$/,'')));k.value=(a.includes(v)?a.filter(x=>x!==v):[...a,v]).join(', ');combos(false)});
on('batch',()=>toggleBatch(el('builder').hidden));on('cancel',()=>toggleBatch(false));on('generate',()=>combos(true));
on('add',()=>addRows([[60,60,10.2,.53]]));on('duplicate',()=>addRows(selected().map(p=>p.values)));
on('undo',()=>{if(!undo)return;restore(JSON.parse(undo));undo=null;blank('undo',true)});
on('reset',()=>{backup();init();toast('已恢复演示数据，可点击撤销')});
on('moreBase',()=>{const open=el('extra').hidden;blank('extra',!open);el('moreBase').setAttribute('aria-expanded',open);show('moreBase',open?'收起更多信息':'产品名称与当月费用率')});
el('planRows').addEventListener('click',e=>{
 const b=e.target.closest('button[data-action]');if(!b)return;const id=+b.closest('tr').dataset.id,i=plans.findIndex(p=>p.id===id);
 if(b.dataset.action==='clone')addRows([plans[i].values],i+1);
 if(b.dataset.action==='remove'&&plans.length>1){backup();plans.splice(i,1);modified=true;build()}
});
document.addEventListener('input',e=>{
 const k=e.target;if(k.closest('#builder')){combos(false);return}
 if(k.id==='focus'){focus=+k.value;detail();return}
 if(k.id==='ref'){ref=+k.value;comparison();return}
 if(k.id==='all'){for(let t of plans)t.selected=k.checked;if(!k.checked)el('only').checked=only=false;draw();return}
 if(k.id==='only'){only=k.checked;draw();return}
 if(k.closest('#planRows')){
  const p=plans.find(p=>p.id===+k.closest('tr').dataset.id);
  if(k.type==='checkbox'){p.selected=k.checked;draw();return}
  p.values[+k.dataset.col]=k.value;focus=p.id;
 }
 modified=true;draw()
});
on('save',()=>{try{localStorage.setItem(saveKey,JSON.stringify(snapshot()));blank('load',false);toast('已保存到当前浏览器')}catch{toast('浏览器不允许本地保存，请导出已选方案')}});
on('load',()=>{try{const x=JSON.parse(localStorage.getItem(saveKey));backup();restore(x);toast('已读取本机方案')}catch{toast('无法读取，请检查已保存的数据')}});
try{blank('load',!localStorage.getItem(saveKey))}catch{}


// Generate a self-contained .xlsx in the browser. No user inputs leave the page.
function packageXlsx(entries){
 const enc=new TextEncoder(), parts=[], central=[], table=new Uint32Array(256);
 for(let j=0;j<256;j++){let a=j;for(let k=0;k<8;k++)a=(a>>>1)^((a&1)?0xedb88320:0);table[j]=a}
 let offset=0,dirSize=0;
 for(const [path,xml] of Object.entries(entries)){
  const name=enc.encode(path),b=enc.encode(xml),n=b.length;
  let crc=0xffffffff;for(const x of b)crc=(crc>>>8)^table[(crc^x)&255];crc=(crc^0xffffffff)>>>0;
  const local=new Uint8Array(30),d=new DataView(local.buffer);
  d.setUint32(0,0x04034b50,true);d.setUint16(4,20,true);d.setUint16(6,2048,true);d.setUint16(12,0x5c21,true);
  d.setUint32(14,crc,true);d.setUint32(18,n,true);d.setUint32(22,n,true);d.setUint16(26,name.length,true);
  const c=new Uint8Array(46),v=new DataView(c.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);c.set(local.subarray(4),6);v.setUint32(42,offset,true);
  parts.push(local,name,b);central.push(c,name);dirSize+=c.length+name.length;offset+=local.length+name.length+n;
 }
 const tail=new Uint8Array(22),f=new DataView(tail.buffer),cnt=Object.keys(entries).length;
 f.setUint32(0,0x06054b50,true);f.setUint16(8,cnt,true);f.setUint16(10,cnt,true);f.setUint32(12,dirSize,true);f.setUint32(16,offset,true);
 return new Blob([...parts,...central,tail],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function exportWorkbook(list,pivot,info){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rns='http://schemas.openxmlformats.org/officeDocument/2006/relationships',xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const x=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const col=n=>String.fromCharCode(65+n);
 function cell(addr,value,s=0,f=''){
  const t='<c r="'+addr+'" s="'+s+'"';
  if(typeof value==='number'&&!Number.isFinite(value))throw Error('金额过大');
  if(f)return t+(typeof value==='number'?'':' t="str"')+'><f>'+x(f)+'</f><v>'+x(value)+'</v></c>';
  if(value==null)return t+'/>';
  if(typeof value==='number')return t+'><v>'+value+'</v></c>';
  return t+' t="inlineStr"><is><t xml:space="preserve">'+x(value)+'</t></is></c>';
 }
 const row=(n,content,height=24)=>'<row r="'+n+'" ht="'+height+'" customHeight="1">'+content+'</row>';
 const width=arr=>'<cols>'+arr.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols>';
 const merge=arr=>'<mergeCells count="'+arr.length+'">'+arr.map(a=>'<mergeCell ref="'+a+'"/>').join('')+'</mergeCells>';
 const test=(range,kind,min,max,msg,allow=false)=>'<dataValidation type="'+kind+'" operator="'+(max!=null?'between':'greaterThanOrEqual')+'" showErrorMessage="1" errorTitle="请检查输入" error="'+x(msg)+'" allowBlank="'+(allow?1:0)+'" sqref="'+range+'"><formula1>'+min+'</formula1>'+(max!=null?'<formula2>'+max+'</formula2>':'')+'</dataValidation>';
 const checks=v=>'<dataValidations count="'+v.length+'">'+v.join('')+'</dataValidations>';
 const sheet=(w,rs,merges,validation,wide=false)=>xml+'<worksheet xmlns="'+ns+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0" zoomScale="'+(wide?85:95)+'">'+(wide?'<pane xSplit="5" ySplit="6" topLeftCell="F7" activePane="bottomRight" state="frozen"/><selection pane="topRight" activeCell="F1" sqref="F1"/><selection pane="bottomLeft" activeCell="A7" sqref="A7"/><selection pane="bottomRight" activeCell="F7" sqref="F7"/>':'<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="B4" sqref="B4"/>')+'</sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/>'+width(w)+'<sheetData>'+rs.join('')+'</sheetData>'+(wide?'<autoFilter ref="A6:W'+(6+list.length)+'"/>':'')+merge(merges)+checks(validation)+'<pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.15" footer="0.15"/><pageSetup orientation="'+(wide?'landscape':'portrait')+'" paperSize="'+(wide?8:9)+'" fitToWidth="1" fitToHeight="0"/></worksheet>';
 const font=(color,bold=false,size=10)=>'<font>'+(bold?'<b/>':'')+'<sz val="'+size+'"/><color rgb="FF'+color+'"/><name val="Microsoft YaHei"/></font>';
 const fonts=[font('1B3547'),font('FFFFFF',true,14),font('FFFFFF',true),font('0050AB'),font('005D52',true),font('476577'),font('13704D')];
 const fills=['102E42','23665D','FFF3C9','E7F5F0','EEF4F7','FCFDFE'].map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>');
 const formats=['#,##0.00;[Red](#,##0.00);0.00','0.00%;[Red](0.00%);0.00%','yyyy-mm','0.00" 个百分点";[Red](0.00)" 个百分点";0.00" 个百分点"','#,##0.00##;[Red](#,##0.00##);0.00'];
 const defs=[[0,0,0,'left'],[1,2,0,'left'],[2,3,0,'center'],[5,6,0,'left'],[3,4,0,'left'],[3,4,168],[3,4,165],[3,4,166],[0,0,164],[0,0,165],[4,5,164],[4,5,165],[0,6,0,'left'],[0,0,0,'center'],[0,0,167],[6,6,164],[6,6,166],[6,6,0,'center'],[0,0,0],[4,5,0,'center'],[0,0,168],[2,2,0,'center']];
 const xf=defs.map(([fo,fi,n,al])=>'<xf numFmtId="'+n+'" fontId="'+fo+'" fillId="'+fi+'" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="'+(al||'right')+'" vertical="center" wrapText="1"'+(al==='center'?'':' indent="1"')+'/></xf>');
 const styles=xml+'<styleSheet xmlns="'+ns+'"><numFmts count="'+formats.length+'">'+formats.map((f,i)=>'<numFmt numFmtId="'+(164+i)+'" formatCode="'+x(f)+'"/>').join('')+'</numFmts><fonts count="'+fonts.length+'">'+fonts.join('')+'</fonts><fills count="'+(fills.length+2)+'"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+fills.join('')+'</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+defs.length+'">'+xf.join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

 const a=info.a,m=info.m,[year,month]=info.month.split('-').map(Number),serial=Date.UTC(year,month-1,1)/86400000+25569-(year===1900&&month<3?1:0);
 const params=[
 ['ASIN / SKU',a.productId,4,'当前产品标识。'],
 ['产品名称',a.productName,4,'所有方案共用同一组产品成本。'],
 ['币种',a.currency,13,'金额单位，修改币种不会进行汇率换算。'],
 ['测算月份',serial,7,'输入该月的 1 日，例如 2026/12/1。仓储费和当月天数联动。'],
 ['实际成交价',a.actualSellingPrice,5,'按每件售出商品的成交价格计算。'],
 ['采购成本 / 件',a.productCostPerUnit,5,'每件采购金额。'],
 ['头程成本 / 件',a.firstMileCostPerUnit,5,'填单件头程成本，未发生可填 0。'],
 ['仓储费 / 件（淡季）',a.storageCostPerUnit,5,'填写基础仓储费，当月仓储费自动套用月份系数。'],
 ['FBA 配送费 / 件',a.fbaFeePerUnit,5,'每件配送费用。'],
 ['Amazon 佣金率',a.referralFeeRate,6,'直接输入百分比，例如 15%。'],
 ['预计退货损失 / 件',a.expectedRefundLossPerUnit,5,'填每件售出商品分摊的预计退货损失，不再乘退货率。'],
 ['其他单件变动成本率',a.otherVariableCostRate,6,'例如 3.7%。不重复计入广告花费。'],
 ['当月其他费用率（可选）',idVal('override')===''?null:val('override')/100,6,'留空沿用基础费率，输入 0% 表示当月无此费用。'],
 ['旺季仓储系数',PEAK_STORAGE_MULTIPLIER,5,'与销售推广计划使用相同的仓储系数。'],
 ['旺季开始月份',10,5,'从该月起至 12 月使用旺季仓储系数，其余取 1。'],
 ['当月仓储系数',m.storageMultiplier,8,'根据测算月份计算。','IF(MONTH(B7)>=B18,B17,1)'],
 ['生效其他变动成本率',m.effectiveOtherVariableCostRate,9,'当月有单独费率时优先使用。','IF(ISNUMBER(B16),B16,B15)'],
 ['Amazon 佣金 / 件',m.referralFeePerUnit,20,'实际成交价 × 佣金率。','B8*B13'],
 ['其他变动成本 / 件',m.otherVariableCostPerUnit,20,'实际成交价 × 生效费率。','B8*B20'],
 ['当月仓储费 / 件',a.storageCostPerUnit*m.storageMultiplier,20,'淡季仓储费 × 当月仓储系数。','B11*B19'],
 ['单件 Break-even CPO/CPA',m.breakEvenCpo,10,'淡季基准，采用默认其他变动成本率。','IF(B27="正常",B8-B9-B10-B11-B12-B21-B14-B8*B15,"")'],
 ['当月单件保本 CPO/CPA',m.monthlyBreakEvenCpo,10,'已扣所有非广告变动成本，日订单毛利据此计算。','IF(B27="正常",B8-B9-B10-B23-B12-B21-B14-B22,"")'],
 ['当月天数',m.days,18,'按自然月计算。','DAY(DATE(YEAR(B7),MONTH(B7)+1,0))'],
 ['基础信息检查','正常',19,'金额须非负，成交价须大于零，比例须在 0% 与 100% 之间。','IF(AND(COUNT(B7:B15)=9,MIN(B7:B15)>=0,B7>0,B8>0,B13<=1,B15<=1,OR(ISBLANK(B16),AND(ISNUMBER(B16),B16>=0,B16<=1)),COUNT(B17:B18)=2,B17>0,B18>=1,B18<=12,INT(B18)=B18),"正常","请核对输入")']
 ];
 const costRows=[row(1,cell('A1','基础信息与单件成本',1),32),row(2,cell('A2','浅黄色为输入，其他金额和费率由公式计算。修改后，日销测算表将同步更新。',3),28),row(3,['项目','数值','填写与计算说明'].map((t,i)=>cell(col(i)+'3',t,2)).join(''))];
 params.forEach(([name,v,style,note,f],i)=>{const n=i+4;costRows.push(row(n,cell('A'+n,name,12)+cell('B'+n,v,style,f)+cell('C'+n,note,0),n===27?35:27))});
 const costXml=sheet([33,26,73],costRows,['A1:C1','A2:C2'],[
 test('B8 B17','decimal',0.00000001,null,'请输入正数'),test('B9:B12 B14','decimal',0,null,'请填写非负金额'),test('B13 B15','decimal',0,1,'请填写 0% 至 100% 的费率'),test('B16','decimal',0,1,'请填写 0% 至 100% 的费率，或留空',true),test('B18','whole',1,12,'请输入 1 到 12 的整数')]);
 const end=list.length+6,range='$A$7:$A$'+end;
 const hs=['方案','目标日销\n（件）','自然单占比','CPO\n广告单成本','CPC\n点击单价','自然销量','广告销量','日点击量','Ad CVR','ACoS','TACoS','日广告花费','日订单毛利','日订单毛利率','日销售额','广告前毛利','7 天广告费','当月广告费','当月订单毛利','日广告费差额','日毛利差额','毛利率差异','检查结果'];
 const listRows=[
 row(1,cell('A1','日销广告测算',1)+cell('F1','已选方案及收益对比',1),32),
 row(2,cell('A2','修改浅黄色输入即可重算。自然单占比请输入百分比，例如 60%。产品成本在「基础信息」工作表中修改。',3),26),
 row(3,cell('A3','基准方案',12)+cell('B3',label(pivot),4)+cell('C3','币种',12)+cell('D3',ccy,17,"'基础信息'!$B$6")+cell('E3','测算月份',12)+cell('F3',serial,16,"'基础信息'!$B$7")+cell('G3','月份天数',12)+cell('H3',m.days,18,"'基础信息'!$B$26")+cell('I3','成交价',12)+cell('J3',a.actualSellingPrice,15,"'基础信息'!$B$8")+cell('K3','当月保本 CPO',12)+cell('L3',m.monthlyBreakEvenCpo,15,"'基础信息'!$B$25")+cell('M3','ASIN / SKU',12)+cell('N3',a.productId,17,"IF(ISBLANK('基础信息'!$B$4),\"\",'基础信息'!$B$4)"),27),
 row(4,cell('A4','差额按各方案减去基准方案计算。每个方案独立测算，不将多个方案合计。无销量或无广告时，无法定义的比率留空。',3),26),
 row(5,cell('A5','方案输入',21)+cell('F5','销量与广告效率',21)+cell('L5','日投入与订单毛利',2)+cell('Q5','周期测算',21)+cell('T5','较基准变化',21)+cell('W5','提示',21)),
 row(6,hs.map((v,i)=>cell(col(i)+'6',v,2)).join(''),37)];
 const lookup=c=>'INDEX($'+c+'$7:$'+c+'$'+end+',MATCH($B$3,'+range+',0))';
 list.forEach((t,i)=>{
 const n=i+7,v=t.m,formula=(c,rule,cache,style=8)=>cell(c+n,cache,style,rule.replaceAll('~',String(n)));
 const filled='AND(COUNT(B~:E~)=4,MIN(B~:E~)>=0,C~<=1)',ok='AND('+filled+',ISNUMBER($L$3),ISNUMBER(H~))';
 const diff=(c,mul='')=>'IF(AND(ISNUMBER('+c+'~),COUNTIF('+range+',$B$3)=1),IF(ISNUMBER('+lookup(c)+'),('+c+'~-'+lookup(c)+')'+mul+',""),"")';
 const msg=v.adCvr>1?'核对 Ad CVR':t.gp<0?'日毛利为负':t.ad>0&&t.cpo>t.be?'CPO 高于保本值':'正常';
 listRows.push(row(n,[
 cell('A'+n,label(t),13),cell('B'+n,t.q,5),cell('C'+n,t.s,6),cell('D'+n,t.cpo,5),cell('E'+n,t.cpc,5),
 formula('F','IF('+filled+',B~*C~,"")',t.nat),formula('G','IF(ISNUMBER(F~),B~-F~,"")',t.ad),
 formula('H','IF(ISNUMBER(L~),IF(G~=0,0,IF(E~>0,L~/E~,"")),"")',t.click),
 formula('I','IF(AND(ISNUMBER(H~),H~>0),G~/H~,"")',v.adCvr,9),
 formula('J','IF(AND(ISNUMBER(L~),ISNUMBER(G~),G~>0,$J$3>0),L~/(G~*$J$3),"")',v.acos,9),
 formula('K','IF(AND(ISNUMBER(L~),ISNUMBER(O~),O~>0),L~/O~,"")',v.tacos,9),
 formula('L','IF(ISNUMBER(G~),IF(G~=0,0,IF(D~>0,G~*D~,"")),"")',t.sp,10),
 formula('M','IF(AND(ISNUMBER(P~),ISNUMBER(L~)),P~-L~,"")',t.gp,10),
 formula('N','IF(AND(ISNUMBER(M~),ISNUMBER(O~),O~>0),M~/O~,"")',v.profitMargin,11),
 formula('O','IF(AND(ISNUMBER(B~),B~>=0,$J$3>0),B~*$J$3,"")',t.sale),
 formula('P','IF('+ok+',B~*$L$3,"")',t.before),
 formula('Q','IF(ISNUMBER(L~),L~*7,"")',t.sp*7),
 formula('R','IF(ISNUMBER(L~),L~*$H$3,"")',v.adSpend),
 formula('S','IF(ISNUMBER(M~),M~*$H$3,"")',v.monthlyProfit),
 formula('T',diff('L'),t.sp-pivot.sp),formula('U',diff('M'),t.gp-pivot.gp),
 formula('V',diff('N','*100'),v.profitMargin==null||pivot.m.profitMargin==null?null:100*(v.profitMargin-pivot.m.profitMargin),14),
 formula('W','IF(NOT(ISNUMBER($L$3)),"检查基础信息",IF(NOT(ISNUMBER(M~)),"检查方案输入",IF(AND(ISNUMBER(I~),I~>1),"核对 Ad CVR",IF(M~<0,"日毛利为负",IF(AND(G~>0,D~>$L$3),"CPO 高于保本值","正常")))))',msg,13)
 ].join(''),27))
 });
 const listXml=sheet([11,13,15,15,14,13,13,14,12,12,12,16,16,17,16,16,16,17,18,17,17,21,23],listRows,['A1:E1','F1:W1','A2:N2','N3:P3','A4:N4','A5:E5','F5:K5','L5:P5','Q5:S5','T5:V5'],[
 '<dataValidation type="list" allowBlank="0" showErrorMessage="1" error="请选择已有方案" sqref="B3"><formula1>'+range+'</formula1></dataValidation>',
 test('B7:B'+end+' D7:E'+end,'decimal',0,null,'请输入非负数'),test('C7:C'+end,'decimal',0,1,'自然单占比应在 0% 与 100% 之间')],true);
 const rels=lines=>xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+lines.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rns+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
 return packageXlsx({
 '[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+[['workbook.xml','sheet.main'],['worksheets/sheet1.xml','worksheet'],['worksheets/sheet2.xml','worksheet'],['styles.xml','styles']].map(([path,t])=>'<Override PartName="/xl/'+path+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+t+'+xml"/>').join('')+'</Types>',
 '_rels/.rels':rels([['officeDocument','xl/workbook.xml']]),
 'xl/workbook.xml':xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rns+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="日销测算" sheetId="1" r:id="rId1"/><sheet name="基础信息" sheetId="2" r:id="rId2"/></sheets><calcPr calcId="191029" calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>',
 'xl/_rels/workbook.xml.rels':rels([['worksheet','worksheets/sheet1.xml'],['worksheet','worksheets/sheet2.xml'],['styles','styles.xml']]),
 'xl/styles.xml':styles,'xl/worksheets/sheet1.xml':listXml,'xl/worksheets/sheet2.xml':costXml
 });
}
on('export',()=>{
 if(!valid.length||!base||valid.length!==selected().length)return;
 try{
  const blob=exportWorkbook(valid,valid.find(t=>t.id===ref)||valid[0],base);
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);
  const sku=(idVal('sku')||idVal('name')||'日销方案').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_');
  link.download=sku+'_日销广告测算_'+idVal('month')+'_含公式.xlsx';
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  toast('已生成 '+valid.length+' 套方案的 Excel。浅黄色为输入项，其余指标自动计算。');
 }catch(e){toast('生成失败，请检查输入金额和销量后重试。');console.error(e)}
});
show("peakFactor", PEAK_STORAGE_MULTIPLIER);
init();
