'use strict';
// An external provider can atomically replace an ordinary JSON file. No code,
// credentials, URLs, shell commands or provider libraries are loaded from it.
const fs=require('node:fs/promises');
const {span}=require('./ranges.cjs');
const {marketFile}=require('./settings.cjs');
const symbols=['eur','usd','eurusd','btc','ibov','dow','stoxx','ant','gold'];
const day=86400000, maxBytes=8*1024*1024;
const positive=x=>Number.isFinite(x)&&x>0&&x<1e15;
const validTime=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<=Date.now()+90000;
const percent=(price,ref)=>positive(ref)?(price/ref-1)*100:null;
async function read(){
 if(!marketFile)return {};
 try{
  const st=await fs.lstat(marketFile);
  if(!st.isFile()||st.size>maxBytes)return {};
  const buf=await fs.readFile(marketFile);
  if(buf.length>maxBytes)return {};
  const data=JSON.parse(buf.toString('utf8').replace(/^\uFEFF/,''));
  if(data&&typeof data==='object'&&!Array.isArray(data))return data;
 }catch{} // Do not expose private paths or invalid file contents in logs.
 return {};
}
function series(raw){
 if(!Array.isArray(raw?.points)||raw.points.length>100000)return [];
 const sorted=new Map();
 for(const point of raw.points){
  if(Array.isArray(point)&&validTime(point[0])&&positive(point[1]))sorted.set(point[0],point[1]);
 }
 return Array.from(sorted).sort((a,b)=>a[0]-b[0]);
}
async function getMarkets(){
 const data=await read(),result={};
 for(const id of symbols){
  const raw=data[id],last=series(raw).at(-1);
  if(!last)continue;
  const [time,price]=last;
  result[id]={time,price,change:percent(price,raw.previous),week:percent(price,raw.weekAgo),source:'Local'};
 }
 return result;
}
function cutoff(ms,r){
 if(r.minutes)return ms-r.minutes*60000;
 if(r.id==='1d'||r.id==='1w')return ms-(r.id==='1d'?1:7)*day;
 const d=new Date(ms),date=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-({'1mo':1,'3mo':3,'6mo':6,'1y':12,'5y':60}[r.id]));
 const last=new Date(d);last.setUTCMonth(last.getUTCMonth()+1,0);
 d.setUTCDate(Math.min(date,last.getUTCDate()));
 return d.getTime();
}
async function getSeries(id,rangeId='1d'){
 if(!symbols.includes(id))throw new RangeError('Unknown symbol');
 const data=await read(),raw=data[id],all=series(raw),zoom=span(rangeId);
 if(!all.length)throw Error('No local data');
 const from=cutoff(all.at(-1)[0],zoom),points=all.filter(p=>p[0]>=from);
 if(points.length<2)throw Error('Not enough observations');
 let hi=points[0],lo=points[0];
 for(const p of points){if(p[1]>hi[1])hi=p;if(p[1]<lo[1])lo=p}
 // A path spanning thousands of samples is expensive to repeat on 36 keys.
 // Preserve both extrema of each bucket in their actual time order.
 let visible=points;
 if(points.length>2000){
  visible=[points[0]];
  const size=Math.ceil(points.length/999);
  for(let i=1;i<points.length-1;i+=size){
   let a=points[i],b=a;
   for(let j=i+1;j<Math.min(i+size,points.length-1);j++){
    if(points[j][1]<a[1])a=points[j];
    if(points[j][1]>b[1])b=points[j];
   }
   if(a===b)visible.push(a);else visible.push(...(a[0]<b[0]?[a,b]:[b,a]));
  }
  visible.push(points.at(-1));
 }
 const result={id,rangeId:zoom.id,points:visible,open:points[0][1],timeZone:'UTC',source:'Local',
  high:hi[1],low:lo[1],highTime:hi[0],lowTime:lo[0],
  previous:zoom.id==='1d'&&positive(raw.previous)?raw.previous:null};
 if(zoom.id!=='1d')result.reference=result.open;
 if(zoom.minutes)result.windowStart=from;
 if(positive(raw.volume)&&['btc','ant'].includes(id))result.volume=id==='btc'?
  {value:raw.volume,unit:'USD',label:'24h vol'}:{value:raw.volume,unit:'shares',label:'Volume'};
 return result;
}
module.exports={getDay:id=>getSeries(id),getSeries,getMarkets};
