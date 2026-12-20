'use strict';
// Weather data by Open-Meteo (https://open-meteo.com/). Only the coordinates
// of the selected city are sent. Unix hours avoid ambiguous clock changes.
const hour=3600000, minute=60000;
const fields='temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,precipitation,snowfall';
const codes={
 0:['Clear'],1:['Mainly clear'],2:['Partly cloudy'],3:['Overcast'],
 45:['Fog','fog'],48:['Rime fog','fog'],
 51:['Drizzle','drizzle',.18],53:['Drizzle','drizzle',.33],55:['Drizzle','drizzle',.53],
 56:['Icy drizzle','ice',.24],57:['Icy drizzle','ice',.5],
 61:['Light rain','rain',.35],63:['Rain','rain',.6],65:['Heavy rain','rain',1],
 66:['Freezing rain','ice',.45],67:['Freezing rain','ice',.95],
 71:['Light snow','snow',.32],73:['Snow','snow',.63],75:['Heavy snow','snow',1],77:['Snow grains','snow',.24],
 80:['Showers','rain',.39],81:['Showers','rain',.66],82:['Downpour','rain',1],
 85:['Snow showers','snow',.4],86:['Heavy snow','snow',.96],
 95:['Thunderstorm','storm',.64],96:['Hailstorm','hail',.73],97:['Thunderstorm','storm',1],99:['Hailstorm','hail',1]
};
const cap=(x,a,b)=>Math.max(a,Math.min(b,x));
function decode(src,index){
 const val=name=>index===undefined?src?.[name]:src?.[name]?.[index];
 const code=val('weather_code'),stamp=val('time');
 if(!Number.isInteger(stamp)||!Number.isInteger(code)||!codes[code])return;
 const [label,kind='dry',strength=0]=codes[code];
 const field=(k,a,b,def)=>Number.isFinite(val(k))?cap(val(k),a,b):def;
 const cloud=field('cloud_cover',0,100,[0,18,53,97][code]??87)/100;
 const cover=code<=3?cap(cloud,[0,.07,.29,.80][code],[.06,.31,.8,1][code]):Math.max(kind==='fog'?.58:.62,cloud);
 const temp=field('temperature_2m',-100,70,null);
 const wind=field('wind_speed_10m',0,180,0);
 const dir=field('wind_direction_10m',0,360,270);
 const drift=-Math.sin(dir*Math.PI/180)*wind;
 const snow=kind==='snow',thunder=kind==='storm'||kind==='hail';
 const wet=field(snow?'snowfall':'precipitation',0,120,0);
 const rate=cap(strength+(strength?Math.min(.18,wet*(snow?.1:.035)):0),0,1);
 return {label,code,kind,rate,cover,temp,wind,drift,thunder,snow,stamp:stamp*1000};
}
function parse(body,city,now){
 if(!Number.isFinite(body?.latitude)||!Number.isFinite(body?.longitude)||Math.abs(body.latitude-city.lat)>.65||Math.abs(body.longitude-city.lon)>.65)throw Error('wrong location');
 const current=decode(body?.current);
 if(!current||now-current.stamp>45*minute||current.stamp-now>5*minute)throw Error('outdated');
 const hours=new Map(),h=body.hourly;
 if(Array.isArray(h?.time))for(let i=0;i<h.time.length;i++){
  const item=decode(h,i);
  if(item)hours.set(item.stamp,item);
 }
 return {current,hours,fetched:now};
}
async function request(city){
 const url='https://api.open-meteo.com/v1/forecast?latitude='+city.lat+'&longitude='+city.lon+
  '&timeformat=unixtime&past_days=2&forecast_days=4&current='+fields+'&hourly='+fields;
 const r=await fetch(url,{headers:{Accept:'application/json','User-Agent':'Meridian skyline clocks / Stream Deck'},signal:AbortSignal.timeout(8500)});
 if(!r.ok){await r.body?.cancel();throw Error('weather HTTP '+r.status)}
 return r.json();
}
function create(load=request,clock=Date.now){
 const cache=new Map();
 function refresh(city,entry){
  if(entry.pending||clock()<entry.next)return;
  entry.pending=Promise.resolve().then(()=>load(city)).then(body=>{
   entry.value=parse(body,city,clock());entry.old=false;
   entry.next=clock()+10*minute;
  }).catch(()=>{entry.old=true;entry.next=clock()+2*minute}).finally(()=>{entry.pending=null});
 }
 function read(city,time,preview){
  let entry=cache.get(city.id);
  if(!entry){entry={next:0};cache.set(city.id,entry)}
  const now=clock();
  if(entry.value?.fetched>now+5*minute){entry.value=null;entry.next=0}
  refresh(city,entry);
  const data=entry.value;
  if(!data)return {state:entry.old?'Offline':'Loading'};
  if(now-data.current.stamp>45*minute)return {state:'Offline'};
  const item=preview?data.hours.get(Math.floor(time/hour)*hour):data.current;
  if(!item)return {state:'No data'};
  return {item,state:entry.old?'Cached':preview?'Hourly':'Now'};
 }
 return {read};
}
module.exports={codes,decode,request,parse,create};
