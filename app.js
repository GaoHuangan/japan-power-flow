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
function region(name,m){
 const i=market.areas?.indexOf(name)
 if(!validDay()||i==null)return {}
 const slot=endSlot(m)
 const samples=market.loads?.[name]||[]
 const point=samples.findLast(p=>p[0]<=hm(m))
 const lag=point?m-Number(point[0].slice(0,2))*60-Number(point[0].slice(3)):Infinity
 const hourly=market.hourly?.includes(name),limit=hourly?59:10
 const late=lag>limit||(cursor==null&&market.errors.includes(name))
 return {price:market.prices?.[slot]?.[i],load:lag===0||hourly&&lag<60||cursor==null?point?.[1]:null,
  time:hourly?"小时值":point?.[0],late,reserve:market.reserve?.[slot]?.[i]}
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
function draw(){
 const m=minute(),active=cursor===null
 $('moment').textContent=hm(m)
 $('slider').max=date===today()?nowMinute():1435
 $('slider').value=m
 $('live').classList.toggle('current',active)
 $('guide').textContent=mode==='flow'?'同色双弧 · 粗线为净潮流 MW':'同色双弧 · 沿箭头可送 MW'
 const offset=endSlot(m)*30
 let svg=`<defs><filter id="shadow" x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#133651" flood-opacity=".11"/></filter></defs>
 <image href="/japan.svg" x="128" y="100" width="950" height="640"/>
 ${label(32,46,'日本电力流向',32,'#0c293b',700)}
 ${label(33,76,date+'　'+hm(offset)+' – '+hm(offset+30)+' JST　·　'+(active?'当前交割时段':'历史回看'),17,'#4b6377',500)}
 ${label(33,113,'区域电价　日元 / kWh',16,'#465f72')}
 ${label(33,145,'●  ＜10',17,'#087e78')}${label(128,145,'●  10 – 20',17,'#2763ac')}${label(250,145,'●  ≥20',17,'#c35c25')}
 ${label(810,710,'P A C I F I C   O C E A N',14,'#95aebb',400)}`
 let delayed=0
 let cards='',dots='',rows='',bad=0
 for(const [name,[x,y,cx,cy]] of Object.entries(coords)){
  if(name==='环网'){
   dots+=`<circle cx="${x}" cy="${y}" r="7" fill="white" stroke="#47677d" stroke-width="3"/>`+label(x-15,y-16,name,14,'#234258',700,'end')
   continue
  }
  const {price,load,time,late,reserve}=region(name,m)
  const color=price==null?'#6d8193':price<10?'#087e78':price<20?'#2763ac':'#c35c25'
  if(late||load==null)bad++
  svg+=`<path d="M${x} ${y} L${cx+96} ${cy+44}" stroke="#678799" stroke-width="1.7" stroke-dasharray="4 3"/>`
  dots+=`<g data-area="${name}"><circle cx="${x}" cy="${y}" r="13" fill="${color}" opacity=".18"/><circle cx="${x}" cy="${y}" r="8" fill="${color}" stroke="#fff" stroke-width="3"/></g>`
  cards+=`<g transform="translate(${cx},${cy})" data-area="${name}" tabindex="0" role="button"><title>${name} · 查看区域曲线</title>
  <rect class="card" width="195" height="89" rx="12" fill="#fff" stroke="${area===name?color:'#cbdce3'}" stroke-width="${area===name?3:1}" filter="url(#shadow)"/>
  ${label(12,27,name,19)}${label(183,28,'¥'+fmt(price,2),23,color,700,'end')}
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
  const picked=area==null&&i===chosen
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
    texts+=`<g data-line="${i}" transform="translate(${tx},${ty})"><rect x="${-w/2}" y="-12" width="${w}" height="24" rx="7" fill="${picked?color:'#fff'}" stroke="${color}"/>${label(0,5,str,15,picked?'white':color,700,'middle')}</g>`
   }
  }
  svg+=`<g data-line="${i}" tabindex="0" role="button"><title>${a} → ${b}　${fmt(caps[0],3)} MW ／ ${b} → ${a}　${fmt(caps[1],3)} MW</title>${shapes}</g>`
  const flow=mode==='flow',flip=flow&&rev
  rows+=`<button data-line="${i}" style="--route:${color}" class="line ${picked?'active':''}"><span>${flip?b:a}<em>${flow&&mw?'→':'·'}</em>${flip?a:b}</span><b class="${(flow?late:capLate)?'late':''}">${flow?fmt(mw==null?null:Math.abs(mw)):capfmt(caps[0])}</b><span class="${flow?(late?'late':'dim'):(capLate?'late':'')}">${flow?time||'—':capfmt(caps[1])}</span></button>`
 })
 $('map').innerHTML=svg+dots+texts+cards
 $('list').innerHTML=rows
 const warn=[!validDay()?'市场数据':market.published&&Date.now()-Date.parse(market.published.replaceAll('/','-').replace(' ','T')+':00+09:00')>3600000?'备用率':'',bad?'负荷 '+bad+' 区':'',delayed?'线路 '+delayed+' 组':'',...(market.errors||[]).filter(e=>e==='reserve'||e==='prices').map(e=>e==='reserve'?'备用率':'价格')].filter(Boolean)
 $('health').textContent=offline?'连接中断':!active?'历史回看':warn.length?'延迟 / 缺报　'+warn.join(' · '):'自动更新中'
 $('health').style.color=warn.length||offline?'#ffbe79':''
 $('pub').textContent='发布时间 '+(market.published||'—')+' JST'
 $('checks').textContent='备用率发布 '+(market.published?.slice(-5)||'—')+'　·　市场采集 '+(market.checked?.slice(11,16)||'—')+' JST'
 detail()
}
function detail(){
 const l=lines[chosen],m=minute()
 if(!l){$('detail').textContent='正在获取数据…';return}
 const {mw,time,caps}=read(l,m,cursor===null)
 const {price,load,reserve,time:loadAt}=region(area,m)
 const [a,b]=l.route.split(' ')
 const points=area?(market.loads?.[area]||[]):l.series.filter(p=>p[0].startsWith(date)).map(([t,v])=>[t.slice(11,16),v])
 const min=Math.min(0,...points.map(p=>p[1])),max=Math.max(0,...points.map(p=>p[1]))
 const y=v=>65-60*(v-min)/(max-min||1)
 const toMin=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
 const last=Math.max(5,toMin(points.at(-1)?.[0]||'00:00'),m)
 const x=t=>t*310/last
 const d=points.map(([t,v],i)=>(!i||toMin(t)-toMin(points[i-1][0])>(market.hourly?.includes(area)?60:5)?'M':'L')+x(toMin(t))+','+y(v)).join(' ')
 $('detail').innerHTML=`<div class="heading"><h2>${area?area+' · 实测负荷':a+' → '+b+' · 正向为正'}</h2><button id="record">详细数据 ↗</button></div>
 <div class="heading"><strong>${fmt(area?load:mw)} <small>MW</small></strong><small>${area?'¥'+fmt(price,2)+' / kWh　'+fmt(reserve,2)+'%':(time||'—')+' 实测'}</small></div>
 <svg id="chart" viewBox="0 0 310 70" preserveAspectRatio="none" style="cursor:crosshair"><path d="M0 ${y(0)}H310" stroke="#526782" stroke-dasharray="4 4"/><path d="${d}" fill="none" stroke="#56e5c4" stroke-width="2"/><path d="M${x(m)} 0V70" stroke="#ffbe79"/></svg>
 <div class="heading dim"><span>00:00</span><span>${hm(last)}</span></div>
 <div class="dim">${area?'实测 '+(load==null?'—':loadAt)+'　备用率发布 '+(market.published?.slice(-5)||'—'):'空容量　'+a+'→'+b+' '+capfmt(caps[0])+'　/　'+b+'→'+a+' '+capfmt(caps[1])+' MW'}</div>`
 $('record').onclick=records
 $('chart').onclick=e=>seek(Math.round((e.clientX-e.currentTarget.getBoundingClientRect().left)/e.currentTarget.clientWidth*last/5)*5)
}
function records(){
 const l=lines[chosen],[a,b]=l.route.split(' ')
 $('recordTitle').textContent=area||l.name
 $('note').textContent=date+' · JST　点击一行回看该时刻。历史为当日最新修订值。'
 const titles=area?['时刻','日前 ¥/kWh','负荷 MW','实测时刻','备用率 %']:['时刻',a+'→'+b+' 净值 MW',a+'→'+b+' 空容量',b+'→'+a+' 空容量']
 let rows=''
 for(let m=Number($('slider').max);m>=0;m-=5){
  const r=region(area,m),v=read(l,m)
  const values=area?[fmt(r.price,2),fmt(r.load),r.load==null?'—':r.time,fmt(r.reserve,2)]:[fmt(v.mw),...v.caps.map(n=>fmt(n,3))]
  rows+=`<tr data-m="${m}" class="${m===minute()?'sel':''}"><td>${hm(m)}</td>${values.map(n=>'<td>'+n+'</td>').join('')}</tr>`
 }
 $('grid').innerHTML='<table><thead><tr>'+titles.map(n=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>'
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
function select(e){
 const t=e.target.closest('[data-area],[data-line]')
 if(!t)return
 area=t.dataset.area
 if(!area)chosen=+t.dataset.line
 draw()
}
$('map').onclick=e=>{if(!drag?.moved)select(e)}
$('map').onkeydown=e=>{if(e.key==='Enter')select(e)}
$('list').onclick=select
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
 mode=b.dataset.mode
 document.querySelectorAll('[data-mode]').forEach(el=>el.classList.toggle('on',el===b))
 draw()
})
function zoom(z){
 const n=Math.min(3.5,Math.max(1,z))
 ox+=550/scale-550/n;oy+=405/scale-405/n;scale=n
 ox=Math.max(0,Math.min(1100-1100/n,ox));oy=Math.max(0,Math.min(810-810/n,oy))
 $('map').setAttribute('viewBox',[ox,oy,1100/n,810/n].join(' '))
}
$('plus').onclick=()=>zoom(scale*1.35)
$('minus').onclick=()=>zoom(scale/1.35)
$('reset').onclick=()=>zoom(1)
$('map').onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,ox,oy}}
$('map').onpointermove=e=>{
 if(!drag||!e.buttons||scale===1)return
 const ratio=Math.max(1100/$('map').clientWidth,810/$('map').clientHeight)/scale
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(Math.abs(dx)+Math.abs(dy)>4){
  drag.moved=true;ox=drag.ox-dx*ratio;oy=drag.oy-dy*ratio;zoom(scale)
 }
}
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
function tick(){
 $('clock').textContent=jst().slice(11,19)+' JST'
 if(cursor===null&&$('moment').textContent!==hm(nowMinute()))refresh()
}
$('clock').textContent=jst().slice(11,19)+' JST'
refresh();setInterval(tick,1000);setInterval(()=>{if(date===today())refresh()},15000)
