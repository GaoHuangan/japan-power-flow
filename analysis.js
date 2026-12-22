// Local analysis workspace. Orders stay in this browser and never enter a request.
;(()=>{
const T=(zh,ja,en)=>languagePicker.value==='en'?en:languagePicker.value==='ja'?ja:zh
const esc=s=>String(s??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const names=Object.keys(coords).filter(a=>a!=='环网')
const title=a=>translate(a)
const td=(columns,rows)=>'<div class="scroll"><table><thead><tr>'+columns.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+
 rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
const summary=(label,content)=>'<details><summary>'+esc(label)+'</summary>'+content+'</details>'
const metric=(name,value)=>'<div><small>'+esc(name)+'</small><b>'+esc(value)+'</b></div>'
const period=i=>hm(i*30)+'–'+hm(i*30+30)
const option=(v,name,sel)=>'<option value="'+esc(v)+'" '+(sel?'selected':'')+'>'+esc(name)+'</option>'
const empty=()=>T('未取得该时段记录','該当データなし','No record for this period')
const sourceTime=o=>o?.seen.slice(0,19).replace('T',' ')||'—'
const dialog=$('researchDialog'),body=$('researchBody')
let data={},loaded='',pending='',last=0,serial=0
async function load(day,asOf=''){
 const r=await fetch('/api/observations/'+day+(asOf?'/'+asOf:''))
 if(!r.ok)throw Error('OCCTO')
 return r.json()
}
function show(text){
 stop()
 $('rTitle').textContent=text
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
$('rClose').onclick=()=>dialog.close()
const plan=()=>T('计划潮流','計画潮流','Scheduled')
const supply=()=>T('供给能力','供給力','Supply')
const wide=()=>T('广域备用率','広域予備率','Block reserve')
const demand=()=>T('预测需求','想定需要','Forecast load')
const timeLabel=()=>T('采集时间','取得日時','Observed')
const free=()=>T('空容量','空容量','Available')
const capacity=()=>T('运行容量','運用容量','Limit')
const procurement=()=>T('采购来源分析','調達元分析','Purchase analysis')
function latest(series,m){
 const key=Object.keys(series||{}).filter(k=>k<=hm(m)).sort().at(-1)
 return key&&series[key]!=null?{time:key,v:series[key]}:null
}
function renderSummary(){
 const m=minute(),slot=endSlot(m)
 const grid=area?data.balance?.data.areas[area]?.[slot]:null
 const pair=data.links?.data[lines[chosen]?.route]?.[slot]
 const freq=['hz50','hz60'].map(k=>latest(data[k]?.data,m))
 let html=grid?'<div>'+wide()+' <b>'+fmt(grid.koikRsvRate,2)+'%</b></div><div>'+demand()+' / '+supply()+' <b>'+fmt(grid.areaJyyu)+' / '+fmt(grid.areaKyu)+' MW</b></div>':''
 if(!area&&pair?.[0]?.plan!=null){
  const v=pair[0].plan,ends=lines[chosen].route.split(' ')
  html+='<div>'+plan()+' · '+(v<0?ends.reverse():ends).map(title).join(' → ')+' <b>'+fmt(Math.abs(v),1)+' MW</b></div>'
 }
 if(freq.some(Boolean))html+='<div>'+freq.map(f=>f?'<span><b>'+fmt(f.v,2)+' Hz</b> '+f.time+'</span>':'—').join('')+'</div>'
 $('supply').innerHTML=html
}
window.updateResearch=async()=>{
 $('gridOpen').textContent='OCCTO · '+T('电网','系統','Grid')
 $('buyOpen').textContent=procurement()
 if(loaded!==date)data={}
 renderSummary()
 if(pending===date||loaded===date&&Date.now()-last<60000)return
 const day=date
 pending=day
 try{
  const result=await load(day)
  if(day!==date)return
  data=result;loaded=day;last=Date.now()
  renderSummary()
 }catch{if(day===date)$('supply').textContent=empty()}
 finally{if(pending===day)pending=''}
}
function events(d){
 const stops=d.stops?.data
 const work=d.work?.data, faults=d.faults?.data
 const no=()=>'<p>'+empty()+'</p>'
 return '<h3>'+T('时间前交易受理暂停记录','時間前取引受付停止','Intraday acceptance suspensions')+'</h3>'+
 (stops?.length?td([T('暂停','停止','Start'),T('恢复','解除','End'),T('受渡开始','受渡開始','Delivery from'),T('受渡结束','受渡終了','Delivery to')],stops):no())+
 summary(T('检修计划与实绩','作業停止計画・実績','Maintenance')+' · '+(work?.rows.length??'—')+' · '+sourceTime(d.work),
 work?td(['Area',T('状态','状態','Status'),T('计划','計画','Schedule'),T('实际','実績','Actual'),T('设备','設備','Equipment'),T('内容','作業','Work'),T('限制','制約','Constraint')],
 work.rows.map(x=>[x.area,x.workSts,x.sgplnDaytime,x.sgworkDaytime,x.stopEqu,x.sgCntnt,x.restPl])):no())+
 summary(T('故障公告 · 近半年','故障情報 · 半年','Fault log · 6 months')+' · '+(faults?.rows.length??'—')+' · '+sourceTime(d.faults),
 faults?td(['JST','Area',T('故障','故障','Fault'),T('受影响设备','影響設備','Affected links')],faults.rows.map(x=>[x.occrDaytime,x.area,x.fltKnNm,x.unyrInfrncRklEqu])):no())
}
function energyPanel(d,i){
 const forecast=d.forecast?.data.slots[i],actual=d.actual?.data.slots[i],bg=d.bg?.data.slots[i]
 if(!forecast&&!actual&&!bg)return ''
 const rows=[T('区域需求','エリア需要','Demand'),T('总发电','総発電','Generation'),T('风电＋光伏','風力＋太陽光','Wind + solar')].map((name,j)=>{
  const diff=forecast?.[j]!=null&&actual?.[j]!=null?actual[j]-forecast[j]:null
  return [name,fmt(forecast?.[j],2),fmt(bg?.[j],2),fmt(actual?.[j],2),fmt(diff,2)]
 })
 return '<h3>'+title('九州')+' · '+T('半小时平均功率','30分平均電力','Half-hour average')+' MW</h3>'+
 td(['MW',T('预测','予測','Forecast'),T('BG 计划','BG計画','BG schedule'),T('实测','実績','Actual'),T('实测减预测','実績－予測','Actual − forecast')],rows)+
 '<p><a target="_blank" rel="noopener" href="https://www.kyuden.co.jp/td_power_usages/download_imbalance.html">九州電力送配電 ↗</a> · '+timeLabel()+' '+sourceTime(d.forecast)+'</p>'
}
function gridView(a,day=date,m=minute(),d=data){
 const i=endSlot(m)
 const sources=d.balance?.data.areas||{}
 const gridRows=names.map(n=>{
  const x=sources[n]?.[i]||{}
  return [title(n),fmt(x.areaJyyu),fmt(x.areaKyu),fmt(x.areaRsv),fmt(x.areaRsvRate,2),fmt(x.areaSyuRate,2),fmt(x.koikRsvRate,2),fmt(x.koikRsv)]
 })
 const linkRows=[]
 for(const [route,slots] of Object.entries(d.links?.data||{})){
  const ends=route.split(' ')
  const measured=(day===date?lines:d.flow?.data||[]).find(l=>l.route===route)?.series.find(p=>p[0]===stamp(day,m))?.[1]
  slots[i]?.forEach((v,j)=>{
   if(!v)return
   const sign=j?-1:1, directional=n=>n==null?'—':fmt(n*sign||0,1)
   linkRows.push([(j?[...ends].reverse():ends).map(title).join(' → ')+(ends.length===1?(j?' −':' +'):''),
    directional(v.plan),directional(measured),directional(v.free),directional(v.limit),directional(v.margin),directional(v.adjust),
    v.cause,fmt(v.ng),fmt(v.ngMW,1),directional(v.extraFree),directional(v.extraPlan),directional(v.extraLimit),v.updated])
  })
 }
 const units=d.units?.data[a]||[]
 const mix=a==='九州'?d.mix?.data[i]:null
 const pv=a==='九州'?latest(d.solar?.data,m):null
 const idx=names.indexOf(a)
 const block=d.balance?.data.blocks?.[i]?.commaOrDayBlockList.find(b=>b.areas.some(x=>+x.areaCd===idx+1))
 const stats=sources[a]?.[i]
 body.innerHTML='<div class="row"><b>'+day+' · '+period(i)+' JST</b><select id="gridArea" aria-label="Area">'+names.map(n=>option(n,title(n),a===n)).join('')+'</select>'+
 '<select id="gridDay" aria-label="Delivery date">'+[...new Set([day,today(),new Date(Date.parse(today())+86400000).toISOString().slice(0,10),...Array.from($("day").options,x=>x.value)])].sort().map(v=>option(v,v,v===day)).join('')+'</select>'+
 '<select id="gridSlot" aria-label="Delivery slot">'+Array.from({length:48},(_,k)=>option(k,period(k),k===i)).join('')+'</select></div>'+
 '<div class="metrics">'+metric(wide(),fmt(stats?.koikRsvRate,2)+'%')+metric(demand(),fmt(stats?.areaJyyu)+' MW')+metric(supply(),fmt(stats?.areaKyu)+' MW')+
 ['hz50','hz60'].map((k,j)=>{const f=latest(d[k]?.data,m);return metric((j?'60':'50')+' Hz · '+(f?.time||'—'),fmt(f?.v,2)+' Hz')}).join('')+
 (pv?metric(T('光伏实测','太陽光実績','Solar')+' · '+pv.time,fmt(pv.v)+' MW'):'')+'</div>'+
 '<p>'+T('广域互济组','広域ブロック','Reserve block')+' · '+(block?.areas.map(x=>title(names[+x.areaCd-1]||'—')).join(' / ')||'—')+'</p>'+
 '<h3>'+T('连系线 · 双向 MW','連系線 · 双方向 MW','Links · directional MW')+'</h3><p>'+timeLabel()+' '+sourceTime(d.links)+' · '+T('沿箭头为正，反向为负。计划为半小时值，实测为所选时刻。','矢印方向が正。計画は30分値、実測は選択時刻。','Positive along arrow. Half-hour schedule vs selected measurement.')+'</p>'+
 (linkRows.length?td([T('方向','方向','Direction'),plan(),T('实测','実績','Actual'),free(),capacity(),T('裕度','マージン','Margin'),T('广域调整枠','広域調整枠','Adjustment'),T('决定因素','決定要因','Constraint'),'NG #','NG MW','Δ '+free(),'Δ '+plan(),'Δ '+capacity(),'JST'],linkRows):empty())+
 '<h3>'+T('区域供需预测','エリア需給予想','Supply and demand forecast')+' · MW</h3><p>OCCTO · '+esc(d.balance?.data.published)+'</p>'+
 td(['Area',demand(),supply(),T('备用力','予備力','Reserve'),translate('备用率')+' %',T('使用率','使用率','Usage')+' %',wide()+' %',T('广域备用力','広域予備力','Block MW')],gridRows)+
 (a==='九州'?energyPanel(d,i):'')+
 '<h3>'+title(a)+' · '+T('机组实绩','ユニット別実績','Unit generation')+'</h3>'+
 (units.length?td([T('发电站','発電所','Plant'),T('机组','ユニット','Unit'),T('方式','方式','Fuel'),'MWh','JST'],units.map(u=>[u.station,u.unit,u.fuel,u.kWh[i]==null?'—':fmt(u.kWh[i]/1000,3),u.updated])):empty())+
 (mix?summary('九州 · MW',td(['Type','MW'],Object.entries(mix))):'')+
 '<p>'+T('来源 OCCTO 机组公开速報，经整理换算。发布有延迟，可能缺失。','出典 OCCTO ユニット別発電実績速報を加工。遅延・欠測あり。','Source OCCTO preliminary unit data, processed and converted. Delays and gaps possible.')+'</p>'+events(d)
 $('gridArea').onchange=e=>gridView(e.target.value,day,m,d)
 $('gridSlot').onchange=e=>gridView(a,day,+e.target.value*30,d)
 $('gridDay').onchange=async e=>{
  const next=e.target.value
  body.textContent='…'
  try{gridView(a,next,m,await load(next))}catch{body.textContent=empty()}
 }
}
$('gridOpen').onclick=async()=>{
 show('OCCTO · '+T('电网运行','系統運用','Grid operations'))
 body.textContent='…'
 try{data=await load(date);loaded=date;gridView(area||'九州')}catch{body.textContent=empty()}
}

const storeKey='jpf.purchases.v1'
function orders(){
 try{return JSON.parse(localStorage.getItem(storeKey)||'[]')}catch{return []}
}
function remember(order){
 const rows=orders()
 const id=JSON.stringify(order)
 if(!rows.some(r=>JSON.stringify(r)===id))rows.push(order)
 localStorage.setItem(storeKey,JSON.stringify(rows))
}
function historyList(){
 const rows=orders().map((r,i)=>({...r,i})).sort((a,b)=>$('orderSort').value==='delivery'?b.day.localeCompare(a.day)||b.slot-a.slot:b.trade.localeCompare(a.trade))
 $('orderList').innerHTML=option('',T('选择本机记录','保存済み取引','Saved locally')+' · '+rows.length,true)+rows.map(r=>option(r.i,r.trade.replace('T',' ')+' → '+r.day+' '+period(r.slot)+' · '+title(r.area)+' '+r.mw+' MW ¥'+r.price)).join('')
}
function pathsTo(target,slot,links){
 const paths={}
 function walk(path,min){
  for(const link of lines){
   const [a,b]=link.route.split(' ')
   const dir=path[0]===b?0:path[0]===a?1:null
   if(dir===null)continue
   const from=dir?b:a
   if(path.includes(from))continue
   const free=links?.[link.route]?.[slot]?.[dir]?.free
   const next=[from,...path]
   const bound=min==null||free==null?null:Math.min(min,dir?-free:free)||0
   if(!paths[from]||(bound??-Infinity)>(paths[from].bound??-Infinity))paths[from]={path:next,bound}
   if(from!=='环网')walk(next,bound)
  }
 }
 walk([target],Infinity)
 return paths
}
function evaluateOrder(r,d){
 const ts=r.trade.replace('T',' ')
 const start=r.day+' '+hm(r.slot*30)
 const age=d.links?(Date.parse(r.trade+'+09:00')-Date.parse(d.links.seen))/60000:Infinity
 const paths=pathsTo(r.area,r.slot,d.links?.data)
 const halt=d.stops?.data.some(row=>{
  const [a,b,c,e]=row.map(v=>v.replaceAll('/','-'))
  return a&&a<=ts.slice(0,16)&&(!b||ts.slice(0,16)<b)&&c<=start&&start<e
 })
 const stale=age>15
 const unknown=T('资料不足','資料不足','Insufficient data')
 const rows=[r.area,...names.filter(n=>n!==r.area)].map(n=>{
  const p=paths[n]
  const state=n===r.area?T('本区候选','域内候補','Local candidate'):halt?T('受理暂停记录','受付停止あり','Suspension recorded'):
   stale||p?.bound==null?unknown:p.bound<r.mw?T('快照余量低于整笔','全量に対し空容量不足','Below full volume'):T('快照余量覆盖整笔','空容量は全量以上','Snapshot covers volume')
  const dayAhead=d.prices?.data.prices?.[r.slot]?.[names.indexOf(n)]
  return [title(n),p?.path.map(title).join(' → ')||'—',fmt(p?.bound,3),fmt(dayAhead,2),state]
 })
 const direct=Object.entries(d.links?.data||{}).filter(([route])=>route.split(' ').includes(r.area)).map(([route,v])=>{
  const ends=route.split(' '),j=ends[0]===r.area?1:0
  const x=v[r.slot]?.[j]
  return [(j?ends.reverse():ends).map(title).join(' → '),...['plan','free','limit','margin'].map(k=>x?.[k]==null?'—':fmt(x[k]*(j?-1:1),3)),x?.cause]
 })
 return '<div class="metrics">'+metric(T('受渡电量','受渡電力量','Delivery'),fmt(r.mw/2,3)+' MWh')+
 metric(T('成交单价','約定単価','Fill price'),'¥'+fmt(r.price,2)+'/kWh')+
 metric(T('成交前电网快照','約定前の系統記録','Pre-trade grid snapshot'),sourceTime(d.links))+
 metric(T('快照距成交','約定までの差','Snapshot age'),Number.isFinite(age)?fmt(age,1)+' min':'—')+'</div>'+
 '<p>'+esc(ts)+' JST → '+title(r.area)+' · '+r.day+' '+period(r.slot)+' JST · '+fmt(r.mw,3)+' MW</p>'+
 '<p class="warn">'+T('无法确认卖方区域。未接入会员盘口。仅比较成交前已保存的单路径最小空容量，不合并路径，遇环网停止。','売り手のエリアは特定できません。会員板は未接続。約定前に保存した単一路の最小空容量のみ比較し、ループで停止します。','Seller area unknown. No member order book. Compares a single path’s minimum pre-trade capacity, without combining paths or crossing the loop.')+'</p>'+
 (stale?'<p>'+T('成交前 15 分钟内没有快照，不使用事后值推断。','約定前15分以内の記録なし。事後値は使用しません。','No snapshot within 15 minutes before the trade. Later values are excluded.')+'</p>':'')+
 '<h3>'+T('候选区域 · 单路径筛查','候補エリア · 経路別確認','Candidate areas · path check')+'</h3>'+
 td(['Area',T('路径','経路','Path'),'MW',T('日前参考价','前日参考価格','Day-ahead')+' ¥/kWh',T('判断','判定','Observation')],rows)+
 '<p>'+T('日前参考价仅作背景，不代表区域时间前成交价。','前日価格は参考値です。時間前のエリア約定価格ではありません。','Day-ahead prices are context only, not regional intraday trades.')+' · '+sourceTime(d.prices)+'</p>'+
 (direct.length?'<h3>'+T('直连受入方向','直接受電方向','Direct imports')+' · MW</h3>'+td(['Link',plan(),free(),capacity(),T('裕度','マージン','Margin'),T('限制','制約','Constraint')],direct):'')+
 '<p>'+T('暂停公告快照','受付停止情報の取得','Suspension snapshot')+' · '+sourceTime(d.stops)+'</p>'+
 (d.stops?events({stops:d.stops}).split('<details>')[0]:'')+
 (r.area==='九州'?energyPanel(d,r.slot):'')
}
async function analyze(r,save){
 const id=++serial,result=$('answer')
 result.textContent='…'
 try{
  if(r.trade>=r.day+'T'+hm(r.slot*30)+':00'||r.trade>jst().slice(0,19))throw Error('time')
  const d=await load(r.day,r.trade)
  if(id!==serial)return
  result.innerHTML=evaluateOrder(r,d)
  if(save){
   remember(r);historyList()
   result.insertAdjacentHTML('afterbegin','<p>✓ '+T('已保存至本机浏览器','ブラウザに保存しました','Saved in this browser')+'</p>')
  }
 }catch(e){
  result.textContent=e.message==='time'?T('成交时间须早于受渡开始且不能晚于现在。','約定日時は現在以前かつ受渡開始前にしてください。','Trade must precede delivery and cannot be in the future.'):T('读取或保存失败，请检查本机服务与存储。','取得・保存失敗。ローカルサービスと保存領域をご確認ください。','Read or save failed. Check local service and storage.')
 }
}
$('buyOpen').onclick=()=>{
 show(procurement()+' · JST')
 const tradeLabel=T('成交时间','約定日時','Trade time'),deliveryLabel=T('受渡日期','受渡日','Delivery date')
 body.innerHTML='<p>'+T('每次输入一笔已成交的买电记录。仅保存在当前浏览器，清除网站数据会删除记录。','買い約定を1件ずつ入力。保存先はこのブラウザのみです。サイトデータ消去で削除されます。','Enter one executed buy per record. Stored only in this browser until site data is cleared.')+'</p>'+
 '<form id="purchase"><div class="fields">'+
 '<label>'+T('受渡区域','受渡エリア','Delivery area')+'<select id="destination">'+names.map(n=>option(n,title(n),n===(area||'九州'))).join('')+'</select></label>'+
 '<label>'+tradeLabel+'<input id="tradeAt" type="datetime-local" step="1" required></label>'+
 '<label>'+deliveryLabel+'<input id="deliver" type="date" required value="'+date+'"></label>'+
 '<label>'+T('受渡时段','受渡時間帯','Delivery slot')+'<select id="slot">'+Array.from({length:48},(_,i)=>option(i,period(i),i===endSlot(minute()))).join('')+'</select></label>'+
 '<label>'+T('成交功率','約定量','Fill volume')+' · MW<input id="mw" required type="number" min="0.001" step="0.001"></label>'+
 '<label>'+T('成交价','約定価格','Price')+' · ¥/kWh<input id="price" type="number" step="0.01" required></label>'+
 '<button class="primary" type="submit">'+T('分析并保存','分析して保存','Analyze and save')+'</button></div></form>'+
 '<div class="row"><select id="orderSort" aria-label="Sort">'+option('trade',tradeLabel)+option('delivery',deliveryLabel)+'</select><select id="orderList" aria-label="History"></select></div><div id="answer"></div>'
 historyList()
 $('orderSort').onchange=historyList
 $('orderList').onchange=e=>{
  if(!e.target.value)return
  const r=orders()[+e.target.value]
  $('destination').value=r.area;$('tradeAt').value=r.trade;$('deliver').value=r.day
  $('slot').value=r.slot;$('mw').value=r.mw;$('price').value=r.price
  analyze(r,false)
 }
 $('purchase').oninput=()=>{serial++;$('answer').textContent='';$('orderList').value=''}
 $('purchase').onsubmit=e=>{
  e.preventDefault()
  const t=$('tradeAt').value
  analyze({area:$('destination').value,trade:t.length===16?t+':00':t,day:$('deliver').value,
   slot:+$('slot').value,mw:+$('mw').value,price:+$('price').value},true)
 }
}
window.updateResearch()
})()
