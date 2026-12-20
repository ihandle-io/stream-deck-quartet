'use strict';
const d=require('./wx-data.cjs'),{view}=require('./wx-view.cjs'),{audio}=require('./faces.cjs');
const defaultZoom=m=>m==='range'?1:2;
const wrap=(n,len)=>(n%len+len)%len;
module.exports=({send,debug,switchProfile,stripChanged=()=>{},busy=()=>false,launch,load=d.load})=>{
 const active=new Map();
 const live=s=>active.get(s.device)===s;
 function discard(s){
   if(!live(s))return;
   active.delete(s.device);
   clearTimeout(s.expire);clearTimeout(s.queue);clearInterval(s.poll);
   stripChanged();
 }
 function draw(s){
   s.queue=null;
   if(!live(s)||s.closing||!s.keys.size)return;
   if(busy()){request(s,75);return}
   try{
     s.frame=view(s);
     for(const [ctx,k] of s.keys){
       const markup=k.slot===36?s.frame.panels[5]:s.frame.keys[k.slot];
       if(k.sent===markup)continue;
       const image='data:image/svg+xml;base64,'+Buffer.from(markup).toString('base64');
       if(k.slot===36)send('setFeedback',ctx,{panel:image});
       else send('setImage',ctx,{image,target:0});
       k.sent=markup;
     }
     stripChanged();
   }catch(e){debug('Weather rendering error '+String(e).slice(0,125))}
 }
 function request(s,delay=32){
   if(live(s)&&!s.queue&&!s.closing)s.queue=setTimeout(()=>draw(s),delay);
 }
 async function refresh(s,retry=false){
   if(s.loading||!live(s)||!s.keys.size||s.closing)return;
   s.loading=true;
   let data;
   try{data=await load(retry)}catch(e){debug('Weather refresh error '+String(e).slice(0,125))}
   if(!live(s))return;
   s.loading=false;s.failed=!data;s.data=data;
   if(data&&s.tomorrow){
     const now=d.current(data);
     const next=data.days[data.hours[now].day+1];
     if(next)s.at=d.atDay(next,'12:00');
     s.tomorrow=false;
   }
   request(s);
 }
 function open(device,id,forecast=0){
   if(!device||!d.metrics.includes(id))return;
   if(active.has(device))discard(active.get(device));
   const s={device,metric:id,original:id,zoom:defaultZoom(id),at:null,tomorrow:!!forecast,detail:0,keys:new Map()};
   active.set(device,s);
   s.expire=setTimeout(()=>{if(!s.keys.size)discard(s)},30000);
   switchProfile(device,{profile:'profiles/meridian-day',page:0});
 }
 function back(s){
   s.closing=true;
   s.expire=setTimeout(()=>{if(live(s)){s.closing=false;request(s)}},2500);
   switchProfile(s.device,{});
 }
 function now(s){
   s.at=null;s.tomorrow=false;
   refresh(s,!!s.failed||!!s.data?.old||(s.metric==='air'&&!s.data?.airAvailable));
 }
 function change(s,m){
   s.metric=m;s.detail=0;
   if(m==='range'&&s.zoom>=2)s.zoom=1;
 }
 function press(s,slot,ctx){
   if(slot===35)return back(s);
   if(slot===26)return launch(ctx);
   if(slot===17)now(s);
   else if(slot===8)s.zoom=s.zoom>=2?1:2;
   else if(slot===0)s.detail=(s.detail+1)%4;
   else if(slot<=7)change(s,d.metrics[slot-1]);
   else d.jump(s,slot%9,slot>=27);
   request(s);
 }
 function turn(s,i,event,p){
   const push=event==='dialDown'||event==='touchTap';
   const n=event==='dialRotate'&&Number.isInteger(p?.ticks)?p.ticks:0;
   if(!n&&!push)return;
   if(i===0)change(s,push?s.original:d.metrics[wrap(d.metrics.indexOf(s.metric)+n,d.metrics.length)]);
   else if(i===1)s.zoom=push?defaultZoom(s.metric):d.clamp(s.zoom+n,0,3);
   else if(i===5){if(push)now(s);else d.move(s,n)}
   else s.detail=wrap(s.detail+(push?1:n),4);
   request(s);
 }
 function handle({device,event,context:ctx,payload:p,action}){
   const s=active.get(device);
   if(!s)return;
   if(event==='willAppear'){
     const c=p?.coordinates,dial=action?.endsWith('.scrub');
     const slot=dial?36:c?c.row*9+c.column:p?.settings?.slot;
     if(!Number.isInteger(slot)||slot<0||slot>(dial?36:35))return;
     const first=!s.keys.size;
     s.keys.set(ctx,{slot});
     if(first){
       clearTimeout(s.expire);
       s.poll=setInterval(()=>refresh(s),60000);
       refresh(s);
     }
     request(s,18);return;
   }
   const key=s.keys.get(ctx);
   if(!key)return;
   if(event==='willDisappear'){
     s.keys.delete(ctx);if(!s.keys.size)discard(s);return;
   }
   if(s.closing)return;
   if(key.slot===36)return turn(s,5,event,p);
   if(event==='keyDown')key.down=true;
   if(event==='keyUp'&&key.down){key.down=false;press(s,key.slot,ctx)}
 }
 function interact(device,id,event,p){
   const s=active.get(device),i=audio.indexOf(id);
   if(!s||i<0)return false;
   if(!s.closing&&s.keys.size)turn(s,i,event,p);
   return true;
 }
 function panel(device,id){return active.get(device)?.frame?.panels[audio.indexOf(id)]}
 function wake(){
   for(const s of active.values()){
     for(const k of s.keys.values())k.sent=undefined;
     refresh(s);request(s);
   }
 }
 function shutdown(){for(const s of active.values())discard(s)}
 return {open,handle,panel,interact,wake,shutdown,owns:device=>active.has(device)};
};
