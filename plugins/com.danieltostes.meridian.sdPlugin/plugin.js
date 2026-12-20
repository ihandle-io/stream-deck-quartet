'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const readline=require('node:readline');
const windows=process.platform==='win32';
const desktop=require(windows?'./win-desktop.cjs':'./mac-desktop.cjs');
const {isForex,face,metrics,quotes,order,weather,cities,cap,audio}=require('./faces.cjs');
const {getMarkets,getWeather}=require('./feeds.cjs');
const opt=name=>process.argv[process.argv.indexOf('-'+name)+1];
const state={stats:{},history:{},markets:{},days:[],old:new Set(),tried:false,alt:new Set(),shift:0,base:1,forecast:0,mode:'timer',audio:{},awakeUntil:0,focusOn:null,focusBusy:false,focusError:false,minutes:25,remaining:0,until:0,finished:false};
const displayDevices=new Map(),visible=new Map(),workers=new Map(),pressed=new Map(),sent=new Map();
const logdir=desktop.logdir;
const debug=(message)=>{try{
 fs.mkdirSync(logdir,{recursive:true});
 const file=path.join(logdir,'status.log');
 if(fs.existsSync(file)&&fs.statSync(file).size>96000)fs.truncateSync(file);
 fs.appendFileSync(file,new Date().toISOString()+' '+message+'\n');
}catch{}};
const delay=(fn,ms)=>setTimeout(fn,ms);
let lastStats=0,lastFPS=0,frame=null,msQuote=0,msWeather=0,contextLimit=0,nextLog=0,showTimer,shutdownTimer,doneTimer;
const ws=new WebSocket('ws://127.0.0.1:'+opt('port'));
function send(event,context,payload){if(ws.readyState===1)ws.send(JSON.stringify({event,context,payload}))}
const common={send,debug,busy:()=>ws.bufferedAmount>1500000,stripChanged:()=>render(audioKeys),switchProfile(device,payload){
 if(ws.readyState===1)ws.send(JSON.stringify({event:'switchToProfile',context:opt('pluginUUID'),device,payload}));
}};
const charts=require('./chart-mode.cjs')({...common,openSettings:ctx=>openApp('settings',ctx)});
const clocks=require('./clock-mode.cjs')(common);
let weatherView;
function expandWeather(device,id){
  weatherView??=require('./wx-mode.cjs')({...common,launch:ctx=>openApp('weather',ctx)});
  reset();weatherView.open(device,id,state.forecast);
}
const calendar=require('./calendar.cjs')({...common,launch:openApp});
ws.onopen=()=>{ws.send(JSON.stringify({event:opt('registerEvent'),uuid:opt('pluginUUID')}));debug('Registered v2.1.0 '+process.platform+', Node '+process.version)};
function shutdown(){weatherView?.shutdown();calendar.shutdown();clocks.shutdown?.();core.stop();wave.stop();if(awake)awake.kill();for(const w of workers.values())w.kill();process.exit(0)}
ws.onclose=shutdown;ws.onerror=()=>{debug('Stream Deck connection closed');shutdown()};
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
const all=new Set(windows?[...order,'gpt','desk','chat','dictate','stop']:order),statKeys=new Set(Object.keys(metrics)),marketKeys=new Set(Object.keys(quotes)),sky=new Set(weather);
const controls=new Set(['focus','dial','date',...cities,...marketKeys]);
const tickKeys=new Set(['focus','date','dial','awake',...cities]),audioKeys=new Set(audio);
const assistant=require('./assistant.cjs')({state,render,debug});
function sound(id,reading){
 const prev=state.audio[id];
 state.audio[id]=reading;
 if(prev?.available!==reading.available)debug('Audio '+id+' '+(reading.available?'ready':'unavailable'));
 render(new Set([id]));
}
const [core,wave]=desktop.audio(sound,debug);
const source=id=>id==='mic'||id==='output'?core:wave;
let audioTimer;
function retireAudio(){
 clearTimeout(audioTimer);
 audioTimer=delay(()=>{
  const ids=[...visible.values()];
  if(!ids.some(id=>audioKeys.has(id))){core.stop();wave.stop();state.audio={}}
 },3000);
}
let awake,focusLast=0,focusNotice;
function openApp(key,ctx){
 const failed=()=>{debug('Launch failed '+key);send('showAlert',ctx,{})};
 return desktop.launch(key,send,ctx).then(ok=>{if(!ok)failed()},failed);
}
function keepAwake(ctx){
 if(awake){awake.kill();awake=null;state.awakeUntil=0;return}
 // End after one hour, when the plugin exits, or on a second tap.
 const child=desktop.awake();
 state.awakeUntil=Date.now()+3600000;
 awake=child;
 const clear=()=>{if(child===awake){awake=null;state.awakeUntil=0;render(tickKeys)}};
 child.on('error',()=>{clear();send('showAlert',ctx,{})});
 child.on('close',code=>{clear();if(code)send('showAlert',ctx,{})});
}
function focusState(){
 focusLast=Date.now();
 try{if(desktop.focusState)state.focusOn=desktop.focusState()}catch{state.focusOn=null}
}
function toggleFocus(ctx){
 if(state.focusBusy)return;
 clearTimeout(focusNotice);
 state.focusBusy=true;state.focusError=false;
 let done=false;
 function result(ok,value){
  if(done)return;done=true;
  state.focusBusy=false;state.focusError=!ok;
  if(windows){
   state.focusOn=value==='on'?true:value==='off'?false:null;
   state.focusSettings=value==='settings';
   clearTimeout(state.focusReset);
   state.focusReset=delay(()=>{state.focusOn=null;state.focusSettings=false;render(tickKeys)},5500);
  }
  focusState();
  if(!ok){debug('Meridian Focus failed');send('showAlert',ctx,{});
   focusNotice=delay(()=>{state.focusError=false;render(tickKeys)},4000);
  }else if(state.focusOn===null)send('showOk',ctx,{});
  render(tickKeys);
  delay(()=>{focusState();render(tickKeys)},600);
 }
 desktop.focus(result);
}
function render(which=all){
 const now=Date.now();
 for(const [ctx,id] of visible)if(which.has(id)){
  const device=displayDevices.get(ctx);
  const strip=audioKeys.has(id)?(weatherView?.panel(device,id)??clocks.panel(device,id)??calendar.panel(device,id)??charts.panel(device,id)):undefined;
  const content=strip??face(id,state,now);if(sent.get(ctx)===content)continue;
  if(ws.bufferedAmount>2000000)continue;
  const image='data:image/svg+xml;base64,'+Buffer.from(content).toString('base64');
  if(id==='dial'||audioKeys.has(id))send('setFeedback',ctx,{panel:image});
  else send('setImage',ctx,{image,target:0});
  sent.set(ctx,content);
 }
}
function sample(name,data){
 if(name==='fps'){lastFPS=Date.now();frame=data.fps;return}
 const first=!lastStats;lastStats=Date.now();
 state.stats={...data,fps:Date.now()-lastFPS<3300?frame:null};
 for(const [k,n] of Object.entries(state.stats))if(Number.isFinite(n)){
  const a=state.history[k]??=[];a.push(n);if(a.length>60)a.shift();
 }
 charts.sample(lastStats,state.stats);
 if(first)debug('Metrics ready: '+Object.keys(state.stats).filter(k=>Number.isFinite(state.stats[k])).join(','));
 render(statKeys);
}
const retryAt={};
function worker(name){
 if(workers.has(name)||retryAt[name]>Date.now())return;
 const w=desktop.worker(name);if(!w){retryAt[name]=Date.now()+60000;return}
 workers.set(name,w);
 readline.createInterface({input:w.stdout}).on('line',line=>{try{sample(name,JSON.parse(line))}catch(e){debug(name+' sample '+e.message)}});
 w.stderr.on('data',d=>debug(name+' '+String(d).slice(-180)));
 w.on('error',e=>debug(name+' failed '+e.code));
 w.on('close',code=>{if(workers.get(name)===w){workers.delete(name);retryAt[name]=Date.now()+15000;debug(name+' exit '+code)}});
}
function stopWorker(k){const w=workers.get(k);workers.delete(k);if(w)w.kill()}
async function refreshMarkets(){
 msQuote=Date.now()+120000;
 try{const updates=await getMarkets();
 for(const k of marketKeys)if(updates[k]){state.markets[k]=updates[k];state.old.delete(k)}else state.old.add(k);
 state.tried=true;debug('Markets '+Object.keys(updates).length+'/'+marketKeys.size);render(marketKeys)}catch(e){debug('Market refresh '+e.message)}
}
async function refreshWeather(){
 msWeather=Date.now()+900000;
 try{const days=await getWeather();if(days.length===2)state.days=days;else msWeather=Date.now()+120000;
 state.weatherOld=!days.length&&!!state.days.length;debug('Forecast '+days.length+' days, AQI '+Number.isFinite(days[0]?.aqi));render(sky)}catch(e){debug('Weather refresh '+e.message)}
}
function reset(){state.mode='timer';state.shift=0;state.base=1;state.showTime=null;contextLimit=0}
function select(mode){
 if(state.mode!==mode){reset();state.mode=mode}
 contextLimit=Date.now()+90000;
}
function finish(){
 reset();
 state.until=0;state.remaining=0;state.finished=true;
 desktop.chime();
 clearTimeout(doneTimer);doneTimer=delay(()=>{state.finished=false;render(tickKeys)},10000);
}
function tick(){
 const now=Date.now();
 if(state.until&&state.until<=now)finish();
 const ids=[...visible.values()];
 const showing=charts.showing();
 // Continue the same samplers through both chart types. Give profile transitions
 // time to settle, then suspend collection when Meridian is no longer visible.
 const needed=()=>charts.showing()||[...visible.values()].some(id=>statKeys.has(id));
 if(showing||ids.some(id=>statKeys.has(id))){
  clearTimeout(shutdownTimer);shutdownTimer=null;
  worker('metrics');
  if(showing||ids.includes('fps'))worker('fps');
 }else if(!shutdownTimer&&(workers.has('metrics')||workers.has('fps')||lastStats)){
  shutdownTimer=delay(()=>{
   shutdownTimer=null;if(needed())return;
   stopWorker('metrics');stopWorker('fps');state.history={};state.stats={};lastStats=lastFPS=0;frame=null;
  },3500);
 }
 charts.tick(now);
 if(!visible.size)return;
 assistant.tick(ids);
 if(ids.includes('focus')&&now-focusLast>=1800&&!state.focusBusy)focusState();
 if(now-lastStats>4500&&lastStats){lastStats=0;state.stats={};state.history={};render(statKeys)}
 if(now>=msQuote&&ids.some(id=>marketKeys.has(id)))refreshMarkets();
 if(now>=msWeather&&ids.some(id=>sky.has(id)))refreshWeather();
 if(contextLimit&&now>contextLimit){reset();render(controls)}
 render(tickKeys);
 if(now>=nextLog){debug('Visible '+ids.length+' rendered '+sent.size+' keys '+ids.join(','));nextLog=now+300000}
}
function toggle(k){if(state.alt.has(k))state.alt.delete(k);else state.alt.add(k)}
function duration(ticks){
 if(state.until||state.remaining){
  const now=Date.now();
  const before=state.until?Math.max(0,state.until-now):state.remaining*1000;
  const after=cap(before+ticks*60000,1000,120*60000);
  // Keep the elapsed portion intact if the user adds or removes minutes.
  state.timerTotal+=Math.ceil(after/1000)-Math.ceil(before/1000);
  if(state.until)state.until=now+after;
  else state.remaining=after/1000;
 }else state.minutes=cap(state.minutes+ticks,1,120);
 state.finished=false;
}
function timerPress(resetTimer){
 if(state.mode!=='timer'){reset();render(controls);return}
 clearTimeout(doneTimer);
 if(resetTimer){state.until=state.remaining=0;state.finished=false}
 else if(state.until){state.remaining=Math.max(1,Math.ceil((state.until-Date.now())/1000));state.until=0}
 else {
  if(!state.remaining)state.timerTotal=state.minutes*60;
  state.finished=false;state.until=Date.now()+(state.remaining||state.timerTotal)*1000;state.remaining=0;
 }
 render(controls)
}
function key(id,hold,ctx){
 if(assistant.ids.has(id)){assistant.press(id,hold);return}
 if(['code','call','notes','gpt','desk','chat','dictate','stop'].includes(id))openApp(id,ctx);
 else if(id==='awake')keepAwake(ctx);
 else if(id==='focus')toggleFocus(ctx);
 else if(id==='date'||cities.includes(id)){
  const device=displayDevices.get(ctx);
  reset();
  if(id==='date')state.forecast=0;
  if(id==='date'&&hold)openApp('app',ctx);
  else if(id==='date'||hold)calendar.open(device,id);
  else clocks.open(device,id);
 }
 else if(sky.has(id)){if(hold)state.forecast=1-state.forecast;else expandWeather(displayDevices.get(ctx),id)}
 else if(marketKeys.has(id)&&hold){
  state.showTime=id;clearTimeout(showTimer);showTimer=delay(()=>{state.showTime=null;render(marketKeys)},5000);
 }else if(isForex(id)||id==='btc'){select('fx');state.base=state.base===1?100:state.base===100?1000:1}
 else if(statKeys.has(id)&&hold)openApp('monitor',ctx);
 else toggle(id);
 render();
}
function dial(n){
 if(state.mode!=='timer')select(state.mode);
 if(state.mode==='fx')state.base=cap((state.base===1&&n>0?0:state.base)+n*10,1,10000);
 else if(state.mode==='timer')duration(n);
 else state.shift=cap(state.shift+15*n,-720,720);
 render(controls)
}
let settle;
ws.onmessage=ev=>{
 try{
  const message=JSON.parse(ev.data);
  const {event,action,device,context:ctx,payload:p}=message;
  const id=action?.split('.').pop()||visible.get(ctx);
  if(id==='chart'||id==='scrub'){(weatherView?.owns(device)?weatherView:clocks.owns(device)?clocks:calendar.owns(device)?calendar:charts).handle(message);return}
  if(event==='systemDidWakeUp'){weatherView?.wake();calendar.wake();clocks.wake?.();msQuote=msWeather=0;sent.clear();reset();tick();render();return}
  if(!all.has(id))return;
  if(event==='willAppear'){
   if(id==='focus')focusState();
   if(audioKeys.has(id)){clearTimeout(audioTimer);source(id).start()}
   if(statKeys.has(id)){clearTimeout(shutdownTimer);shutdownTimer=null}visible.set(ctx,id);displayDevices.set(ctx,device);sent.delete(ctx);render(new Set([id]));
   clearTimeout(settle);settle=delay(()=>{nextLog=0;tick()},180)
  }else if(event==='willDisappear'){
   visible.delete(ctx);displayDevices.delete(ctx);sent.delete(ctx);pressed.delete(ctx);if(audioKeys.has(id))retireAudio();
  }else if(event==='keyDown')pressed.set(ctx,Date.now());
  else if(event==='keyUp'){
   if(!pressed.has(ctx))return;
   const d=Date.now()-pressed.get(ctx);pressed.delete(ctx);
   if(statKeys.has(id)&&d<650)charts.open(device,id);
   else if(marketKeys.has(id)&&d<650){reset();render(controls);charts.open(device,id)}
   else key(id,d>=(marketKeys.has(id)?1600:650),ctx);
  }
  else if(audioKeys.has(id)){
   if(weatherView?.interact(device,id,event,p)||clocks.interact(device,id,event,p)||calendar.interact(device,id,event,p,ctx)||charts.interact(device,id,event,p,ctx))return;
   if(event==='dialRotate'&&Number.isInteger(p?.ticks))source(id).rotate(id,p.ticks);
   else if(event==='dialDown'||event==='touchTap')source(id).toggle(id);
  }else if(id==='dial'){
   if(event==='dialRotate'&&Number.isInteger(p?.ticks))dial(p.ticks);
   else if(event==='dialDown')pressed.set(ctx,Date.now());
   else if(event==='dialUp'&&pressed.has(ctx)){timerPress(Date.now()-pressed.get(ctx)>=650);pressed.delete(ctx)}
   else if(event==='touchTap')timerPress(true);
  }
 }catch(e){debug('Event error '+String(e.stack).slice(0,320))}
};
setInterval(tick,1000);
