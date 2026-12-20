'use strict';
// A single 900 × 400 price space. Slice at the key edges before sending SVG
// so the Stream Deck only rasterizes the local portion of the series.
const {txt,svg,icon,cap,quotes,isForex,dialBackground}=require('./faces.cjs');
const {span,axis,when,isBar}=require('./ranges.cjs');
const UP='#38E2AA', DOWN='#FF586A', NEUTRAL='#D0DFEE', DIM='#A6B8C9', INK='#0A111B', AMBER='#FFBF6E', WHITE='#F7FAFF';
const tz='Europe/Berlin';
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const day=new Intl.DateTimeFormat('en-GB',{timeZone:tz,day:'2-digit',month:'short'});
const stamp=t=>clock.format(t);
const price=(v,d=2)=>Number.isFinite(v)?v.toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}):'–';
const digits=id=>isForex(id)?4:2;
const symbol=(id,proxy)=>proxy?'GC FUT':quotes[id];
const no=(x)=>Math.round(x*100)/100;
function line(x1,y1,x2,y2,c,w=1,dash=''){
 return '<path d="M'+no(x1)+' '+no(y1)+'L'+no(x2)+' '+no(y2)+'" fill="none" stroke="'+c+'" stroke-width="'+w+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
}
function circle(x,y,r,c){return '<circle cx="'+no(x)+'" cy="'+no(y)+'" r="'+r+'" fill="'+c+'"/>'}
function headers(a,i){
 if(!i)return icon('back',8,14,26,AMBER,2.2)+txt('Back',34,21,AMBER,56,65);
 const [top,bottom,color=WHITE]=a[i];
 return txt(top,20,16.8,DIM,92)+txt(bottom,45,22.5,color,94);
}
function idle(id,error=false,rangeId='1d'){
 const result=[],message=error?'No data':'Loading';
 for(let i=0;i<36;i++){
  const c=i%9,r=Math.floor(i/9);
  let g=!i?headers([],0):i===1?txt(symbol(id),30,19,WHITE):'';
  if(i===13)g+=icon(error?'wind':'clock',27,28,46,error?AMBER:DIM);
  if(i===22)g+=txt(message,46,21,WHITE)+txt(span(rangeId).label.toUpperCase(),74,16,DIM);
  else if(r===2)g+=line(0,20,100,20,'#243348',1.5,'5 5');
  result.push(svg(g,INK));
 }
 result.push(svg(txt(symbol(id),39,26,WHITE,183,100)+txt(message,75,22,DIM,185,100),INK,true));
 return result;
}
function makeBase(dayData){
 const {id,previous,open,points,high,low}=dayData;
 const baseline=dayData.reference??(previous>0?previous:open);
 const first=dayData.windowStart??points[0][0],finish=points.at(-1)[0],span=Math.max(1,finish-first);
 const values=points.map(p=>p[1]),min=Math.min(baseline,...values),max=Math.max(baseline,...values);
 const extent=Math.max(max-min,Number.EPSILON);
 const px=t=>16+868*(t-first)/span;
 const last=points.at(-1)[1];
 // Leave the last-price marker and baseline clear of the horizontal bezels.
 let top=68,bottom=348,best=Infinity;
 const fraction=v=>min===max?0.5:(max-v)/extent;
 const clearance=(y,n)=>Math.max(0,n-Math.abs(y-100*Math.round(y/100)));
 for(let t=66;t<=86;t+=2)for(let b=352;b>=328;b-=2){
  const y=v=>t+(b-t)*fraction(v);
  const cost=286-(b-t)+8*clearance(y(last),12)+4*clearance(y(baseline),6)+clearance(y(values[0]),6);
  if(cost<best){best=cost;top=t;bottom=b}
 }
 const py=v=>top+(bottom-top)*fraction(v);
 const ref=py(baseline);
 const data=points.map(([t,p])=>[px(t),py(p)]);
 // Split at previous-close crossings, including interpolated crossing points.
 const runs=[];
 let a=data[0],run=null;
 for(let i=1;i<data.length;i++){
  const b=data[i];
  const start=a[1]-ref,end=b[1]-ref;
  if(start*end<0){const f=start/(start-end),cross=[a[0]+(b[0]-a[0])*f,ref];add(a,cross);add(cross,b)}
  else add(a,b);
  a=b;
 }
 function add(p,q){
  const color=p[1]+q[1]===2*ref?NEUTRAL:p[1]+q[1]>2*ref?DOWN:UP;
  if(!run||run.color!==color){run={color,points:[p]};runs.push(run)}
  run.points.push(q);
 }
 // Interpolate at slice boundaries so even a sparse FX feed joins across keys.
 const panels=[];
 for(let col=0;col<9;col++){
  const left=col*100-4,right=left+108,groups=[];
  for(const s of runs){
   const ps=s.points;if(ps[0][0]>right||ps.at(-1)[0]<left)continue;
   const local=[];
   for(let i=1;i<ps.length;i++){
    const [x0,y0]=ps[i-1],[x1,y1]=ps[i];if(x1<left||x0>right)continue;
    const at=x=>[no(x),no(y0+(y1-y0)*(x-x0)/(x1-x0))];
    if(!local.length)local.push(at(Math.max(left,x0)));
    local.push(at(Math.min(right,x1)));
   }
   if(local.length<2)continue;
   const path='M'+local.map(p=>p.join(' ')).join('L');
   const back='L'+local.at(-1)[0]+' '+no(ref)+'L'+local[0][0]+' '+no(ref)+'Z';
   groups.push({path,back,color:s.color,lo:Math.min(...local.map(p=>p[1])),hi:Math.max(...local.map(p=>p[1]))});
  }
  panels.push(groups);
 }
 const layers=[],times=[];
 for(let c=0;c<9;c++){
  const x=c===0?16:c===8?884:100*c+50;
  times.push({x,t:Math.round(first+(x-16)/868*span+0.001)});
 }
 const currentColor=last===baseline?NEUTRAL:last>baseline?UP:DOWN;
 for(let i=0;i<36;i++){
  const r=Math.floor(i/9),c=i%9,x=100*c,y=100*r;
  const L=times[c].x;
  let grid=line(L,55,L,363,'#263448',1.25,'4 5');
  for(const h of [77,146,215,284,353])if(h>=y&&h<=y+100)grid+=line(x,h,x+100,h,'#233348',1.1,'2 5');
  let fill='',edge='';
  for(const g of panels[c]){
   if(Math.min(ref,g.lo)>y+104||Math.max(ref,g.hi)<y-4)continue;
   fill+='<path d="'+g.path+g.back+'" fill="'+g.color+'" fill-opacity="0.22"/>';
   if(g.lo<=y+104&&g.hi>=y-4)edge+='<path d="'+g.path+'" fill="none" stroke="'+g.color+'" stroke-width="4.25" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  if(Math.abs(y+50-ref)<52)grid+=line(x,ref,x+100,ref,'#C0CAD8',1.9,'7 5');
  if(c===8)edge+=circle(884,py(last),10,INK)+circle(884,py(last),7.4,currentColor)+circle(884,py(last),3.1,WHITE);
  if(Math.abs(px(points[0][0])-x-50)<56)edge+=circle(px(points[0][0]),py(values[0]),4.6,values[0]>=baseline?UP:DOWN);
  let local='<g transform="translate('+(-x)+' '+(-y)+')">'+fill+grid+edge+'</g>';
  if(!r)local+=line(0,53,100,53,'#34445A',1.4);
  if(r===3)local+=line(0,65,100,65,'#34445A',1.4)+txt(axis(dayData.rangeId,times[c].t),90,19.5,c===8?WHITE:DIM);
  layers.push(local);
 }
 return {layers,py,px,baseline,dayData};
}
const cache=new WeakMap();
function tiles(series,index=-1,stale=false){
 if(!cache.has(series))cache.set(series,makeBase(series));
 const {layers,px,py,baseline}=cache.get(series);
 const {id,points,previous,high,low,open,proxy,rangeId}=series;
 const range=span(rangeId),daily=range.id==='1d',calendar=isBar(rangeId);
 const scrub=index>=0,idx=scrub?cap(index,0,points.length-1):points.length-1;
 const [time,v]=points[idx],d=digits(id),delta=(v/baseline-1)*100;
 const color=delta===0?NEUTRAL:delta>0?UP:DOWN;
 const priceLabel = id==='gold' ? 'USD/g' : scrub ? 'At cursor' : 'Last';
 const heading=proxy&&daily?'Futures':range.label.toUpperCase();
 const hd=[null,[heading,symbol(id,proxy),proxy?AMBER:WHITE],[priceLabel,price(v,d),color],
  [daily?(previous>0?'1D %':'vs open'):'vs start',Math.abs(delta)<0.005?'0,00%':(delta>0?'+':'')+price(delta)+'%',color],
  [previous>0?'Prev':'Start',price(baseline,d)],
  [daily?'First':'Change',daily?price(points[0][1],d):(v>baseline?'+':'')+price(v-baseline,d),daily?WHITE:color],
  ['High',price(high,d),UP],['Low',price(low,d),DOWN],
  [stale?'Saved':calendar?(range.step==='1wk'?'Weekly':'Bar date'):day.format(time),calendar?when(rangeId,time):stamp(time),scrub||stale?AMBER:WHITE]];
 const x=px(time),y=py(v);
 const ret=layers.map((layer,i)=>{
  const c=i%9,r=Math.floor(i/9);
  let g=layer;
  if(!r)g+=headers(hd,c);
  if(scrub&&Math.abs(x-c*100-50)<=61){
   const l=x-c*100;
   g+=line(l,Math.max(0,54-r*100),l,Math.min(100,364-r*100),AMBER,2.5,'5 4');
   const cy=y-r*100;
   if(cy>=-11&&cy<=111)g+=circle(l,cy,10.5,INK)+circle(l,cy,8,AMBER)+circle(l,cy,3,INK);
  }
  return svg(g,INK);
 });
 const tag=stale?'Saved':scrub?'Cursor':calendar?'Date':'Berlin';
 const p=(x-16)/868;
 const meter=line(14,86,186,86,'#344256',4)+line(14,86,14+172*p,86,scrub?AMBER:color,4)+circle(14+172*p,86,5,WHITE);
 const readout=price(v,d)+(id==='gold'?' USD/g':'');
 const backdrop=dialBackground(p,'#101D2B',scrub?'#563615':color===UP?'#115039':color===DOWN?'#5E2334':'#2D4058');
 ret.push(svg(backdrop+txt(tag+'  '+when(rangeId,time),31,20,AMBER,176,100)+txt(readout,68,32,WHITE,176,100)+meter,INK,true));
 return ret;
}
module.exports={tiles,idle};
