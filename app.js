const $ = id => document.getElementById(id)
const coords = {
 北海道:[824,203,884,69],东北:[730,388,872,306],东京:[655,580,844,538],
 中部:[538,563,566,692],北陆:[550,436,394,255],关西:[407,558,176,279],
 中国:[272,521,10,396],四国:[343,630,258,711],九州:[192,630,7,685],环网:[464,475]
}
// Each pair anchors the two labels on opposite sides of the curved route.
const anchors=[
 [[734,273],[821,324]],[[650,450],[741,505]],[[608,533],[584,605]],
 [[541,501],[466,555]],[[530,476],[466,423]],[[397,471],[438,531]],
 [[326,482],[361,568]],[[341,607],[414,620]],[[268,593],[293,555]],
 [[187,554],[216,636]]
]
// Direction and freshness change the stroke pattern, never the route color.
const routeColors = {
 '北海道 东北':'#007970', '东北 东京':'#235eb0', '东京 中部':'#a24b12',
 '中部 环网':'#6c47ad', '环网 北陆':'#04739b', '环网 关西':'#ab3966',
 '关西 中国':'#216644', '关西 四国':'#8a5509', '中国 四国':'#6043a0',
 '中国 九州':'#08638c'
}
const pad=n=>('0'+n).slice(-2)
const hm=m=>pad(Math.floor(m/60))+':'+pad(m%60)
const jst=()=>new Date(Date.now()+32400000).toISOString()
const today=()=>jst().slice(0,10)
const nowMinute=()=>Math.floor((Date.now()/60000+540)%1440/5)*5
const fmt=(v,d=0)=>v==null?'—':v.toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d})
const capfmt=v=>v!=null&&v>0&&v<1?'<1':fmt(v)
const stamp=(d,m)=>new Date(Date.parse(d+'T00:00:00Z')+m*60000).toISOString().slice(0,19)+'+09:00'
let date=today(),cursor=null,mode='flow',chosen=9,area=null,playing=null,lines=[],market={},offline=false,seq=0
let scale=1,ox=0,oy=0,drag=null
const minute=()=>cursor??nowMinute()
const endSlot=m=>Math.floor(m/30)
const validDay=()=>market.day?.replaceAll('/','-')===date
const intradayAt=m=>validDay()?market.intraday?.[endSlot(m)]:null
const intradayText=m=>intradayAt(m)==null?'—':'¥'+fmt(intradayAt(m),2)
function region(name,m){
 const i=market.areas?.indexOf(name)
 if(!validDay()||i==null)return {}
 const slot=endSlot(m)
 const samples=market.loads?.[name]||[]
 const point=samples.findLast(p=>p[0]<=hm(m))
 const lag=point?m-Number(point[0].slice(0,2))*60-Number(point[0].slice(3)):Infinity
 const hourly=market.hourly?.includes(name),limit=hourly?59:10
 const monthly=name==='九州'&&!point?market.kyushu?.[slot]:null
 const late=lag>limit||(cursor==null&&market.errors.includes(name))
 return {price:market.prices?.[slot]?.[i],load:monthly?.load??(lag===0||hourly&&lag<60||cursor==null?point?.[1]:null),
  time:monthly?"半小时均值":hourly?"小时值":point?.[0],late:!monthly&&late,reserve:market.reserve?.[slot]?.[i]}
}
function read(line,m,live=false){
 const keyAt=stamp(date,m)
 const point=live?line.series.at(-1):line.series.find(p=>p[0]===keyAt)
 const key=stamp(date,m+5)
 const caps=line.capacity?.[key]||[null,null]
 const late=!point||live&&(line.failed||!point||Date.now()-Date.parse(point[0])>600000)
 const capLate=!line.capacity?.[key]||live&&(line.failed||!line.fetched||Date.now()-Date.parse(line.fetched)>600000)
 return {mw:point?.[1],time:point?.[0]?.slice(11,16),caps,late,capLate}
}
const label=(x,y,t,size=15,fill='#153249',weight=600,anchor='start')=>
 `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${t}</text>`
// Use a single timestamp for all edges. A partial boundary cannot yield net imports.
function balance(name,m,live=false){
 const attached=lines.filter(l=>l.route.split(' ').includes(name))
 const boundary=attached.map(l=>new Map(l.series))
 const time=live&&boundary.length?[...boundary[0].keys()].reverse().find(t=>t.startsWith(date)&&boundary.every(b=>b.has(t))):stamp(date,m)
 const edges=attached.map((l,i)=>{
  const amount=boundary[i].get(time)
  const [a,b]=l.route.split(' '),second=b===name
  const {caps,capLate}=read(l,m,live)
  return {other:second?a:b,net:amount==null?null:second?amount:-amount,
   cap:caps[second?0:1],out:caps[second?1:0],capLate,title:l.name}
 })
 const complete=edges.length&&edges.every(e=>e.net!=null)
 const net=complete?edges.reduce((n,e)=>n+e.net,0):null
 const stale=live&&(!time||Date.now()-Date.parse(time)>600000||attached.some(l=>l.failed))
 return {edges,net,time,stale}
}
function imports(name,time){
 if(!time)return []
 const paths=[]
 function walk(path){
  for(const l of lines){
   const mw=l.series.find(p=>p[0]===time)?.[1]
   if(!mw)continue
   const [src,dest]=mw>0?l.route.split(' '):l.route.split(' ').reverse()
   if(dest!==path[0]||path.includes(src))continue
   const next=[src,...path]
   if(next.length>2)paths.push(next.join(' → '))
   if(next.length<4&&src!=='环网')walk(next)
  }
 }
 walk([name])
 return paths
}
const flowWord=n=>n==null?'缺测':n>0?'净受电':n<0?'净送电':'平衡'
function marketAt(name,m){
 const slot=endSlot(m)
 if(!validDay())return {}
 return {spot:market.spot?.[slot],group:market.groups?.[slot]?.find(g=>g.areas.includes(name)),
  avg:name==='九州'?market.kyushu?.[slot]:null}
}
function areaPanel(m){
 const live=cursor==null
 const {edges,net,time,stale}=balance(area,m,live)
 const {spot,group,avg}=marketAt(area,m)
 const start=endSlot(m)*30,price=region(area,m).price
 const chains=imports(area,time)
 const {reserve:margin,load,time:loadTime}=region(area,m)
 const sameTime=loadTime===time?.slice(11,16)
 const share=sameTime&&load>0&&net!=null?100*Math.abs(net)/load:null
 const groups=validDay()?market.groups?.[endSlot(m)]:null
 const split=groups?.length>1?'已分断 · '+groups.length+' 个公开分区':groups?.length===1&&groups[0].areas.length===9?'全区统一':'分断未确认'
 const amount=n=>n==null?'—':fmt(Math.abs(n))
 const period=hm(start)+'–'+(start===1410?'24:00':hm(start+30))
 const links=edges.map(e=>{
  const otherPrice=region(e.other,m).price
  const diff=price==null||otherPrice==null?null:price-otherPrice
  const limits=[[e.out,'送出'],[e.cap,'受入']].flatMap(([v,d])=>
   v==null||v>150?[]:[d+(v<0?'空容量为负':v===0?'无余量':'余量较低')])
  const arrow=e.net==null||!e.net?' · ':e.net>0?' → ':' ← '
  return `<div class="relation"><div class="heading"><b>${e.other+arrow+area}</b><strong>${amount(e.net)} MW</strong></div>
  <small>${e.title} · 空容量 MW${e.capLate?' · 延迟或缺报':''}</small>
  <div class="heading"><span>送出 <b>${capfmt(e.out)}</b></span><span>受入 <b>${capfmt(e.cap)}</b></span></div>
  ${limits.length?'<small class="limit">'+limits.join(' · ')+'（≤150 MW）</small>':''}
  <div class="dim">${e.other}电价 ${fmt(otherPrice,2)}　本区减邻区 ${diff>0?'+':''}${fmt(diff,2)} ¥/kWh</div></div>`
 }).join('')
 return `<div class="heading"><h2>${area} · ${hm(m)} JST</h2><button id="allRoutes">全部线路 ↗</button></div>
 <div class="metrics">
 <div><small>区域日前 · ¥/kWh</small><b>${fmt(price,2)}</b></div>
 <div><small>全国时间前均价</small><b>${fmt(intradayAt(m),2)}</b></div>
 <div><small>负荷 MW · ${load==null?'—':loadTime}</small><b>${fmt(load)}</b></div>
 <div><small>区域备用率</small><b>${fmt(margin,2)}%</b></div></div>
 <div class="net"><span>${flowWord(net)}　<b>${amount(net)}</b> MW</span><small class="${stale?'late':''}">${time?.slice(11,16)||'—'} ${stale?'延迟':'实测'}</small></div>
 <div class="heading dim"><span>净受电 ${net>0?'+':''}${fmt(net)} MW</span><span>${net<0?'净送出':'净受入'}占负荷 ${share==null?'—':fmt(share,2)+'%'}</span></div>
 ${avg?`<div class="dim">九州电网 ${period} 均值 · ${flowWord(avg.net)} ${amount(avg.net)} MW<br>平均负荷 ${fmt(avg.load)} MW</div>`:''}
 ${links}
 <small>余量提示采用本站固定阈值，不代表官方拥塞判定。</small>
 ${chains.length?`<div class="routeHint">同刻上游流向<br>${chains.join('<br>')}</div>`:''}
 <div class="trade"><div class="heading"><b>JEPX 电价 · 日元/kWh</b><small>${period} JST</small></div>
 <div class="heading"><b>${area}日前 ¥${fmt(price,2)}</b><b>全国时间前均价 ${intradayText(m)}</b></div>
 <div>日前市场 · <b>${split}</b></div>
 <small>公开申报分区 · ${group?.areas.join(' / ')||'该区无单独公开曲线'}</small>
 <div class="heading"><span>分区出清价位累计申报</span><small>MW</small></div>
 <div class="heading"><b>买 ${fmt(group?.buy,1)}</b><b>卖 ${fmt(group?.sell,1)}</b></div>
 <small>全国买入申报 ${fmt(spot?.buy,2)} MWh<br>全国卖出申报 ${fmt(spot?.sell,2)} MWh<br>全国成交 ${fmt(spot?.cleared,2)} MWh</small></div>
 <p class="dim">净受电不代表缺电。分区申报量不能分摊到单区，实际潮流无法确认订单卖方。</p>
 <button id="findImports">查找净受电时段 →</button>`
}
function showImports(){
 stop()
 $('recordTitle').textContent=area+' · 净受电回溯'
 $('note').textContent=date+' JST · 仅统计所有直连通道均有记录的时刻。点击一行回看。'
 const rows=[]
 let missing=0
 for(let m=5;m<=Number($('slider').max);m+=5){
  const {net,edges}=balance(area,m)
  if(net==null){missing++;continue}
  if(net<=0)continue
  const {price,reserve}=region(area,m)
  rows.push(`<tr data-m="${m}"><td>${hm(m)}</td><td>${fmt(net)}</td><td>${edges.filter(e=>e.net>0).map(e=>e.other+' '+fmt(e.net)).join(' / ')}</td><td>${fmt(price,2)}</td><td>${fmt(intradayAt(m),2)}</td><td>${fmt(reserve,2)}</td></tr>`)
 }
 $('note').textContent+=' 净受电 '+rows.length+' 个观测点，缺测 '+missing+' 个。'
 $('grid').innerHTML=rows.length?'<table><thead><tr><th>时刻</th><th>净受电 MW</th><th>直接送入区 MW</th><th>日前 ¥/kWh</th><th>全国时间前均价 ¥/kWh</th><th>备用率 %</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>':'当前日期没有可确认的净受电记录。可在时间轴切换日期。'
 bindings($('records'))()
 $('records').showModal()
 $('grid').scrollTop=0
}


function draw(){
 const m=minute(),active=cursor===null
 $('moment').textContent=hm(m)
 $('slider').max=date===today()?nowMinute():1435
 $('slider').value=m
 $('live').classList.toggle('current',active)
 $('intra').textContent='全国时间前均价 '+intradayText(m)
 $('guide').textContent=mode==='flow'?'同色双弧 · 粗线为净潮流 MW':'同色双弧 · 沿箭头可送 MW'
 const offset=endSlot(m)*30
 const prices=Object.keys(coords).filter(n=>n!=='环网').map(n=>region(n,m).price).filter(Number.isFinite)
 const spread=prices.length===9?Math.max(...prices)-Math.min(...prices):null
 const rangeTitle={zh:'九区日前价差',ja:'9エリア前日値差',en:'Day-ahead spread'}[languagePicker.value]
 let svg=`<image href="/japan.svg" x="128" y="100" width="950" height="640"/>
 <path d="M32 20H70" stroke="#005899" stroke-width="4"/>
 ${label(82,25,'01   /   POWER MARKET',15,'#005899',700)}
 ${label(32,70,'日本电力流向',36,'#102945',700)}
 ${label(33,100,date+'　'+hm(offset)+' – '+hm(offset+30)+' JST　·　'+(active?'当前交割时段':'历史回看'),17,'#465d75',500)}
 <path d="M32 118H414M220 132V191" stroke="#b9cbd9" stroke-width="1.3"/>
 ${label(33,149,'全国时间前均价',17,'#415a70',500)}
 ${label(33,187,intradayText(m),30,'#005899',700)}
 <g><title>${rangeTitle} · max − min</title>
 ${label(244,149,rangeTitle,17,'#415a70',500)}
 ${label(244,187,spread==null?'—':'¥'+fmt(spread,2),30,'#102945',700)}</g>
 ${label(33,220,'区域日前价　日元 / kWh',16,'#465f72')}
 ${label(33,246,'■  ＜10',16,'#126960')}${label(128,246,'■  10 – 20',16,'#205789')}${label(250,246,'■  ≥20',16,'#a94c12')}
 ${label(810,710,'P A C I F I C   O C E A N',14,'#758eab',400)}`
 let delayed=0
 let cards='',dots='',rows='',bad=0
 for(const [name,[x,y,cx,cy]] of Object.entries(coords)){
  if(name==='环网'){
   dots+=`<circle cx="${x}" cy="${y}" r="7" fill="white" stroke="#47677d" stroke-width="3"/>`+label(x-15,y-16,name,14,'#234258',700,'end')
   continue
  }
  const {price,load,time,late,reserve}=region(name,m)
  const color=price==null?'#6d8193':price<10?'#126960':price<20?'#205789':'#a94c12'
  if(late||load==null)bad++
  svg+=`<path d="M${x} ${y} L${cx+96} ${cy+44}" stroke="#678799" stroke-width="1.7" stroke-dasharray="4 3"/>`
  dots+=`<g data-area="${name}"><circle cx="${x}" cy="${y}" r="13" fill="${color}" opacity=".18"/><circle cx="${x}" cy="${y}" r="8" fill="${color}" stroke="#fff" stroke-width="3"/></g>`
  cards+=`<g transform="translate(${cx},${cy})" data-area="${name}" tabindex="0" role="button"><title>${name} · 查看区域曲线</title>
  <rect class="card" width="195" height="89" rx="1" fill="#fff" stroke="${area===name?color:'#b4c5d4'}" stroke-width="${area===name?3:1}"/>
  ${label(12,27,name,languagePicker.value==='en'?16:19)}${label(183,28,'¥'+fmt(price,2),23,color,700,'end')}
  ${label(12,53,fmt(load)+' MW',17,'#213c54')}${label(183,53,load==null?'—':time,15,late?'#be561e':'#60798a',500,'end')}
  ${label(12,77,'备用率',15,'#536d80',500)}${label(183,77,fmt(reserve,2)+'%',17,reserve!=null&&reserve<8?'#bf541c':'#254660',600,'end')}</g>`
 }
 $('head').innerHTML=mode==='flow'?'<span>实测方向</span><span>净潮流</span><span>时刻</span>':'<span>区域 A · B</span><span>A → B</span><span>B → A</span>'
 let texts=''
 lines.forEach((line,i)=>{
  const {mw,time,caps,late,capLate}=read(line,m,active)
  if(mode==='flow'?late:capLate||caps.some(n=>n==null))delayed++
  const [a,b]=line.route.split(' '),[x,y]=coords[a],[u,v]=coords[b]
  const length=Math.hypot(u-x,v-y),nx=-(v-y)/length,ny=(u-x)/length
  const mx=(x+u)/2,my=(y+v)/2,rev=mw<0
  const picked=area?area===a||area===b:i===chosen
  const opacity=area&&!picked?0.22:1
  const color=routeColors[line.route] || '#455d73'
  let shapes=''
  for(const dir of [0,1]){
   const sign=dir?-1:1
   const on=mode==='cap'||(mw&&rev===!!dir)
   const value=mode==='cap'?caps[dir]:mw==null?null:Math.abs(mw)
   const faded=mode==='cap'?capLate:late
   const path=`M${dir?u:x},${dir?v:y} Q${mx+sign*nx*22},${my+sign*ny*22} ${dir?x:u},${dir?y:v}`
   const angle=Math.atan2(v-y,u-x)*180/Math.PI+dir*180
   const width=on?3+Math.min(4,(value||0)/1000):1.8
   shapes+=`<path d="${path}" stroke="${color}" stroke-width="${picked?16:14}" stroke-opacity="${picked?.15:0}" fill="none"/>
    <path class="wire" d="${path}" stroke="${color}" fill="none" stroke-width="${width}" ${faded||value==null?'stroke-dasharray="5 4"':''}/>`
   if(on&&value&&!faded&&mode==='flow')shapes+=`<path class="pulse" d="${path}" stroke="white" stroke-width="2" stroke-dasharray="5 29" fill="none"/>`
   shapes+=`<path transform="translate(${mx+sign*nx*11},${my+sign*ny*11}) rotate(${angle}) scale(${on?1:.65})" d="M10 0L-7 -8L-4 0L-7 8Z" fill="${color}" stroke="white" stroke-width="1"/>`
   if(on||(!mw&&!dir)){
    const [tx,ty]=anchors[i][dir]
    const str=mode==='cap'?capfmt(value):fmt(value)
    const w=str.length*9+14
    shapes+=`<path d="M${mx+sign*nx*14} ${my+sign*ny*14}L${tx} ${ty}" stroke="${color}" stroke-width="1.2" fill="none"/>`
    texts+=`<g data-line="${i}" opacity="${opacity}" transform="translate(${tx},${ty})"><rect x="${-w/2}" y="-12" width="${w}" height="24" rx="2" fill="${picked?color:'#fff'}" stroke="${color}"/>${label(0,5,str,15,picked?'white':color,700,'middle')}</g>`
   }
  }
  svg+=`<g data-line="${i}" opacity="${opacity}" tabindex="0" role="button"><title>${a} → ${b}　${fmt(caps[0],3)} MW ／ ${b} → ${a}　${fmt(caps[1],3)} MW</title>${shapes}</g>`
  const flow=mode==='flow',flip=flow&&rev
  rows+=`<button data-line="${i}" style="--route:${color}" class="line ${picked?'active':''}"><span>${flip?b:a}<em>${flow&&mw?'→':'·'}</em>${flip?a:b}</span><b class="${(flow?late:capLate)?'late':''}">${flow?fmt(mw==null?null:Math.abs(mw)):capfmt(caps[0])}</b><span class="${flow?(late?'late':'dim'):(capLate?'late':'')}">${flow?time||'—':capfmt(caps[1])}</span></button>`
 })
 $('map').innerHTML=svg+dots+texts+cards
 $('list').innerHTML=rows
 $('netPanel').hidden=!area
 $('overview').hidden=!!area
 $('areaSelect').value=area||''
 if(area){
  $('netPanel').innerHTML=areaPanel(m)
  $('allRoutes').onclick=()=>{area=null;draw()}
  $('findImports').onclick=showImports
 }
 const warn=[!validDay()?'市场数据':market.published&&Date.now()-Date.parse(market.published.replaceAll('/','-').replace(' ','T')+':00+09:00')>3600000?'备用率':'',bad?'负荷 '+bad+' 区':'',delayed?'线路 '+delayed+' 组':'',...(market.errors||[]).filter(e=>e==='reserve'||e==='prices'||e==='intraday').map(e=>e==='reserve'?'备用率':e==='intraday'?'时间前':'日前')].filter(Boolean)
 $('health').textContent=offline?'连接中断':!active?'历史回看':warn.length?'延迟 / 缺报　'+warn.join(' · '):'自动更新中'
 $('health').style.color=warn.length||offline?'#ffd195':'#b9dcf6'
 $('pub').textContent='发布时间 '+(market.published||'—')+' JST'
 $('checks').textContent='备用率发布 '+(market.published?.slice(-5)||'—')+'　·　市场采集 '+(market.checked?.slice(11,16)||'—')+' JST'
 detail()
 window.updateResearch?.()
 if(languagePicker.value!=='zh'){
  for(const id of ['map','guide','intra','head','list','netPanel','detail','health','pub','checks'])bindings($(id))()
 }
}
let trendPeer='',trendCache
function areaTrends(m){
 const peers=balance(area,m).edges.map(e=>e.other)
 if(!peers.includes(trendPeer))trendPeer=peers[0]
 const last=+$('slider').max
 const key=[date,area,trendPeer,last].join('/')
 if(trendCache?.key!==key||trendCache.lines!==lines||trendCache.market!==market){
  const samples=[]
  for(let t=0;t<=last;t+=5){
   const {price,reserve,load}=region(area,t)
   const {net,edges}=balance(area,t)
   const edge=edges.find(e=>e.other===trendPeer)
   const {group}=marketAt(area,t)
   samples.push({price,intra:intradayAt(t),reserve,load,net,out:edge?.out,cap:edge?.cap,
    buy:group?.buy,sell:group?.sell,partition:group?.areas.join('/')})
  }
  trendCache={key,lines,market,samples}
 }
 const {samples}=trendCache
 const current=samples[m/5]||{}
 const x=i=>Math.round(i*5*3000/Math.max(5,last))/10
 function row(title,unit,digits,series){
  const values=samples.flatMap(s=>series.map(([k])=>s[k])).filter(Number.isFinite)
  const low=Math.min(...values),high=Math.max(...values)
  const y=v=>high===low?25:Math.round(460-420*(v-low)/(high-low))/10
  const keys=series.map(([k,label,color])=>`<span style="color:${color}">${label} ${fmt(current[k],digits)}</span>`).join('')
  const paths=series.map(([k,,color])=>{
   let d=''
   samples.forEach((s,i)=>{
    if(s[k]==null)return
    const prev=samples[i-1]
    const start=prev?.[k]==null||(['buy','sell'].includes(k)&&prev.partition!==s.partition)
    d+=start?'M'+x(i)+','+y(s[k])+'h0.1':'H'+x(i)+'V'+y(s[k])
   })
   return `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round"/>`
  }).join('')
  return `<div class="trace"><div class="heading"><b>${title}</b><small>${unit}</small></div>
   <div class="traceKeys">${keys}</div>
   <svg aria-label="${title}历史曲线" viewBox="0 0 300 50" preserveAspectRatio="none">
   ${low<0&&high>=0?'<path d="M0 '+y(0)+'H300" stroke="#718699" stroke-dasharray="3 3"/>':''}
   ${paths}<path d="M${x(m/5)} 0v50" stroke="#b15a1c" stroke-width="1.5"/></svg>
   <small>${values.length?'范围 '+fmt(low,digits)+' ～ '+fmt(high,digits):'暂无数据'}</small></div>`
 }
 const mint='#005899',blue='#ae5415'
 $('detail').innerHTML=`<div class="heading"><h2>同步走势 · ${hm(m)}</h2><button id="record">详细数据 ↗</button></div>
 <small>点击曲线回看 · 每行独立刻度</small>
 <div class="heading dim"><span>00:00</span><span>${hm(last)}</span></div>
 ${row('电价','¥/kWh',2,[['price','区域日前',mint],['intra','全国时间前',blue]])}
 ${row('区域备用率','%',2,[['reserve','备用率',mint]])}
 ${row('用电负荷','MW',0,[['load','负荷',mint]])}
 ${row('净受电','MW',0,[['net','正受负送',mint]])}
 <select id="peer" aria-label="空容量对比线路">${peers.map(p=>'<option value="'+p+'" '+(p===trendPeer?'selected':'')+'>'+area+' ↔ '+p+'</option>').join('')}</select>
 ${row('连系线空容量','MW',1,[['out','送出',mint],['cap','受入',blue]])}
 ${row('日前分区累计申报','MW',1,[['buy','买入',mint],['sell','卖出',blue]])}
 <small>当前分区 · ${current.partition||'未公布'}<br>分区变化处断线，申报量按分区统计。</small>
 <div class="heading dim"><span>00:00</span><span>${hm(last)}</span></div>`
 $('peer').onchange=e=>{trendPeer=e.target.value;draw()}
 $('record').onclick=records
 for(const svg of $('detail').querySelectorAll('.trace svg')){
  svg.onclick=e=>{
   const box=svg.getBoundingClientRect()
   seek(Math.round((e.clientX-box.left)/box.width*last/5)*5)
  }
 }
}
function detail(){
 const l=lines[chosen],m=minute()
 if(!l){$('detail').textContent='正在获取数据…';return}
 if(area)return areaTrends(m)
 const {mw,time,caps}=read(l,m,cursor===null)
 const [a,b]=l.route.split(' ')
 const points=l.series.filter(p=>p[0].startsWith(date)).map(([t,v])=>[t.slice(11,16),v])
 const min=Math.min(0,...points.map(p=>p[1])),max=Math.max(0,...points.map(p=>p[1]))
 const y=v=>65-60*(v-min)/(max-min||1)
 const toMin=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
 const last=Math.max(5,toMin(points.at(-1)?.[0]||'00:00'),m)
 const x=t=>t*310/last
 const d=points.map(([t,v],i)=>(!i||toMin(t)-toMin(points[i-1][0])>5?'M':'L')+x(toMin(t))+','+y(v)).join(' ')
 $('detail').innerHTML=`<div class="heading"><h2>${a+' → '+b+' · 正向为正'}</h2><button id="record">详细数据 ↗</button></div>
 <div class="heading"><strong>${fmt(mw)} <small>MW</small></strong><small>${(time||'—')+' 实测'}</small></div>
 <svg id="chart" viewBox="0 0 310 70" preserveAspectRatio="none" style="cursor:crosshair"><path d="M0 ${y(0)}H310" stroke="#526782" stroke-dasharray="4 4"/><path d="${d}" fill="none" stroke="#005899" stroke-width="2"/><path d="M${x(m)} 0V70" stroke="#b15a1c"/></svg>
 <div class="heading dim"><span>00:00</span><span>${hm(last)}</span></div>
 <div class="dim">${'空容量　'+a+'→'+b+' '+capfmt(caps[0])+'　/　'+b+'→'+a+' '+capfmt(caps[1])+' MW'}</div>`
 $('record').onclick=records
 $('chart').onclick=e=>seek(Math.round((e.clientX-e.currentTarget.getBoundingClientRect().left)/e.currentTarget.clientWidth*last/5)*5)
}
function records(){
 stop()
 const l=lines[chosen],[a,b]=l.route.split(' ')
 $('recordTitle').textContent=area||l.name
 $('note').textContent=date+' · JST　点击一行回看该时刻。历史为当日最新修订值。'
 if(area)$('note').textContent+=' 正值为受电，负值为送电。分区申报与全国成交每半小时一值，重复行不可累加。'
 const titles=area?['时刻','日前 ¥/kWh','全国时间前均价 ¥/kWh','负荷 MW','实测时刻','备用率 %','净受电 MW','分区','买申报 MW','卖申报 MW','全国成交 MWh']:['时刻',a+'→'+b+' 净值 MW',a+'→'+b+' 空容量',b+'→'+a+' 空容量']
 let rows=''
 for(let m=Number($('slider').max);m>=0;m-=5){
  const r=region(area,m),v=read(l,m)
  const {group,spot}=area?marketAt(area,m):{}
  const values=area?[fmt(r.price,2),fmt(intradayAt(m),2),fmt(r.load),r.load==null?'—':r.time,fmt(r.reserve,2),fmt(balance(area,m).net),group?.areas.join('/')||'—',fmt(group?.buy,1),fmt(group?.sell,1),fmt(spot?.cleared,2)]:[fmt(v.mw),...v.caps.map(n=>fmt(n,3))]
  rows+=`<tr data-m="${m}" class="${m===minute()?'sel':''}"><td>${hm(m)}</td>${values.map(n=>'<td>'+n+'</td>').join('')}</tr>`
 }
 $('grid').innerHTML='<table><thead><tr>'+titles.map(n=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>'
 bindings($('records'))()
 $('records').showModal()
 $('grid .sel')?.scrollIntoView({block:'center'})
}
function stop(){clearInterval(playing);playing=null;$('play').textContent='▶'}
function seek(m){stop();cursor=Math.max(0,Math.min(Number($('slider').max),m));draw()}
$('slider').oninput=e=>seek(+e.target.value)
$('back').onclick=()=>seek(minute()-5)
$('next').onclick=()=>seek(minute()+5)
$('play').onclick=()=>{
 if(playing)return stop()
 if(minute()>=+$('slider').max)cursor=0
 $('play').textContent='Ⅱ'
 draw()
 playing=setInterval(()=>{cursor=minute()+5;if(cursor>=+$('slider').max)stop();draw()},750)
}
$('grid').onclick=e=>{const row=e.target.closest('tr[data-m]');if(row){$('records').close();seek(+row.dataset.m)}}
$('done').onclick=()=>$('records').close()
$('info').onclick=()=>$('about').showModal()
$('close').onclick=()=>$('about').close()
languagePicker.onchange=()=>{
 try{localStorage.setItem('jpf.language',languagePicker.value)}catch{}
 applyLanguage()
 draw()
}
$('areaSelect').onchange=e=>{area=e.target.value||null;draw()}
function select(e){
 const t=e.target.closest('[data-area],[data-line]')
 if(!t)return
 area=t.dataset.area
 if(!area)chosen=+t.dataset.line
 draw()
}
const map=$('map')
let suppressClick=false
map.onclick=e=>{
 if(!suppressClick||e.detail===0)select(e)
 suppressClick=false
}
map.onkeydown=e=>{if(e.key==='Enter')select(e)}
$('list').onclick=select
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
 mode=b.dataset.mode
 document.querySelectorAll('[data-mode]').forEach(el=>el.classList.toggle('on',el===b))
 draw()
})
function applyView(){
 const width=1100/scale,height=810/scale
 ox=Math.max(0,Math.min(1100-width,ox))
 oy=Math.max(0,Math.min(810-height,oy))
 map.setAttribute('viewBox',[ox,oy,width,height].join(' '))
 map.classList.toggle('zoomed',scale>1)
}
function zoom(z){
 const next=Math.min(3.5,Math.max(1,z))
 ox+=550/scale-550/next
 oy+=405/scale-405/next
 scale=next
 applyView()
}
$('plus').onclick=()=>zoom(scale*1.35)
$('minus').onclick=()=>zoom(scale/1.35)
$('reset').onclick=()=>zoom(1)
map.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0)return
 suppressClick=false
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,ox,oy,ratio:1/map.getScreenCTM().a}
}
map.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId||scale===1)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(!drag.moved){
  if(Math.hypot(dx,dy)<7)return
  map.setPointerCapture(e.pointerId)
  map.classList.add('panning')
  drag.moved=true
 }
 ox=drag.ox-dx*drag.ratio
 oy=drag.oy-dy*drag.ratio
 applyView()
}
function finishDrag(e){
 if(!drag||e.pointerId!==drag.id)return
 suppressClick=!!drag.moved
 drag=null
 map.classList.remove('panning')
}
map.onpointerup=map.onpointercancel=map.onlostpointercapture=finishDrag
map.onpointerleave=e=>{if(!map.hasPointerCapture(e.pointerId))finishDrag(e)}
async function get(path){
 const r=await fetch(path)
 if(!r.ok)throw Error(r.status)
 return r.json()
}
async function refresh(){
 const id=++seq
 if(cursor===null)date=today()
 const past=date!==today(),suffix=past?'/'+date:''
 try{
  const [flow,data,dates]=await Promise.all([get('/api/flow'+suffix),get('/api/market'+suffix),get('/api/dates')])
  if(id!==seq)return
  lines=flow.lines;market=data;offline=false
  const options=[...new Set([today(),...dates])].map(d=>'<option>'+d+'</option>').join('')
  if($('day').innerHTML!==options)$('day').innerHTML=options
  $('day').value=date
 }catch{if(id!==seq)return;offline=true}
 draw()
}
$('day').onchange=e=>{stop();date=e.target.value;cursor=Math.min(minute(),date===today()?nowMinute():1435);lines=[];market={};$('detail').innerHTML='';refresh()}
$('live').onclick=()=>{stop();cursor=null;date=today();refresh()}
function openReplay(){
 const params=new URLSearchParams(location.hash.slice(1))
 const target=params.get('area'),day=params.get('date'),t=params.get('time')
 if(!Object.hasOwn(coords,target)||target==='环网'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>today()||!/^([01]\d|2[0-3]):[0-5][05]$/.test(t))return
 stop()
 date=day
 area=target
 cursor=Math.min(day===today()?nowMinute():1435,Number(t.slice(0,2))*60+Number(t.slice(3)))
 lines=[];market={}
}
window.addEventListener('hashchange',()=>{openReplay();refresh()})
openReplay()
function tick(){
 $('clock').textContent=jst().slice(11,19)+' JST'
 if(cursor===null&&$('moment').textContent!==hm(nowMinute()))refresh()
}
$('clock').textContent=jst().slice(11,19)+' JST'
refresh();setInterval(tick,1000);setInterval(()=>{if(!drag&&date===today())refresh()},15000)
