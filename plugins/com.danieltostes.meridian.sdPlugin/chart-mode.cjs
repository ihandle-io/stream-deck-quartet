'use strict';
const {getSeries}=require('./intraday.cjs');
const {step,span}=require('./ranges.cjs');
const {idle,tiles}=require('./chart.cjs');
const {cap,audio}=require('./faces.cjs');
const {marketStrip}=require('./market-strip.cjs');
const {getNews}=require('./news.cjs');
const {Timeline,signals,windows}=require('./system-history.cjs');
const {build:systemScreen}=require('./system-chart.cjs');
const chartProfile='profiles/meridian-day';
module.exports=({send,debug,switchProfile,openSettings,stripChanged=()=>{}})=>{
 const timeline=new Timeline();
 function sample(now,stats){
  timeline.append(now,stats);
  for(const s of active.values())if(s.system&&!s.closing&&s.cursor<0&&s.keys.size)updateSystem(s);
 }
 function tick(now){
  timeline.prune(now);
  for(const s of active.values()){
   if(!s.system||s.closing||!s.keys.size)continue;
   if(s.cursor>=0){
    // Expire an unattended frozen view too, even if the Mac went to sleep.
    if(now-s.frozenAt>=21600000)updateSystem(s);
   }else if(!timeline.latest||now-timeline.latest.t>3500)updateSystem(s);
  }
 }
 function updateSystem(s,index=s.view?.index??1){
  clearTimeout(s.turn);s.turn=null;
  s.cursor=-1;s.run=0;s.dir=0;s.view=timeline.view(index);
  redraw(s);
 }
 function systemTouch(s,col,ctx){
  if(col===0&&s.id==='mac'){openSettings(ctx);return}
  if(col===1){
   if(['%','°'].includes(signals[s.id][2])&&s.id!=='mac')s.full=!s.full;
  }else{
   const next=col===0?'mac':signals[s.id][col+2];
   if(!next)return;
   s.id=next;s.full=next==='mac';
   lastSelection.set(s.device,next);
  }
  redraw(s);
 }
 const bulletins=new Map();
 function refreshPanels(s){
  if(active.get(s.device)!==s||s.closing||!s.keys.size)return;
  if(!s.system)s.panels=marketStrip(s);
  stripChanged();
 }
 function panel(device,id){
  const s=active.get(device);
  if(!s?.keys.size)return;
  // Dial two is a range selector until its own strip is held for audio.
  if(id==='output')return s.outputMode?undefined:s.panels?.[1];
  if(!s.audioReset)return s.panels?.[audio.indexOf(id)];
 }
 function interact(device,id,event,p,ctx){
  const s=active.get(device);
  if(!s?.keys.size)return false;
  if(s.closing)return id==='output';
  const col=audio.indexOf(id);
  if(col<0)return false;
  if(col===1){
   if(event==='touchTap'){
    clearTimeout(s.audioReset);s.audioReset=null;
    if(s.outputMode||p?.hold)s.outputMode=!s.outputMode;
    else if(s.system){systemTouch(s,col,ctx);return true}
    else if(s.data?.yearHigh>s.data?.yearLow)s.annual=!s.annual;
    refreshPanels(s);return true;
   }
   if(s.outputMode)return false;
   if(event==='dialRotate'||event==='dialDown'){
    const ticks=Number.isInteger(p?.ticks)?p.ticks:0;
    if(s.system){
     const idx=event==='dialDown'?1:cap(s.view.index+ticks,0,windows.length-1);
     if(idx!==s.view.index||event==='dialDown')updateSystem(s,idx);
     return true;
    }
    const target=event==='dialDown'?'1d':step(s.rangeId,ticks);
    if(target!==s.rangeId||s.failed||s.annual||event==='dialDown'){
     selectRange(s,target);
    }
   }
   return true;
  }
  if(event==='touchTap'){
   // Chart touches never change a volume or microphone state.
   if(s.audioReset){clearTimeout(s.audioReset);s.audioReset=null}
   else if(s.system){systemTouch(s,col,ctx);return true}
   else if(col===0)s.metric=(s.metric||0)+1;
   else if(s.headlines?.length){
    const stories=s.headlines;
    if(p?.hold){
     const url=stories[s.story||0]?.url;
     if(typeof url==='string'&&/^https:\/\/news\.google\.com\/rss\/articles\/[A-Za-z0-9_-]{20,3000}(?:\?oc=5)?$/.test(url))send('openUrl',undefined,{url});
    }else s.story=((s.story||0)+1)%stories.length;
   }
   refreshPanels(s);
   return true;
  }
  if(event==='dialRotate'||event==='dialDown'){
   clearTimeout(s.audioReset);
   s.audioReset=setTimeout(()=>{s.audioReset=null;refreshPanels(s)},2400);
   stripChanged();
  }
  return false;
 }
 async function refreshNews(s){
  if(active.get(s.device)!==s||s.closing||!s.keys.size)return;
  const id=s.id;
  if(!bulletins.has(id))bulletins.set(id,{next:0,items:[]});
  const h=bulletins.get(id);
  if(!h.pending&&Date.now()>=h.next){
   h.pending=getNews(id).then(items=>{h.items=items;h.saved=false})
    .catch(()=>{h.saved=true;h.items=h.items.filter(a=>a.time>Date.now()-5*86400000)})
    .finally(()=>{h.next=Date.now()+900000;h.pending=null});
  }
  if(h.pending)await h.pending;
  if(active.get(s.device)!==s||s.closing||!s.keys.size)return;
  const prev=s.headlines?.[s.story||0]?.url;
  s.headlines=h.items;s.newsSaved=h.saved;
  s.story=Math.max(0,h.items.findIndex(x=>x.url===prev));
  refreshPanels(s);
  debug('Market strip '+id+' · '+s.headlines.length+' headlines'+(s.newsSaved?' cached':''));
  s.newsTimer=setTimeout(()=>refreshNews(s),Math.max(1000,h.next-Date.now()+30));
 }
 const active=new Map(),history=new Map(),lastSelection=new Map();
 function discard(s){
  if(active.get(s.device)!==s)return;
  clearTimeout(s.retry);clearTimeout(s.expire);clearTimeout(s.turn);clearTimeout(s.zoomTimer);
  clearTimeout(s.newsTimer);clearTimeout(s.audioReset);
  active.delete(s.device);stripChanged();
 }
 function show(s,ctx,key){
  const content=s.frames[key.slot];
  if(!content||content===key.last)return;
  const image='data:image/svg+xml;base64,'+Buffer.from(content).toString('base64');
  if(key.slot===36)send('setFeedback',ctx,{panel:image});
  else send('setImage',ctx,{image,target:0});
  key.last=content;
 }
 function redraw(s){
  if(active.get(s.device)!==s||s.closing)return;
  if(s.system){
   const screen=systemScreen(s);s.frames=screen.frames;s.panels=screen.panels;
  }else s.frames=s.data?tiles(s.data,s.cursor,s.failed):idle(s.id,s.failed,s.rangeId);
  for(const [ctx,key] of s.keys)show(s,ctx,key);
  refreshPanels(s);
  if(s.system&&s.keys.size>=36&&!s.reported){
   s.reported=true;debug('System chart '+s.id+' rendered 36 tiles');
  }else if(s.data&&s.keys.size>=36&&!s.reported){
   s.reported=true;
   debug('Chart '+s.id+' '+s.rangeId+' rendered '+new Set([...s.keys.values()].map(k=>k.slot).filter(n=>n<36)).size+' tiles, '+s.data.points.length+' prices, '+s.data.source);
  }
 }
 function selectRange(s,rangeId,first=false){
  clearTimeout(s.retry);clearTimeout(s.zoomTimer);clearTimeout(s.turn);s.turn=null;
  clearTimeout(s.audioReset);s.audioReset=null;
  s.generation++;s.rangeId=rangeId;s.annual=false;
  s.cursor=-1;s.run=0;s.dir=0;s.reported=false;
  const h=history.get(s.id+':'+rangeId);
  s.data=h?.data;s.failed=!!h?.failed&&h.next>Date.now();
  redraw(s);
  // Paint the chosen duration immediately, request only where the knob settles.
  if(first||h?.data)refresh(s);
  else s.zoomTimer=setTimeout(()=>{s.zoomTimer=null;refresh(s)},175);
 }
 async function refresh(s){
  if(active.get(s.device)!==s||s.closing)return;
  clearTimeout(s.retry);
  const {id,rangeId,generation}=s;
  const key=id+':'+rangeId,ttl=id==='gold'||span(rangeId).step==='1wk'?300000:90000;
  if(!history.has(key))history.set(key,{next:0,failed:false});
  const h=history.get(key);
  if(!h.pending&&Date.now()>=h.next){
   h.pending=getSeries(id,rangeId).then(series=>{h.data=series;h.failed=false}).catch(e=>{
    h.failed=true;debug('Chart '+key+' unavailable '+e.message);
   }).finally(()=>{h.next=Date.now()+(h.failed?30000:ttl);h.pending=null});
  }
  if(h.pending)await h.pending;
  // A slow response can fill its own cache, never a newer view.
  if(active.get(s.device)!==s||s.closing||generation!==s.generation)return;
  if(s.data&&h.data&&s.cursor>=0&&s.data!==h.data){
   const t=s.data.points[s.cursor][0];
   const p=h.data.points;
   s.cursor=t<p[0][0]?-1:p.findLastIndex(([stamp])=>stamp<=t);
  }
  s.data=h.data;s.failed=h.failed;
  redraw(s);
  s.retry=setTimeout(()=>refresh(s),Math.max(1000,h.next-Date.now()+30));
 }
 function start(device,id){
  lastSelection.set(device,id);
  const s={device,id,keys:new Map(),cursor:-1,generation:0,system:Object.hasOwn(signals,id),full:id==='mac'};
  active.set(device,s);
  if(s.system)updateSystem(s);
  else selectRange(s,'1d',true);
  s.expire=setTimeout(()=>{if(!s.keys.size){debug('Chart profile did not appear');discard(s)}},30000);
  return s;
 }
 function open(device,id){
  if(!device)return;
  const prev=active.get(device);
  if(prev)discard(prev);
  // Match the dashboard's sixth key at the instant it is pressed.
  if(id==='fps'&&(!Number.isFinite(timeline.latest?.stats.fps)||Date.now()-timeline.latest.t>3500))id='battery';
  start(device,id);
  debug('Opening chart '+id);
  switchProfile(device,{profile:chartProfile,page:0});
 }
 function handle({device,event,context:ctx,payload:p,action}){
  let s=active.get(device);
  const dial=action.endsWith('.scrub');
  if(event==='willAppear'){
   if(!s)s=start(device,lastSelection.get(device)||'eur');
   clearTimeout(s.expire);
   const coords=p?.coordinates;
   const slot=dial?36:coords?9*coords.row+coords.column:p?.settings?.slot;
   if(!Number.isInteger(slot)||slot<0||slot>(dial?36:35))return;
   const key={slot};s.keys.set(ctx,key);
   if(s.keys.size===1){refreshPanels(s);if(!s.system)s.newsTimer=setTimeout(()=>refreshNews(s),85)}
   show(s,ctx,key);
   if(s.keys.size===37){debug('Chart connected 36 keys + cursor');redraw(s)}
   return;
  }
  if(!s||!s.keys.has(ctx))return;
  if(event==='willDisappear'){
   s.keys.delete(ctx);
   if(!s.keys.size){debug('Chart dismissed');discard(s)}
   return;
  }
  if(s.closing)return;
  if(!dial){
   const key=s.keys.get(ctx);
   if(event==='keyDown')key.down=true;
   if(event==='keyUp'&&key.down){
    key.down=false;s.closing=true;switchProfile(device,{});
    s.expire=setTimeout(()=>{if(s.keys.size){s.closing=false;debug('Chart return delayed');if(s.system)updateSystem(s);else refresh(s)}},2500);
   }
   return;
  }
  if(s.system){
   if(event==='dialDown'||event==='touchTap'){updateSystem(s);return}
   if(event!=='dialRotate'||!Number.isInteger(p?.ticks)||!p.ticks||s.view.items.length<2)return;
   const end=s.view.items.length-1,now=Date.now(),dir=Math.sign(p.ticks);
   if(s.cursor<0&&dir>0)return;
   s.run=s.dir===dir&&now-s.at<150?s.run+Math.abs(p.ticks):Math.abs(p.ticks);
   s.dir=dir;s.at=now;
   const stride=s.run>4?Math.max(1,Math.round(end/100)):1;
   if(s.cursor<0)s.frozenAt=now;
   s.cursor=cap((s.cursor<0?end:s.cursor)+p.ticks*stride,0,end);
   if(s.cursor===end){updateSystem(s);return}
   if(!s.turn)s.turn=setTimeout(()=>{s.turn=null;redraw(s)},40);
   return;
  }
  if(!s.data)return;
  if(event==='dialRotate'&&Number.isInteger(p?.ticks)&&p.ticks){
   const end=s.data.points.length-1;
   const now=Date.now(),dir=Math.sign(p.ticks);
   s.run=s.dir===dir&&now-s.at<115?s.run+Math.abs(p.ticks):Math.abs(p.ticks);
   s.dir=dir;s.at=now;
   const stride=s.run>4?Math.max(1,Math.round(end/85)):1;
   s.cursor=cap((s.cursor<0?end:s.cursor)+p.ticks*stride,0,end);
   if(s.cursor===end)s.cursor=-1;
   if(!s.turn)s.turn=setTimeout(()=>{s.turn=null;redraw(s)},40);
  }else if(event==='dialDown'||event==='touchTap'){s.cursor=-1;s.run=0;redraw(s)}
 }
 return {open,handle,panel,interact,sample,tick,showing:()=>[...active.values()].some(s=>s.keys.size>0)};
};
