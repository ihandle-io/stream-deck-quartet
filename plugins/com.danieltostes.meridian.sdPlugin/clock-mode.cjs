'use strict';
const {svg,txt,icon,audio}=require('./faces.cjs');
const {infoPanels,actions}=require('./clock-media.cjs');
const {tint}=require('./clock-fx.cjs');
const {Scene,cities,daylight}=require('./clock-scene.cjs');
const white='#F9FCFF',mint='#84F4CF',gold='#FFD18C',aqua='#8CDDFF',pink='#FFADE0';
const pngOrSvg=s=>s.startsWith('data:')?s:'data:image/svg+xml;base64,'+Buffer.from(s).toString('base64');
const fmts=cities.map(({zone:timeZone})=>new Intl.DateTimeFormat('en-GB',{timeZone,hourCycle:'h23',weekday:'short',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'shortOffset'}));
function local(i,ms){
 const d=Object.fromEntries(fmts[i].formatToParts(ms).map(p=>[p.type,p.value]));
 return {h:d.hour,m:d.minute,s:d.second,day:d.weekday.toUpperCase(),date:d.day+' '+d.month,zone:d.timeZoneName.replace('GMT','UTC')};
}
function analog(d,accent){
 let g='<circle cx="50" cy="50" r="42" stroke="#E4ECFF" fill="none" stroke-opacity=".42" stroke-width="1.5"/>';
 const hand=(angle,y1,y2,stroke,w)=>'<path d="M50 '+y1+'V'+y2+'" stroke="'+stroke+'" stroke-linecap="round" stroke-width="'+w+'" transform="rotate('+angle+' 50 50)"/>';
 for(let k=0;k<12;k++)g+=hand(k*30,12,k%3===0?18:14,white,k%3===0?3:2);
 g+=hand((+d.h%12)*30+d.m*.5,50,31,white,6)+hand(d.m*6+d.s*.1,50,21,white,4)+hand(d.s*6,56,17,accent,2);
 return g+'<circle cx="50" cy="50" r="4" fill="'+accent+'"/>';
}
function clockRow(f,ms){
 const d=local(f.i,ms),a=f.accent;
 const bg='<defs><linearGradient id="sky" x1="0" x2="0" y1="0" y2="1"><stop stop-color="'+f.top+'"/><stop offset="1" stop-color="'+f.sky+'"/></linearGradient></defs><rect width="100" height="100" fill="url(#sky)"/>';
 const digit=c=>txt(c,85,96,white,86);
 const colon=[33,67].map(y=>'<circle cx="50" cy="'+y+'" r="'+(d.s%2?7.4:9)+'" fill="'+a+'"/>').join('');
 const title=(x,y)=>txt(x,41,23,white,88)+txt(y,73,21,a,86);
 return [icon('back',31,16,38,a,2)+txt('Back',79,21),title(d.day,d.date),digit(d.h[0]),digit(d.h[1]),colon,digit(d.m[0]),digit(d.m[1]),title(cities[f.i].name,d.zone),analog(d,a)].map(body=>pngOrSvg(svg(bg+body,f.top)));
}
function panels(f,shift,playing,wx){
 const hhmm=ms=>{const d=local(f.i,ms);return d.h+':'+d.m};
 const pad=n=>String(n).padStart(2,'0');
 const t=Math.abs(Math.round(shift)),offset=(shift>0?'+':'-')+pad(Math.floor(t/60))+':'+pad(t%60);
 const card=(label,value,type,c,bg='#0C1424')=>svg(
  '<path d="M1 22V78" stroke="#42536A" stroke-width="1" opacity=".65"/>'+
  (type==='up'||type==='down'?txt(type==='up'?'↑':'↓',32,24,c,24,28):icon(type,17,13,22,c,2))+txt(label,31,20,c,141,111)+txt(value,78,36,white,175,100),bg,true);
 const item=wx?.item;
 const temp=Number.isFinite(item?.temp)?Math.round(item.temp)+'°C':'';
 const details=wx?.state==='Now'?f.stage:wx?.state;
 const sky=wx?svg(icon(playing?'stop':'play',17,7,21,gold,2)+
  txt(playing?'Stop tour':'Play day',25,19,gold,140,110)+
  txt(item?.label??f.stage,61,30,white,177,100)+
  txt([details,temp].filter(Boolean).join(' · '),87,19,wx.state==='Now'?aqua:gold,178,100),'#19182A',true):
  card(playing?'Stop tour':'Play day',f.stage,playing?'stop':'play',gold,'#19182A');
 return [
   sky,
   card('City',cities[f.i].name,'globe',aqua,'#10233A'),
   card('Sunrise',hhmm(f.rise),'up',gold),
   card('Sunset',hhmm(f.set),'down',pink),
   card('Solar noon',hhmm((f.rise+f.set)/2),'sun',gold),
   card(playing||shift?'Reset':'Time',playing?'Tour':shift?offset:'Live','clock',playing||shift?gold:mint,'#0C292B')
 ];
}
function create({send,mediaFactory=require('./media-player.cjs'),switchProfile,skyFeed=require('./clock-weather.cjs').create(),debug=()=>{},stripChanged=()=>{},busy=()=>false}){
 const active=new Map();
 const media=mediaFactory({debug,changed(){
  for(const s of active.values()){s.control=null;schedule(s,16)}
 }});
 function stopIfHidden(){
  if(![...active.values()].some(s=>s.info&&!s.closing))media.stop();
 }
 function discard(s){
  if(active.get(s.device)!==s)return;
  clearTimeout(s.timer);clearTimeout(s.expire);active.delete(s.device);s.keys.clear();
  stopIfHidden();stripChanged();
 }
 function rebuild(s,ms=Date.now()+s.shift*60000,wx){
  s.time=ms;s.wx=wx;s.stamp=null;
  s.light=tint(daylight(s.i,s.time),wx?.item);
  s.panels=panels(s.light,s.shift,s.tour!==undefined,wx);
  if(s.info)infoPanels(s.panels,media.snapshot());
  stripChanged();
 }
 function paint(s){
  if(active.get(s.device)!==s||s.closing||!s.keys.size)return;
  if(!busy()){
   try{
    const now=Date.now();
    if(s.tour!==undefined){
     const n=Math.floor((now-s.tour)/500);
     if(n>=96){s.tour=undefined;s.shift=0}
     else s.shift=n*15;
    }
    const ms=now+s.shift*60000;
    const wx=skyFeed?.read(cities[s.i],ms,!!s.shift||s.tour!==undefined);
    if(s.wx?.item!==wx?.item||s.wx?.state!==wx?.state||s.light.i!==s.i||Math.floor(ms/60000)!==Math.floor(s.time/60000)||s.control!==String(s.shift)+':'+(s.tour!==undefined)){
     s.control=String(s.shift)+':'+(s.tour!==undefined);rebuild(s,ms,wx);
    }
    const stamp=s.i+':'+Math.floor(ms/1000);
    if(stamp!==s.stamp){s.row=clockRow(s.light,ms);s.stamp=stamp}
    const scene=s.scene.frame(s.i,ms,now,wx?.item,{...media.snapshot(),info:s.info});
    const all=[...s.row,...scene,pngOrSvg(s.panels[5])];
    for(const [ctx,k] of s.keys){
     const image=all[k.slot];if(k.last===image)continue;
     if(k.slot===36)send('setFeedback',ctx,{panel:image});
     else send('setImage',ctx,{image,target:0});
     k.last=image;
    }
    if(!s.shown&&s.keys.size>=36){s.shown=true;debug('Skyline clock '+cities[s.i].id+' rendered')}
   }catch(e){if(!s.warned)debug('Clock render '+String(e.stack||e).slice(0,250));s.warned=true}
  }
  schedule(s,250);
 }
 function schedule(s,delay=32){
  clearTimeout(s.timer);
  if(!s.closing&&s.keys.size&&active.get(s.device)===s)s.timer=setTimeout(()=>paint(s),delay).unref();
 }
 function open(device,id){
  const i=cities.findIndex(c=>c.id===id);
  if(i<0||!device)return;
  if(active.has(device))discard(active.get(device));
  const s={i,device,shift:0,scene:new Scene(),keys:new Map()};
  active.set(device,s);rebuild(s);
  s.expire=setTimeout(()=>{if(!s.keys.size)discard(s)},30000).unref();
  switchProfile(device,{profile:'profiles/meridian-day',page:0});
 }
 function controls(s,dial,event,p){
  if(s.closing)return;
  const click=event==='dialDown'||event==='touchTap';
  const ticks=event==='dialRotate'&&Number.isInteger(p?.ticks)?p.ticks:0;
  if(!click&&!ticks)return;
  if(dial===1){s.i=((s.i+(ticks||1))%3+3)%3}
  else if(dial===0&&click){
   s.tour=s.tour===undefined?Date.now():undefined;s.shift=0;
  }else if(dial>=2&&dial<=4&&click){
   const f=daylight(s.i,Date.now()+s.shift*60000);
   const target=[f.rise,f.set,(f.rise+f.set)/2][dial-2];
   s.tour=undefined;s.shift=(target-Date.now())/60000;
  }else if(dial===5){
   s.tour=undefined;
   s.shift=click?0:Math.min(1440,Math.max(-1440,Math.round(s.shift)+ticks*15));
  }else return;
  if(s.info){s.info=false;stopIfHidden()}
  s.control=null;schedule(s);
 }
 function interact(device,id,event,p){
  const s=active.get(device),dial=audio.indexOf(id);
  if(!s||dial<0)return false;
  controls(s,dial,event,p);return true;
 }
 function handle({device,action,context:ctx,event,payload:p}){
  const s=active.get(device);if(!s)return;
  const dial=action?.endsWith('.scrub');
  if(event==='willAppear'){
   const q=p?.coordinates,slot=dial?36:q?9*q.row+q.column:p?.settings?.slot;
   if(!Number.isInteger(slot)||slot<0||slot>(dial?36:35))return;
   clearTimeout(s.expire);s.keys.set(ctx,{slot});
   schedule(s);return;
  }
  const key=s.keys.get(ctx);if(!key)return;
  if(event==='willDisappear'){
   s.keys.delete(ctx);if(!s.keys.size)discard(s);return;
  }
  if(s.closing)return;
  if(dial){controls(s,5,event,p);return}
  if(event==='keyDown')key.down=true;
  if(event==='keyUp'&&key.down){
   key.down=false;
   const command=actions[key.slot-29];
   if(command){
    s.info=command==='info'?!s.info:true;
    if(s.info){media.start();media.press(command)}else stopIfHidden();
    s.control=null;schedule(s,15);return;
   }
   s.closing=true;clearTimeout(s.timer);
   s.expire=setTimeout(()=>{s.closing=false;schedule(s)},2500).unref();
   switchProfile(device,{});
  }
 }
 return {open,handle,interact,owns:device=>active.has(device),panel:(device,id)=>active.get(device)?.panels?.[audio.indexOf(id)],
  wake(){for(const s of active.values()){s.tour=undefined;s.shift=0;s.control=null;for(const k of s.keys.values())k.last=null;schedule(s)}},
  shutdown(){for(const s of active.values())discard(s)}};
}
module.exports=create;
module.exports.preview={clockRow,panels,local};
