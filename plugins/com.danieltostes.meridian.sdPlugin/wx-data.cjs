'use strict';
// Home weather and CAMS air quality via Open-Meteo.
const {forecast,locationQuery}=require('./settings.cjs');
// Hourly Unix times are grouped with IANA zone rules, including 23/25-hour dates.
const weatherURL='https://api.open-meteo.com/v1/forecast'+locationQuery+'&timeformat=unixtime&past_days=14&forecast_days=16&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,uv_index,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,is_day&daily=sunrise,sunset';
const airURL='https://air-quality-api.open-meteo.com/v1/air-quality'+locationQuery+'&timeformat=unixtime&past_days=14&forecast_days=7&hourly=european_aqi,pm2_5,pm10';
const zone=forecast.zone,hour=3600000;
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dayName=new Intl.DateTimeFormat('en-GB',{timeZone:zone,weekday:'short'});
const shortDate=new Intl.DateTimeFormat('en-GB',{timeZone:zone,day:'2-digit',month:'short'});
const local=ms=>fmt.format(ms);
const dateKey=ms=>local(ms).slice(0,10);
const time=ms=>Number.isFinite(ms)?local(ms).slice(-5):'–';
const num=Number.isFinite;
const fields={temp:'temperature_2m',feels:'apparent_temperature',rain:'precipitation_probability',amount:'precipitation',code:'weather_code',uv:'uv_index',humidity:'relative_humidity_2m',wind:'wind_speed_10m',gust:'wind_gusts_10m',sun:'is_day'};
const afields={air:'european_aqi',fine:'pm2_5',coarse:'pm10'};
const metrics=['outside','rain','range','uv','air','wind','humidity'];
const spans=[{label:'16 days',length:16,unit:'day'},{label:'8 days',length:8,unit:'day'},{label:'24 hours',length:24,unit:'hour'},{label:'8 hours',length:8,unit:'hour'}];
function row(src,i,names){
 const o={};
 for(const [a,b] of Object.entries(names)){
   const v=src?.[b]?.[i];
   o[a]=num(v)&&(!['rain','humidity'].includes(a)||v>=0&&v<=100)?v:null;
 }
 return o;
}
function parse(weather,air,now=Date.now()){
 const h=weather?.hourly,aq=air?.hourly,daily=weather?.daily;
 if(!Array.isArray(h?.time)||h.time.length<24)throw Error('Missing forecast');
 const dust=new Map(),sun=new Map(),days=[],hours=[],byDay=new Map();
 for(const [i,t] of (aq?.time||[]).entries())if(num(t))dust.set(t,row(aq,i,afields));
 for(const [i,t] of (daily?.sunrise||[]).entries())if(num(t)){
   const setting=daily.sunset?.[i];
   sun.set(dateKey(t*1000),{rise:t*1000,set:num(setting)?setting*1000:null});
 }
 for(const [i,t] of h.time.entries()){
   if(!num(t))continue;
   const ms=t*1000,key=dateKey(ms);
   if(hours.length&&hours.at(-1).ms>=ms)throw Error('Unordered forecast');
   const p={ms,key,...row(h,i,fields),...dust.get(t)};
   if(!byDay.has(key)){
     const d={ms,key,first:hours.length,hours:[],...sun.get(key)};
     byDay.set(key,d);days.push(d);
   }
   const d=byDay.get(key);
   p.day=days.length-1;p.index=hours.length;
   p.rise=d.rise;p.set=d.set;
   p.lo=p.feels;p.hi=p.temp;
   hours.push(p);d.hours.push(p);
 }
 if(!byDay.has(dateKey(now))||!hours.some(p=>num(p.temp)))throw Error('Outdated weather');
 for(const d of days){
   const all=d.hours;
   const stats=(field,op=Math.max)=>{
     const values=all.map(p=>p[field]).filter(num);
     return values.length?op(...values):null;
   };
   const sum=(...v)=>v.reduce((n,x)=>n+x,0),mean=(...v)=>sum(...v)/v.length;
   const noon=all.find(p=>time(p.ms)==='12:00')||all[Math.floor(all.length/2)];
   Object.assign(d,{temp:stats('temp',mean),feels:stats('feels',mean),lo:stats('temp',Math.min),hi:stats('temp'),rain:stats('rain'),
     amount:stats('amount',sum),uv:stats('uv'),air:stats('air'),humidity:stats('humidity',mean),wind:stats('wind'),gust:stats('gust'),
     fine:stats('fine'),coarse:stats('coarse'),code:noon.code,sun:noon.sun});
   d.complete={};
   // No fixed assumption about day length. An incomplete first or final day is marked.
   const wholeDay=dateKey(all[0].ms-hour)!==d.key&&dateKey(all.at(-1).ms+hour)!==d.key
     &&all.every((p,i)=>i===0||p.ms===all[i-1].ms+hour);
   for(const name of metrics){
     const prop=name==='outside'||name==='range'?'temp':name;
     d.complete[name]=wholeDay&&all.every(p=>num(p[prop]));
   }
 }
 return {days,hours,stamp:now,airAvailable:hours.some(h=>num(h.air))};
}
const current=(data,now=Date.now())=>find(data.hours,now);
function find(list,ms){
 let a=0,b=list.length;
 while(a<b){const m=(a+b)>>1;if(list[m].ms<=ms)a=m+1;else b=m}
 return Math.max(0,a-1);
}
function seriesValue(point,metric){
 return point?.[metric==='outside'||metric==='range'?'temp':metric];
}
function bounds(data,metric){
 const arr=data.hours;
 const ok=p=>num(seriesValue(p,metric));
 const first=arr.findIndex(ok);
 return first<0?[0,arr.length-1]:[first,arr.findLastIndex(ok)];
}
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
function cursor(s,now=Date.now()){
 const {data,metric}=s,span=spans[s.zoom],daily=span.unit==='day';
 const [first,last]=bounds(data,metric);
 const found=find(data.hours,s.at??now);
 const index=clamp(found,first,last),h=data.hours[index];
 const list=daily?data.days:data.hours,selected=daily?h.day:index;
 const low=daily?data.hours[first].day:first,high=daily?data.hours[last].day:last;
 const start=clamp(selected-Math.floor(span.length/4),low,Math.max(low,high-span.length+1));
 const points=Array.from({length:span.length},(_,i)=>start+i<=high?list[start+i]:null);
 return {daily,h,span,first,last,low,high,list,points,selected,start,pos:selected-start,point:list[selected],index,clipped:index!==found};
}
function atDay(d,clock){
 return (d.hours.find(p=>time(p.ms)===clock)||d.hours.find(p=>time(p.ms)>clock)||d.hours.at(-1)).ms;
}
function move(s,ticks,now=Date.now()){
 if(!s.data)return;
 const v=cursor(s,now);
 const dest=v.list[clamp(v.selected+ticks,v.low,v.high)];
 s.at=v.daily?atDay(dest,time(v.h.ms)):dest.ms;
 s.at=clamp(s.at,s.data.hours[v.first].ms,s.data.hours[v.last].ms);
}
function jump(s,column,drill,now=Date.now()){
 if(!s.data)return;
 const v=cursor(s,now),group=v.span.length/8;
 const i=Math.floor(v.pos/group)===column?v.pos:column*group;
 const dest=v.points[i];
 if(!dest)return;
 s.at=v.daily?atDay(dest,v.selected===dest.hours[0].day?time(v.h.ms):'12:00'):dest.ms;
 if(drill)s.zoom=clamp(s.zoom+1,0,3);
}
async function request(url){
 const r=await fetch(url,{headers:{Accept:'application/json','User-Agent':'Meridian weather view / Stream Deck'},signal:AbortSignal.timeout(9500)});
 if(!r.ok){await r.body?.cancel();throw Error('Weather HTTP '+r.status)}
 return r.json();
}
let cached,airCache,attempt=0,manual=0,pending=null;
function load(retry=false){
 if(pending)return pending;
 const clock=Date.now();
 if(clock<attempt&&(!retry||clock<manual))return Promise.resolve(cached);
 attempt=clock+120000;
 manual=clock+15000;
 pending=Promise.allSettled([request(weatherURL),request(airURL)]).then(([weather,air])=>{
   const now=Date.now();
   if(air.value?.hourly?.time?.length)airCache={feed:air.value,stamp:now};
   if(weather.status==='fulfilled'){
     const usable=airCache&&now-airCache.stamp<6*hour;
     const data=parse(weather.value,usable?airCache.feed:null,now);
     data.airOld=air.status==='rejected'&&!!usable;
     cached=data;
     attempt=now+(data.airAvailable&&!data.airOld?900000:180000);
   }else throw Error('Weather unavailable');
   return cached;
 }).catch(()=>{
   if(cached&&Date.now()-cached.stamp<=6*hour)cached={...cached,old:true};
   else cached=undefined;
   return cached;
 }).finally(()=>{pending=null});
 return pending;
}
module.exports={load,parse,hour,metrics,spans,cursor,current,move,jump,atDay,clamp,seriesValue,dateKey,time,dayName,shortDate};
