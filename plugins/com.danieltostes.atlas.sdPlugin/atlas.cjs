'use strict';
const geo=require('./geo.cjs'),map=require('./map.cjs'),orbit=require('./orbit.cjs');
const {cities}=geo;
const minute=60000,day=86400000;
const wrap=(n,len)=>((n%len)+len)%len,cap=(n,max,min=0)=>Math.max(min,Math.min(max,n));
const zooms=[1,1.5,2,2.5,3,4,5,6];
const rates=[1,5,15,30,60,120,240,480];
class Atlas {
 constructor(now=Date.now()){this.reset(now)}
 reset(now){
   this.mode='earth';this.a=0;this.b=1;this.field=0;this.zoom=0;
   this.live(now);
 }
 live(now){
   this.playing=false;this.anchor=now;this.when=null;this.rateIdx=this.mode==='iss'?1:4;
   this.passCache=null;
 }
 time(now){
   if(this.when===null)return now;
   const t=this.when+(this.playing?(now-this.anchor)*rates[this.rateIdx]*60:0);
   const max=this.mode==='iss'?now+day:now+366*day;
   if(t>max){this.when=max;this.playing=false;return max}
   return Math.round(t);
 }
 fix(t,now){
   this.anchor=now;this.playing=false;
   this.when=this.mode==='iss'?cap(t,now+day,now-90*minute):cap(t,now+366*day,now-366*day);
 }
 city(index,target=false){
   const f=target?'b':'a',other=target?'a':'b';
   if(this[other]===index)this[other]=this[f];
   this[f]=index;
 }
 pass(city,time,epoch){
    const c=this.passCache;
    if(c&&c.city===city&&c.epoch===epoch&&time>=c.start&&time<=(c.value?.end??(c.start+10*minute)))return c.value;
    const value=orbit.nextPass(city.lat,city.lon,time);
    this.passCache={city,epoch,start:time,value};
    return value;
 }
 snapshot(now=Date.now()){
   const time=this.time(now),city=cities[this.a],to=cities[this.b],mode=this.mode;
   const pos=mode==='iss'?orbit.position(time):null;
   const zoom=zooms[this.zoom],proj=map.projection(pos||(mode==='route'?to:city),zoom);
   const s={time,mode,live:this.when===null,offline:mode==='iss'&&!pos&&!orbit.position(now),city,to,zoom,proj,pos,playing:this.playing,rate:rates[this.rateIdx],shift:this.when===null?0:(time-now)/minute,field:this.field,loading:this.loading};
   if(mode==='earth'){
     const key=this.a+'/'+new Date(time).toLocaleDateString('en-GB',{timeZone:city.zone});
     if(this.sunCache?.key!==key)this.sunCache={key,value:geo.solarDay(city.lat,city.lon,city.zone,time)};
     s.solar=this.sunCache.value;
   }
   if(mode==='route')s.km=geo.distance(city,to);
   if(pos){
     s.track=orbit.track(time);
     s.pass=this.pass(city,time,pos.epoch);
   }
   s.frameKey=[mode,this.a,this.b,zoom,Math.floor(time/(mode==='iss'?1000:minute)),pos?.epoch].join('|');
   return s;
 }
 press(kind,slot,held=false,now=Date.now()){
   if(kind==='map'){
     const s=this.snapshot(now),index=map.pick(slot,s.proj);
     this.city(index,this.mode==='route'&&!held);
   }else if(kind==='earth')this.reset(now);
   else if(kind==='route'||kind==='iss'){
     const old=this.mode;this.mode=old===kind?'earth':kind;this.zoom=0;
     if(old==='iss'||this.mode==='iss')this.live(now);
   }
 }
 knob(i,ticks,held=false,now=Date.now()){
   const push=!ticks,fly=this.mode==='route',iss=this.mode==='iss';
   if(i===0){
     if(push&&held){
       const city=cities[this.a];
       if(process.platform==='win32')return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(city.lat+','+city.lon);
       return 'https://maps.apple.com/?ll='+city.lat+','+city.lon+'&q='+encodeURIComponent(city.name);
     }
     this.city(push?0:wrap(this.a+ticks,cities.length));
   }
   if(i===1){
     if(fly){
       if(push)[this.a,this.b]=[this.b,this.a];
       else this.city(wrap(this.b+ticks,cities.length),true);
     }else if(iss){
       const s=this.snapshot(now);
       if(push&&!s.pos)this.live(now);
       else if(push&&s.pass){
         this.fix(s.pass.peak,now);
       }else if(ticks)this.fix(s.time+ticks*minute,now);
     }else this.field=wrap(this.field+(ticks||1),3);
   }
   if(i===2)this.zoom=push?(this.zoom?0:3):cap(this.zoom+ticks,zooms.length-1);
   if(i===3||i===4){
     if(push)this.live(now);
     else this.fix(this.time(now)+ticks*(iss?(i===3?minute:60*minute):(i===3?15*minute:day)),now);
   }
   if(i===5){
     const t=this.time(now);
     if(this.playing||push){this.when=t;this.anchor=now}
     if(push)this.playing=!this.playing;
     else this.rateIdx=cap(this.rateIdx+ticks,iss?3:rates.length-1);
   }
 }
}
module.exports={Atlas,zooms,rates};
