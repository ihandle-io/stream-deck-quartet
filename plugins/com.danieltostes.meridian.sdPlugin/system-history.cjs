'use strict';
// A six-hour, in-memory timeline shared by the dashboard and the detail screens.
// Every entry is the same one-second sample used by the dashboard. No file writes.
const windows=[
 [15,'15 sec'],[60,'1 min'],[300,'5 min'],[900,'15 min'],[3600,'1 hour'],[21600,'6 hours']
];
const limit=windows.at(-1)[0]*1000;
const signals={
 cpu:     ['CPU','cpu','%','#63DBFF','cputemp','ram','gpu'],
 ram:     ['RAM','ram','%','#ADF480','cpu','gpu','battery'],
 gpu:     ['GPU','gpu','%','#C49CFF','gputemp','ram','cpu'],
 cputemp: ['CPU °C','cpuTemp','°','#FFB36C','gputemp','cpu','gpu'],
 gputemp: ['GPU °C','gpuTemp','°','#FF849E','cputemp','gpu','cpu'],
 down:    ['Down','down','Mbps','#4DE9C0','up','cpu','ram'],
 up:      ['Up','up','Mbps','#7AAFFF','down','cpu','ram'],
 fps:     ['FPS','fps','fps','#FFDA74','gpu','cpu','battery'],
 battery: ['Battery','battery','%','#81E595','cputemp','ram','fps'],
 mac:     [(process.platform==='win32'?'Windows':'Mac'),null,'%','#A8EBDC','cpu','ram','gpu']
};
const value=(sample,id)=>sample?.[signals[id][1]];
class Timeline{
 constructor(){
  this.ring=Array(21632);this.count=0;this.next=0;
 }
 get latest(){return this.count?this.ring.at(this.next-1):undefined}
 append(t,stats){
  // A backwards clock adjustment starts a fresh, correctly ordered timeline.
  if(t<this.latest?.t){this.count=0;this.next=0;this.ring.fill(undefined)}
  if(t===this.latest?.t){this.ring.at(this.next-1).stats=stats;return}
  this.ring[this.next]={t,stats};
  this.next=(this.next+1)%this.ring.length;
  this.count=Math.min(this.count+1,this.ring.length);
  this.prune(t);
 }
 prune(t){
  while(this.count){
   const head=(this.next-this.count+this.ring.length)%this.ring.length;
   if(this.ring[head].t>=t-limit)break;
   this.ring[head]=undefined;this.count--;
  }
 }
 view(index,now=Date.now()){
  this.prune(now);
  const recent=this.latest;
  const live=!!recent&&now-recent.t<=3500&&now>=recent.t;
  const end=live?recent.t:now;
  const start=end-windows[index][0]*1000;
  const items=[];
  for(let n=1;n<=this.count;n++){
   const item=this.ring.at(this.next-n);
   if(item.t<start)break;
   if(item.t<=end)items.push(item);
  }
  items.reverse();
  // Fill the width as soon as possible. Never stretch a single sample across time.
  const begin=Math.max(start,Math.min(end-15000,items[0]?.t??start));
  return {items,begin,end,live,index};
 }
}
// Compute exact summary values before reducing each group of adjacent pixels
// to the actual high and low readings in time order. Never connect missing data.
function trace(view,id){
 const {items,begin,end}=view;
 let count=0,total=0,lo=Infinity,hi=-Infinity,peak;
 const segments=[];
 let run,last,bucket=-1,min,max;
 function flush(){
  if(!min)return;
  if(min===max)run.push(min);
  else if(min.t<max.t)run.push(min,max);
  else run.push(max,min);
  min=max=null;
 }
 function close(){
  if(!run)return;
  flush();
  if(run.at(-1)!==last)run.push(last);
  segments.push(run);run=null;bucket=-1;
 }
 for(const {t,stats} of items){
  const n=value(stats,id);
  if(!Number.isFinite(n)){close();continue}
  count++;total+=n;lo=Math.min(lo,n);
  const point={t,n,x:16+868*(t-begin)/(end-begin)};
  if(n>hi){hi=n;peak=point}
  if(run&&t-last.t>2800)close();
  if(!run){run=[point];last=point;continue}
  const b=Math.floor(point.x/3);
  if(b!==bucket){flush();bucket=b}
  if(!min||n<min.n)min=point;
  if(!max||n>max.n)max=point;
  last=point;
 }
 close();
 return {id,count,segments,avg:count?total/count:null,lo:count?lo:null,hi:count?hi:null,peak};
}
module.exports={signals,windows,value,Timeline,trace};
