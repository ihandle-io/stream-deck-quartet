'use strict';
const {audio,cap,cities}=require('./faces.cjs');
const {zones}=require('./art.cjs');
const t=require('./cal-time.cjs');
const {view,windowFor,eventsFor}=require('./cal-view.cjs');
const windows=process.platform==='win32';
const {showEventTitles}=require('./settings.cjs');
const read=require(windows?'./win-calendar.cjs':'./cal-source.cjs');
const slotDay=d=>Number(d.slice(8));
const pad=n=>String(n).padStart(2,'0');
const cycle=(n,k)=>((n%k)+k)%k;

module.exports=({send,debug,switchProfile,stripChanged=()=>{},launch} )=>{
 const active=new Map();
 function discard(s){
   if(active.get(s.device)!==s)return;
   for(const k of ['timeout','update','draw','read','retry'])clearTimeout(s[k]);
   active.delete(s.device);s.token++;s.byDay.clear();s.frame=null;s.keys.clear();stripChanged();
 }
 function draw(s){
   if(active.get(s.device)!==s||s.closing)return;
   s.ix=cap(s.ix,0,Math.max(0,eventsFor(s).length-1));
   s.frame=view(s);
   for(const [ctx,key] of s.keys){
     const markup=key.slot===36?s.frame.panels[5]:s.frame.keys[key.slot];
     if(!markup||markup===key.last)continue;
     const image='data:image/svg+xml;base64,'+Buffer.from(markup).toString('base64');
     if(key.slot===36)send('setFeedback',ctx,{panel:image});
     else send('setImage',ctx,{image,target:0});
     key.last=markup;
   }
   stripChanged();
 }
 function show(s,immediate=false){
   if(immediate){clearTimeout(s.draw);s.draw=null;draw(s);return}
   if(!s.draw)s.draw=setTimeout(()=>{s.draw=null;draw(s)},30);
 }
 function query(s,request=false,force=false){
   if(s.closing||active.get(s.device)!==s)return;
   const {from,to}=windowFor(s),zone=zones[s.zoneId];
   const span=zone+'/'+from+'/'+to;
   if(s.requesting)return;
   if(!request&&!force&&s.span===span)return;
   clearTimeout(s.read);clearTimeout(s.update);
   const id=++s.token;
   if(span!==s.span||request){
     s.byDay.clear();s.status=request?'waiting':'loading';s.span=span;
   }
   s.requesting=request;
   s.read=setTimeout(async()=>{
     if(s.closing||id!==s.token||active.get(s.device)!==s)return;
     let value;
     try{value=await read({from:t.instant(from,0,0,zone),to:t.instant(to,0,0,zone),zone,request})}catch{}
     if(id!==s.token||active.get(s.device)!==s)return;
     s.requesting=false;
     const current=windowFor(s);
     if(zone!==zones[s.zoneId]||current.from!==from||current.to!==to){
       query(s,false,true);show(s);return;
     }
     s.byDay.clear();
     try{
       s.status=value?.status||'error';
       if(s.status==='ready'){
         // Mask before grouping. Calendar titles must never reach the in-memory
         // day index, key artwork or encoder panels without explicit opt-in.
         const rows=showEventTitles?value.events:value.events.filter(Boolean).map(e=>({
           start:e.start,end:e.end,allDay:e.allDay,dayStart:e.dayStart,dayEnd:e.dayEnd,
           color:e.color,title:'Busy'
         }));
         s.byDay=t.group(rows,from,to,zone);
       }
     }catch{s.status='error'}
     show(s);
     s.update=setTimeout(()=>{query(s,false,true);show(s)},60000);
   },request?0:145);
 }
 function resetDate(s,ms=Date.now()){
   const local=t.wall(ms,zones[s.zoneId]);Object.assign(s,local);
   s.prefer=slotDay(s.day);s.ix=0;s.expanded=false;
 }
 function choose(s,date,keep=false){
   date=date<'1901-01-01'?'1901-01-01':date>'2099-12-31'?'2099-12-31':date;
   s.day=date;s.ix=0;s.expanded=false;
   if(!keep)s.prefer=slotDay(date);
 }
 function moveMonth(s,d){
   choose(s,t.month(d).slice(0,8)+pad(Math.min(t.days(d),s.prefer)),true);
 }
 function hours(s,n){
   const h=s.hour+n;
   choose(s,t.shift(s.day,Math.floor(h/24)));s.hour=cycle(h,24);
   const at=t.wall(t.instant(s.day,s.hour,s.minute,zones[s.zoneId]),zones[s.zoneId]);
   if(at.hour!==s.hour)s.hour=n<0?cycle(s.hour-1,24):at.hour;
 }
 function step(s,n){
   if(s.level<=2)moveMonth(s,t.shift(t.month(s.day),[12,3,1][s.level]*n,'month'));
   else if(s.level===3)choose(s,t.shift(s.day,n));
   else hours(s,n);
 }
 function zoom(s,level){
   s.level=cap(level,0,4);s.expanded=false;s.ix=0;
 }
 function exit(s){
   s.closing=true;clearTimeout(s.read);clearTimeout(s.update);
   switchProfile(s.device,{});
   s.retry=setTimeout(()=>{
     if(active.get(s.device)===s){s.closing=false;s.requesting=false;query(s,false,true);show(s)}
   },2500);
 }
 function link(s,ctx){
   if(s.status==='ready')launch('app',ctx);
   else if(s.status==='denied'||s.status==='restricted')launch('privacy',ctx);
   else if(s.status!=='waiting'){
     if(windows)launch('link',ctx);
     query(s,true,true);
   }
 }
 function goEvent(s,i){
   const event=eventsFor(s)[i];if(!event)return;
   if(s.level!==4){
     if(!event.allDay){s.hour=Math.floor(event.lo/60);s.minute=event.lo%60}
     s.level=4;s.ix=Math.max(0,eventsFor(s).indexOf(event));
     s.expanded=true;
   }else{s.ix=i;s.expanded=!s.expanded}
 }
 function keyPress(s,slot,ctx){
   const [id,v]=s.frame?.targets?.[slot]||[];
   if(id==='back'){exit(s);return}
   if(id==='out'){if(s.expanded)s.expanded=false;else zoom(s,s.level===0?2:s.level-1)}
   if(id==='today')resetDate(s);
   if(id==='link')link(s,ctx);
   if(id==='month'||id==='quarter'){moveMonth(s,v);zoom(s,id==='month'?2:1)}
   if(id==='day'||id==='date'){choose(s,v);zoom(s,id==='day'?3:2)}
   if(id==='weekday'){choose(s,t.shift(t.monday(s.day),v));zoom(s,2)}
   if(id==='hour'){s.hour=v;s.minute=0;zoom(s,4)}
   if(id==='event'||id==='expand')goEvent(s,v);
   if(id==='close')s.expanded=false;
   if(id==='quarterHour'){
     s.minute=v*15;s.expanded=false;
     const n=s.hour*60+s.minute;
     const index=eventsFor(s).findIndex(e=>!e.allDay&&e.lo<n+15&&e.hi>n);
     if(index>=0)s.ix=index;
   }
   if(id==='prev'||id==='next')hours(s,id==='prev'?-1:1);
   query(s);show(s,true);
 }
 function dial(s,col,event,p,ctx){
   if(s.closing)return;
   const ticks=event==='dialRotate'&&Number.isInteger(p?.ticks)?cap(p.ticks,-96,96):0;
   if(!ticks&&event!=='dialDown'&&event!=='touchTap')return;
   if(col===0){
     const instant=t.instant(s.day,s.hour,s.minute,zones[s.zoneId]);
     s.zoneId=ticks?cycle(s.zoneId+ticks,3):0;
     resetDate(s,instant);
   }else if(col===1)zoom(s,ticks?s.level+ticks:2);
   else if(col===2){
     if(ticks)choose(s,t.shift(s.day,ticks));else zoom(s,3);
   }else if(col===3){
     if(ticks)hours(s,ticks);else zoom(s,4);
   }else if(col===4){
     const list=eventsFor(s);
     if(ticks&&list.length)s.ix=cycle(s.ix+ticks,list.length);
     else if(!ticks){
       if(s.status!=='ready')link(s,ctx);
       else if(list.length)goEvent(s,s.ix);
       else zoom(s,3);
     }
   }else if(col===5){
     if(ticks)step(s,ticks);else resetDate(s);
   }
   query(s);show(s);
 }
 function open(device,id,now=Date.now()){
   if(!device)return;
   if(active.has(device))discard(active.get(device));
   const s={device,zoneId:Math.max(0,cities.indexOf(id)),level:2,keys:new Map(),token:0,byDay:new Map(),status:'loading'};
   resetDate(s,now);
   active.set(device,s);
   s.timeout=setTimeout(()=>{if(!s.keys.size)discard(s)},30000);
   debug('Opening calendar');
   switchProfile(device,{profile:'profiles/meridian-day',page:0});
 }
 function handle({device,event,context:ctx,payload:p,action}){
   const s=active.get(device);
   if(!s)return;
   const dialKey=action.endsWith('.scrub');
   if(event==='willAppear'){
     const pos=p?.coordinates,slot=dialKey?36:pos?9*pos.row+pos.column:p?.settings?.slot;
     if(!Number.isInteger(slot)||slot<0||slot>(dialKey?36:35))return;
     s.keys.set(ctx,{slot});
     if(s.keys.size===1){clearTimeout(s.timeout);query(s)}
     if(s.keys.size===37)debug('Calendar connected 36 keys + six panels');
     show(s);return;
   }
   const key=s.keys.get(ctx);
   if(!key)return;
   if(event==='willDisappear'){
     s.keys.delete(ctx);if(!s.keys.size)discard(s);return;
   }
   if(s.closing)return;
   if(dialKey){dial(s,5,event,p,ctx);return}
   if(event==='keyDown')key.down=true;
   if(event==='keyUp'&&key.down){key.down=false;keyPress(s,key.slot,ctx)}
 }
 function interact(device,id,event,p,ctx){
   const s=active.get(device);
   if(!s||!s.keys.size)return false;
   dial(s,audio.indexOf(id),event,p,ctx);return true;
 }
 function panel(device,id){return active.get(device)?.frame?.panels[audio.indexOf(id)]}
 function wake(){for(const s of active.values()){for(const k of s.keys.values())k.last=null;query(s,false,true);show(s)}}
 function shutdown(){for(const s of active.values())discard(s)}
 return {open,handle,panel,interact,wake,shutdown,owns:device=>active.has(device)};
};
