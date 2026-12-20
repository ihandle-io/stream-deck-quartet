'use strict';
const {txt,svg,icon}=require('./faces.cjs');
const {forecast:{label:place}}=require('./settings.cjs');
const {hour,metrics,spans,cursor,seriesValue,dateKey,time,dayName,shortDate}=require('./wx-data.cjs');
const white='#F5F9FF',slate='#B5CBDE',peach='#FFBD71',blue='#6DD6FF',green='#68EDC4',amber='#FFD16E',ink='#0B1421';
const items=[
 ['Temp','sun',peach,'°'],['Rain','rain',blue,'%'],['Lo / Hi','range','#A9C6FF','°'],
 ['UV','sun',amber,''],['EU AQI','wind',green,''],['Wind','wind','#D2AEFF',''],['Humidity','rain','#70E8EA','%']
];
const round=x=>Math.round(x*10)/10;
const fmt=(n,d=0)=>Number.isFinite(n)?Number(n.toFixed(d)).toString().replace('.',','):'–';
const unit=(n,u='',d=0)=>Number.isFinite(n)?fmt(n,d)+u:'–';
const dot=(x,y,r,c)=>'<circle cx="'+round(x)+'" cy="'+round(y)+'" r="'+r+'" fill="'+c+'"/>';
const box=(x,y,w,h,r,c,alpha=1)=>'<rect x="'+round(x)+'" y="'+round(y)+'" width="'+round(w)+'" height="'+round(h)+'" rx="'+r+'" fill="'+c+'" opacity="'+alpha+'"/>';
const line=(x,y,u,v,c,w=1,dash='')=>'<path d="M'+round(x)+' '+round(y)+'L'+round(u)+' '+round(v)+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
const wx=p=>{
 const k=p?.code;
 if(!Number.isFinite(k))return ['cloudy','No data'];
 if(k===0)return [p.sun===0?'moon':'sun','Clear'];
 if(k<3)return [p.sun===0?'moonCloud':'cloudy','Partly cloudy'];
 if(k===3)return ['overcast','Overcast'];
 if(k<50)return ['fog','Fog'];
 if(k<60)return ['rain','Drizzle'];
 if(k>=95)return ['rain','Storms'];
 if((k>=71&&k<=77)||k===85||k===86)return ['snow','Snow'];
 if([66,67].includes(k))return ['rain','Icy rain'];
 return ['rain',k>=80?'Showers':'Rain'];
};
function symbol(id,x,y,w,c){
 if(['overcast','moonCloud','fog'].includes(id)){
   const cloud='M6 19a4.5 4.5 0 0 1 .5-9 6.4 6.4 0 0 1 12.2 1.2 3.9 3.9 0 0 1 .2 7.8Z';
   const path=id==='fog'?'M5 5H18M1 10H16M8 15H23M3 20H19':id==='moonCloud'?'M6 10A6 6 0 0 1 11 1Q9 5 15 6 '+cloud:cloud;
   return '<g transform="translate('+x+' '+y+') scale('+w/24+')" stroke="'+c+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85" fill="none"><path d="'+path+'"/></g>';
 }
 if(id==='snow')return '<g transform="translate('+(x+w/2)+' '+(y+w/2)+') scale('+w/24+')" stroke="'+c+'" stroke-linecap="round" stroke-width="1.7" fill="none">'+Array.from({length:6},(_,i)=>'<path transform="rotate('+60*i+')" d="M0 0V-10M-3-8L0-5L3-8"/>').join('')+'</g>';
 return icon(id,x,y,w,c,1.9);
}
function value(p,m,daily,small=false){
 if(!p)return '–';
 if(m==='range'){
   if(!Number.isFinite(p.lo)&&!Number.isFinite(p.hi))return '–';
   return unit(p.lo,'°')+(small?'/':' / ')+unit(p.hi,'°');
 }
 return unit(seriesValue(p,m),items[metrics.indexOf(m)][3],m==='uv'||(m==='outside'&&!daily&&!small)?1:0);
}
function panel(top,main,bottom,c=peach){
 return svg(box(0,12,1,76,0,'#274256')+txt(top,22,17,c,183,100)+txt(main,61,34,white,184,100)+txt(bottom,89,17.5,slate,185,100),ink,true);
}
function buttons(daily){
 return [['range',daily?'Hours':'Days',blue],['clock','Now',green],['cloudy',process.platform==='win32'?'PC':'Mac',slate],['back','Back',peach]].map(([k,label,c])=>svg(icon(k,30,12,40,c,1.8)+txt(label,83,22,c),'#152335'));
}
function frame(p,idx,chosen,daily,day){
 const m=metrics[idx],[name,mark,c]=items[idx];
 const label=m==='range'&&!daily&&chosen?'Feels / T':name;
 let reading=value(m==='range'&&!daily&&!chosen?day:p,m,true);
 if(m!=='range')reading=value(p,m,daily);
 const captions=daily?['Mean °C','Peak','Day °C','Peak','Peak','Max km/h','Mean']:['°C','Chance','Day °C','Index','EU scale','km/h','Relative'];
 if(m==='range'&&!daily&&chosen)captions[idx]='Blue / Gold';
 return svg(txt(label,23,17,chosen?ink:c,94)+txt(reading,60,30,chosen?ink:white,94)+txt(captions[idx],85,15.5,chosen?ink:slate),chosen?c:'#112030');
}
function axis(v,m){
 const all=v.points.flatMap(p=>!p?[]:m==='range'?[p.lo,p.hi]:[seriesValue(p,m)]).filter(Number.isFinite);
 if(!all.length)return null;
 let lo=Math.floor(Math.min(...all)),hi=Math.ceil(Math.max(...all));
 if(m==='rain'||m==='humidity'){lo=0;hi=100}
 else if(m==='uv'){lo=0;hi=Math.max(2,hi)}
 else if(['air','wind'].includes(m)){lo=0;hi=Math.max(10,Math.ceil(hi/10)*10)}
 else {lo--;hi++;if(hi-lo<5){lo--;hi++}}
 return {lo,hi};
}
function plot(v,metric,color){
 const axisY=axis(v,metric),n=v.points.length,dx=800/n;
 const X=i=>(i+.5)*dx;
 const Y=x=>177-153*(x-axisY.lo)/(axisY.hi-axisY.lo);
 const p=v.points;
 const pieces=Array.from({length:16},()=>[]);
 function paint(x0,y0,x1,y1,body){
   for(let r=0;r<2;r++)for(let col=0;col<8;col++){
     if(x1+0.01>col*100&&x0-0.01<(col+1)*100&&y1+0.01>r*100&&y0-0.01<(r+1)*100)pieces[r*8+col].push(body);
   }
 }
 if(axisY){
   const lines=metric==='range'?[['lo',blue],['hi',peach]]:[[metric==='outside'?'temp':metric,color]];
   for(const [key,c] of lines){
     const bar=metric==='rain'||metric==='uv';
     for(let i=0;i<n;i++){
       const val=p[i]?.[key],next=p[i+1]?.[key];
       if(!Number.isFinite(val))continue;
       const x=X(i),y=Y(val);
       if(bar){
         const bw=dx*.53;paint(x-bw/2,y,x+bw/2,180,box(x-bw/2,y,bw,Math.max(3,180-y),Math.min(7,bw/3),c,i===v.pos?1:.64));
       }else{
         if(Number.isFinite(next)){
           const u=X(i+1),t=Y(next);
           if(metric!=='range')paint(x,Math.min(y,t),u,187,'<path d="M'+round(x)+' 187V'+round(y)+'L'+round(u)+' '+round(t)+'V187Z" fill="'+c+'" opacity=".15"/>');
           paint(x-2,Math.min(y,t)-2,u+2,Math.max(y,t)+2,line(x,y,u,t,c,4));
         }
         if(metric==='range'&&key==='lo'&&Number.isFinite(p[i]?.hi))paint(x-1,Math.min(y,Y(p[i].hi)),x+1,Math.max(y,Y(p[i].hi)),line(x,y,x,Y(p[i].hi),'#9EC2E3',2,'3 6'));
       }
     }
   }
   for(const [key,c] of lines)for(let i=0;i<n;i++){
     if(!Number.isFinite(p[i]?.[key]))continue;
     const x=X(i),y=Y(p[i][key]),active=i===v.pos;
     if(active)paint(x-10,y-10,x+10,y+10,dot(x,y,10,white)+dot(x,y,7,ink)+dot(x,y,4.2,c));
     else if(!['rain','uv'].includes(metric))paint(x-5,y-5,x+5,y+5,dot(x,y,n>16?3.5:5,ink)+dot(x,y,n>16?2:3,c));
   }
 }
 const frames=[],group=n/8,track=X(v.pos);
 for(let row=0;row<2;row++)for(let col=0;col<8;col++){
   let bg='<defs><linearGradient id="sky" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#0D1D32"/><stop offset="1" stop-color="#172C42"/></linearGradient></defs>'+box(0,0,800,200,0,'url(#sky)');
   for(let j=col*group;j<(col+1)*group;j++){
     const a=p[j];
     if(!v.daily&&a?.sun===0)bg+=box(dx*j,0,dx,200,0,'#050818',.47);
     if(!Number.isFinite(seriesValue(a,metric)))bg+=box(dx*j,0,dx,200,0,'#0B1421',.7);
   }
   if(track>=100*col&&track<100*(col+1))bg+=box(dx*v.pos,0,dx,200,0,color,.12)+line(track,3,track,198,white,1.6,'4 6');
   for(const y of [24,62,100,139,177])if(y>=100*row&&y<=100*(row+1))bg+=line(col*100,y,col*100+100,y,'#2E465A',1.2,'3 6');
   const end='<g transform="translate('+(-col*100)+' '+(-row*100)+')">'+bg+pieces[row*8+col].join('')+'</g>';
   let note='';
   if(axisY&&col===0){
     const which=row?axisY.lo:axisY.hi;
     note=box(0,row?77:0,38,23,4,'#0B1421',.85)+txt(fmt(which),row?94:17,14.7,slate,32,19);
   }
   if(!axisY&&row===0&&[2,3,4,5].includes(col))note=txt(['No',metric==='air'?'AQI':'weather','data','here'][col-2],63,22,slate);
   frames.push(svg(end+note,ink));
 }
 return frames;
}
function footer(p,v,m,selected,c){
 if(!p)return svg(txt('–',58,25,slate),ink);
 const [symbolId]=wx(p);
 const color=selected?ink:white,accent=selected?ink:c;
 const title=v.daily?dayName.format(p.ms)+' '+Number(p.key.slice(-2)):time(p.ms);
 const val=value(p,m,v.daily,true);
 return svg(txt(title,23,17,color)+symbol(symbolId,35,29,30,accent)+txt(val,87,24,color,94),selected?c:'#122336');
}
function extra(p,d,metric,daily,which){
 const [_,name]=wx(p),sunrise=time(d?.rise),sunset=time(d?.set);
 const temp=unit(p.feels,'°',1),rain=unit(p.amount,' mm',1);
 const info=[
  [daily?'MEAN FEELS':'FEELS LIKE',temp,'Apparent °C'],['PRECIP.',rain,daily?'Day total':'Preceding hour'],['GUST',unit(p.gust,' km/h'),'Wind peak'],
  ['SUNRISE',sunrise,place],['SUNSET',sunset,place],
  ['PM2.5',unit(p.fine,'',1),daily?'Peak · µg/m³':'µg/m³'],['PM10',unit(p.coarse,'',1),daily?'Peak · µg/m³':'µg/m³'],
  ['SKY',name,daily?'Local noon':place],['LOW / HIGH',value(d,'range',true),'Full day']
 ];
 const list=({outside:[0,3,4],rain:[1,7,2],uv:[3,4,7],range:[8,0,7],air:[5,6,2],wind:[2,0,7],humidity:[0,1,7]})[metric];
 const groups=[list,[3,4,7],[0,1,2],[5,6,8]];
 return groups[which%groups.length].map(i=>info[i]);
}
function view(s,now=Date.now()){
 const {data,metric}=s,span=spans[s.zoom],daily=span.unit==='day';
 const active=metrics.indexOf(metric),[name,mark,c]=items[active];
 const keys=Array(36),panels=Array(6),nav=buttons(daily);
 for(let r=0;r<4;r++)keys[r*9+8]=nav[r];
 if(!data){
   const msg=s.failed?'Offline':'Loading';
   for(let i=0;i<36;i++)if(!keys[i]){
     const col=i%9;keys[i]=i===0?svg(txt(place,58,23,c),ink):i<8?frame(null,col-1,col-1===active,daily,null):
       svg(i===12?icon(mark,25,24,50,c):i===13?txt(msg,58,22,white):i>=18&&i<26?line(0,18,100,18,'#243C56',2,'4 4'):'',ink);
   }
   panels[0]=panel(place.toUpperCase(),name,msg,c);panels[1]=panel('ZOOM',span.label,'Turn to change');
   panels[5]=panel('BROWSE',msg,s.failed?'Press to retry':place+' time');
   for(let i=2;i<5;i++)panels[i]=panel('','–','');
   return {keys,panels};
 }
 const v=cursor(s,now),p=v.point,d=data.days[v.h.day],group=v.points.length/8;
 const [condition]=wx(p);
 const past=v.daily?p.key<dateKey(now):p.ms+hour<=now;
 const present=v.daily?p.key===dateKey(now):!past&&p.ms<=now;
 const stale=data.old||metric==='air'&&data.airOld;
 const incomplete=daily&&d.complete[metric]===false;
 const status=stale?'Saved':v.clipped?'Data limit':!Number.isFinite(seriesValue(p,metric))?'No data':incomplete?'Partial':past?'Past model':present?'Today':'Forecast';
 const title=dayName.format(p.ms).toUpperCase();
 keys[0]=svg(txt(title,21,17,c)+symbol(condition,32,27,36,c)+txt(shortDate.format(p.ms),88,20,white),'#152335');
 for(let i=0;i<7;i++)keys[i+1]=frame(p,i,i===active,daily,d);
 const tiles=plot(v,metric,c);
 for(let i=0;i<16;i++)keys[9+Math.floor(i/8)*9+i%8]=tiles[i];
 for(let i=0;i<8;i++){
   const selected=Math.floor(v.pos/group)===i;
   keys[27+i]=footer(v.points[selected?v.pos:i*group],v,metric,selected,c);
 }
 const lbl=metric==='range'&&!daily?'Feels / T':name;
 panels[0]=panel(place.toUpperCase(),lbl,status,c);
 panels[1]=panel('ZOOM',span.label,'Turn to change',peach);
 const extras=extra(p,d,metric,daily,s.detail||0);
 for(let i=0;i<3;i++)panels[i+2]=panel(...extras[i],i===0?blue:i===2?green:c);
 panels[5]=panel(daily?'BROWSE · DAY':'BROWSE · HOUR',daily?shortDate.format(p.ms):time(p.ms),daily?'Press for now':shortDate.format(p.ms)+' · '+place,peach);
 return {keys,panels};
}
module.exports={view,items};
