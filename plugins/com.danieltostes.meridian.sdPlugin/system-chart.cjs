'use strict';
const {signals,windows,trace,value}=require('./system-history.cjs');
const {svg,txt,icon,dialBackground}=require('./faces.cjs');
const {tint,paint,backdrop}=require('./signal-colors.cjs');
const white='#F4F9FF',dim='#ADBED4',muted='#465F77',amber='#FFC077',ink='#08111C';
const valid=Number.isFinite;
const round=n=>Math.round(n*10)/10;
const formats=[0,1,2,3].map(d=>new Intl.NumberFormat('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}));
const number=(n,d=1)=>valid(n)?formats[d].format(n):'–';
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const stamp=t=>clock.format(t);
function label(n,id){
 if(!valid(n))return '–';
 const unit=signals[id][2];
 if(unit==='Mbps')return number(n,n===0?0:n<0.1?3:n<10?2:n<100?1:0);
 if(unit==='fps')return number(n,0);
 return number(n,id==='battery'?0:1)+unit;
}
function detail(id,v,s){
 const linked=(key,k)=>[key,label(value(s,k),k),tint(k,value(s,k))];
 switch(id){
  case 'ram':return ['Used',valid(s?.ramGB)?number(s.ramGB,2)+' GB':'–'];
  case 'cpu':case 'gpu':return linked('Temp',id+'temp');
  case 'cputemp':case 'gputemp':return linked('Load',id.slice(0,3));
  case 'up':case 'down':return linked(id==='up'?'Down':'Up',id==='up'?'down':'up');
  case 'battery':return ['Source',typeof s?.plugged==='boolean'?(s.plugged?'AC':'Battery'):'–'];
  case 'fps':return ['Frame',v>0?number(1000/v)+' ms':'–'];
 }
}
const box=(x,y,w,h,fill,alpha=1)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'" opacity="'+alpha+'"/>';
const line=(x,y,u,v,c,w=1,dash='')=>'<path d="M'+round(x)+' '+round(y)+'L'+round(u)+' '+round(v)+'" fill="none" stroke="'+c+'" stroke-width="'+w+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
const dot=(x,y,r,c)=>'<circle cx="'+round(x)+'" cy="'+round(y)+'" r="'+r+'" fill="'+c+'"/>';
const pin=(x,y,c,r=7)=>dot(x,y,r+2.6,ink)+dot(x,y,r,c)+dot(x,y,2.7,white);
function marker(x,y,color,k,r=6){
 if(k==='ram')return box(round(x-r),round(y-r),r*2,r*2,color);
 if(k==='gpu')return '<path d="M'+round(x)+' '+round(y-r*1.25)+'l'+(r*1.25)+' '+(r*1.25)+' -'+(r*1.25)+' '+(r*1.25)+' -'+(r*1.25)+' -'+(r*1.25)+'Z" fill="'+color+'"/>';
 return dot(x,y,r,color);
}
const endMark=(x,y,n,k)=>marker(x,y,ink,k,9)+marker(x,y,tint(k,n),k,6.6);
function bounds(id,traces,full){
 const a=traces.filter(t=>t.count),unit=signals[id][2];
 if(full&&unit==='%')return [0,100];
 if(!a.length)return [0,100];
 let low=Math.min(...a.map(t=>t.lo)),high=Math.max(...a.map(t=>t.hi));
 if(unit==='Mbps'||unit==='fps'){
  const n=Math.max(high*1.08,unit==='fps'?10:.01);
  const step=Math.pow(10,Math.floor(Math.log10(n))-1);
  return [0,Math.ceil(n/step)*step];
 }
 if(full)return [0,Math.max(100,Math.ceil(high/10)*10)];
 const pad=Math.max((high-low)*.12,id==='ram'?0.45:unit==='°'?1:2);
 const step=high-low<3?1:high-low<15?2:5;
 low=Math.max(0,Math.floor((low-pad)/step)*step);
 high=Math.ceil((high+pad)/step)*step;
 if(unit==='%')high=Math.min(high,100);
 return [low,Math.max(low+1,high)];
}
function pathColumn(points,left,right,Y,color,multi){
 const first=points[0],last=points.at(-1);
 if(first.x>right||last.x<left)return '';
 if(points.length===1)return dot(first.x,Y(first.n),4.6,color);
 const local=[];
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  if(b.x<left||a.x>right)continue;
  const at=x=>[round(x),round(Y(a.n+(b.n-a.n)*(x-a.x)/(b.x-a.x)))];
  if(!local.length)local.push(at(Math.max(a.x,left)));
  local.push(at(Math.min(b.x,right)));
 }
 if(!local.length)return '';
 const d='M'+local.map(p=>p.join(' ')).join('L');
 const fill=multi?'':'<path d="'+d+'L'+local.at(-1)[0]+' 357L'+local[0][0]+' 357Z" fill="'+color+'" fill-opacity=".16"/>';
 return fill+'<path d="'+d+'" stroke="'+color+'" stroke-width="'+(multi?4:4.7)+'" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
}
function graph(s){
 const {id,view}=s,overview=id==='mac';
 const lines=overview?['cpu','ram','gpu']:[id];
 const traces=lines.map(k=>trace(view,k)),[low,high]=bounds(id,traces,s.full);
 const Y=n=>349-279*(n-low)/(high-low);
 const layers=[],times=[];
 const paints=traces.map(tr=>paint(tr.id,low,high,349,70));
 const defs=paints.map(p=>p.defs).join('');
 for(let col=0;col<9;col++){
  const x=col*100,axis=col===0?16:col===8?884:x+50;
  const t=view.begin+(axis-16)*(view.end-view.begin)/868;
  times.push(view.end-view.begin<480000?stamp(t):stamp(t).slice(0,5));
  let g=line(axis,55,axis,362,'#203449',1.25,'4 5');
  for(const h of [70,140,210,280,349])g+=line(x,h,x+100,h,'#23384A',1.25,'2 5');
  for(const tr of traces){
   if(!tr.count)continue;
   const color=paints[traces.indexOf(tr)].color;
   if(!overview)g+=line(x,Y(tr.avg),x+100,Y(tr.avg),'#A9BDCF',1.7,'6 5');
   for(const points of tr.segments)g+=pathColumn(points,x-4,x+104,Y,color,overview);
   const p=tr.segments.at(-1).at(-1);
   if(!overview&&tr.hi!==tr.lo&&Math.abs(tr.peak.x-x-50)<58&&Math.abs(p.x-tr.peak.x)>13){
    g+=dot(tr.peak.x,Y(tr.hi),6,ink)+dot(tr.peak.x,Y(tr.hi),3.7,tint(tr.id,tr.hi));
   }
   if(Math.abs(p.x-x-50)<=61&&p.t===view.end)g+=overview?endMark(p.x,Y(p.n),p.n,tr.id):pin(p.x,Y(p.n),tint(tr.id,p.n));
  }
  for(let r=0;r<4;r++){
   const y=100*r;
   let tile=defs+'<g transform="translate('+(-x)+' '+(-y)+')">'+g+'</g>';
   if(!r)tile+=line(0,53,100,53,'#395066',1.5);
   if(r===3)tile+=line(0,65,100,65,'#395066',1.5)+txt(times[col],90,19.5,col===8?white:dim);
   layers[9*r+col]=tile;
  }
 }
 if(!traces.some(t=>t.count)){
  const status=id==='fps'?['No','game','FPS']:['Waiting','for','data'];
  status.forEach((v,i)=>{layers[12+i]+=box(0,49,100,51,'#172D40')+txt(v,88,23,white)});
 }
 return {layers,traces,low,high,Y};
}
function stripCard(top,body,foot,color=white,bg='#102236'){
 return svg('<rect x="5" y="6" width="190" height="88" rx="14" fill="'+bg+'"/>'+
  txt(top,29,20,color,173,100)+txt(body,62,31,color,175,100)+txt(foot,84,16,dim,170,100),ink,true);
}
function rangePanel(s){
 const choice=s.view.index,max=windows.length-1;
 const arrow=(x,dir,on)=>'<path d="M'+x+' 33l'+dir*6+' 6l'+(-dir*6)+' 6" fill="none" stroke="'+(on?amber:muted)+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
 const covered=s.view.items.length;
 const duration=covered<60?covered+' sec':covered<3600?Math.floor(covered/60)+' min':(covered/3600).toFixed(1)+' hr';
 const partial=covered<windows[choice][0]*.94;
 const dots=partial?txt(duration+' logged',82,17,dim,165,100):windows.map((_,i)=>dot(100+(i-max/2)*14,78,i===choice?4:3,i===choice?amber:muted)).join('');
 return svg('<rect x="5" y="6" width="190" height="88" rx="14" fill="#222635"/>'+arrow(26,-1,choice>0)+arrow(174,1,choice<max)+txt(windows[choice][1],49,31,amber,128,100)+dots,ink,true);
}
function build(s){
 const {view,id,cursor}=s,review=cursor>=0,overview=id==='mac';
 if(!s.graph||s.graph.view!==view||s.graph.id!==id||s.graph.full!==s.full)s.graph={...graph(s),view,id,full:s.full};
 const {layers,traces,low,high,Y}=s.graph;
 const pick=review?view.items[cursor]:view.live?view.items.at(-1):null;
 const stats=pick?.stats,now=pick?.t??view.end,reading=value(stats,id);
 const [name,,unit,base,...related]=signals[id];
 const color=overview?base:tint(id,reading);
 const t=traces[0];
 const scale=unit==='Mbps'||unit==='fps'?number(high,high<.1?3:high<1?2:high<10?1:0):low+'–'+high+unit;
 const status=review?'Cursor':!pick?'Waiting':!overview&&!valid(reading)?'No data':'Live';
 const heading=[null,[windows[view.index][1].toUpperCase(),name,color]];
 if(overview){
  for(const k of ['cpu','ram','gpu','cputemp','gputemp','battery'])heading.push([signals[k][0],label(value(stats,k),k),tint(k,value(stats,k))]);
 }else{
  heading.push([unit==='Mbps'?'Mbps':review?'Cursor':'Now',label(reading,id),color],
   ['Average',label(t.avg,id),tint(id,t.avg)],['Peak',label(t.hi,id),tint(id,t.hi)],['Low',label(t.lo,id),tint(id,t.lo)],
   detail(id,reading,stats),[unit==='Mbps'||unit==='fps'?'Top':'Scale',scale,dim]);
 }
 heading.push([status,stamp(now),review?amber:!pick?dim:white]);
 const x=16+868*(now-view.begin)/(view.end-view.begin);
 const frames=layers.map((layer,i)=>{
  const c=i%9,r=Math.floor(i/9);
  let g=layer;
  if(!i)g+=icon('back',8,14,26,amber,2.2)+txt('Back',34,21,amber,56,65);
  else if(!r){
   const [key,val,tint=white]=heading[c];
   if(overview&&c>=2&&c<=4){
    const k=traces[c-2].id;
    g+=marker(22,14,tint,k,4.7)+txt(key,20,16.8,dim,65,58);
   }else g+=txt(key,20,16.8,dim,92);
   g+=txt(val,45,22.5,tint,94);
  }
  if(review&&Math.abs(x-c*100-50)<=61){
   const dx=x-c*100;
   g+=line(dx,Math.max(0,54-100*r),dx,Math.min(100,364-100*r),amber,2.6,'6 4');
   for(const tr of traces){
    const val=value(stats,tr.id);
    if(valid(val))g+=overview?endMark(dx,Y(val)-100*r,val,tr.id):pin(dx,Y(val)-100*r,tint(tr.id,val),8);
   }
  }
  return svg(g,ink);
 });
 const p=(x-16)/868;
 const readout=overview?stamp(now):label(reading,id)+(unit==='Mbps'||unit==='fps'?' '+unit:'');
 const legend=overview?(review?'Cursor':'Live')+' · Berlin':(review?'At ':pick?'Live ':'')+stamp(now);
 const meter=line(14,86,186,86,muted,4)+line(14,86,14+172*p,86,review?amber:color,4)+dot(14+172*p,86,4.5,white);
 frames.push(svg(dialBackground(p,'#122333',review?'#593916':'#134250')+
   txt(pick?legend:'Waiting',31,20,review?amber:color,176,100)+txt(readout,68,31,color,176,100)+meter,ink,true));
 const panels=[
  overview?stripCard(signals.mac[0],'Settings','Tap to open',color):stripCard(signals.mac[0],'Overview','Tap to compare',signals.mac[3]),
  rangePanel(s),
  ...related.map(k=>stripCard(signals[k][0],label(value(stats,k),k),signals[k][2]==='Mbps'?'Mbps · tap to view':'Tap to view',tint(k,value(stats,k)),backdrop(k,value(stats,k))))
 ];
 return {frames,panels};
}
module.exports={build};
