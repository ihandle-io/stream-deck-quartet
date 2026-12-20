'use strict';
const fs=require('node:fs'),path=require('node:path');
const {Atlas}=require('./atlas.cjs');
const map=require('./map.cjs'),orbit=require('./orbit.cjs'),ui=require('./design.cjs');
const home=require('node:os').homedir();
const logdir=process.platform==='win32'?
 path.join(process.env.LOCALAPPDATA||path.join(home,'AppData','Local'),'AtlasDeck'):
 path.join(home,'Library/Logs/AtlasDeck');
function log(note){
 try{
   fs.mkdirSync(logdir,{recursive:true});
   const file=path.join(logdir,'status.log');
   if(fs.existsSync(file)&&fs.statSync(file).size>96000)fs.renameSync(file,file+'.old');
   fs.appendFileSync(file,new Date().toISOString()+' '+note+'\n');
 }catch{}
}
const arg=name=>process.argv[process.argv.indexOf('-'+name)+1];
const ws=new WebSocket('ws://127.0.0.1:'+arg('port'));
const devices=new Map();
const asSVG=svg=>'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
function send(event,context,payload){
 if(ws.readyState===1)ws.send(JSON.stringify({event,context,payload}));
}
class Deck {
 constructor(){
   this.state=new Atlas();
   this.keys=new Map();
   this.lastDraw=0;this.nextRefresh=0;
   this.clock=setInterval(()=>this.schedule(),1000);
 }
 refresh(){
   if(this.state.mode!=='iss'||Date.now()<this.nextRefresh||this.state.loading)return;
   this.nextRefresh=Date.now()+10*60000;
   this.state.loading=true;
   orbit.refresh().catch(()=>false).finally(()=>{
     this.state.loading=false;this.state.passCache=null;
     if(this.keys.size&&this.state.mode==='iss')this.schedule();
   });
 }
 schedule(){
   if(this.pending||!this.keys.size)return;
   const wait=Math.max(12,this.lastDraw+130-performance.now());
   this.pending=setTimeout(()=>{this.pending=null;this.draw()},wait);
 }
 draw(){
   try{
     if(!this.keys.size)return;
     if(ws.readyState!==1||ws.bufferedAmount>800000){this.schedule();return}
     this.refresh();
     const s=this.state.snapshot();
     const cacheKey=s.mode==='iss'&&!s.playing&&this.state.when===null?
      [s.mode,this.state.a,s.zoom,Math.floor(s.time/5000),s.pos?.epoch].join('|'):s.frameKey;
     if(this.mapKey!==cacheKey){
       this.tiles=map.atlas(s).map(b=>'data:image/png;base64,'+b);
       this.mapKey=cacheKey;
     }
     for(const [ctx,key] of this.keys){
       const dial=key.kind==='dial';
       const picture=key.kind==='map'?this.tiles[key.slot]:asSVG(dial?ui.dial(key.slot,s):ui.action(key.kind,s.mode));
       if(key.last===picture)continue;
       send(dial?'setFeedback':'setImage',ctx,dial?{panel:picture}:{image:picture,target:0});
       key.last=picture;
     }
     clearTimeout(this.anim);
     if(s.playing)this.anim=setTimeout(()=>{this.anim=null;this.schedule()},230);
   }catch(e){log('Frame error '+String(e.stack).slice(0,320))}
   finally{this.lastDraw=performance.now()}
 }
 handle({event,action,context,device,payload={}}){
   if(event==='willAppear'){
     const kind=action.split('.').at(-1);
     if(!['earth','route','map','iss','dial'].includes(kind))return;
     const {column,row}=payload.coordinates||{};
     if(kind==='map'&&(!Number.isInteger(column)||column<0||column>7||!Number.isInteger(row)||row<0||row>3))return;
     if(kind==='dial'&&(!Number.isInteger(column)||column<0||column>5))return;
     this.keys.set(context,{kind,slot:kind==='map'?row*8+column:column});
     this.schedule();
     clearTimeout(this.check);
     this.check=setTimeout(()=>log('Visible '+this.keys.size+' controls, '+[...this.keys.values()].filter(k=>k.kind==='dial').length+' dials, '+[...this.keys.values()].filter(k=>k.last).length+' images sent'),450);
     return;
   }
   const key=this.keys.get(context);
   if(!key)return;
   if(event==='willDisappear'){
     this.keys.delete(context);
     if(!this.keys.size){this.close();devices.delete(device)}
     return;
   }
   let url;
   if(event==='keyDown'||event==='dialDown'){
     if(key.since!=null)return;
     key.since=performance.now();key.turned=false;
     if(key.kind!=='dial'&&key.kind!=='map')this.state.press(key.kind,key.slot);
   }else if(event==='keyUp'||event==='dialUp'){
     if(key.since==null)return;
     const held=performance.now()-key.since>=650;
     key.since=null;
     if(key.kind==='map')this.state.press('map',key.slot,held);
     if(key.kind==='dial'&&!key.turned)url=this.state.knob(key.slot,0,held);
   }else if(event==='dialRotate'&&key.kind==='dial'&&Number.isInteger(payload.ticks)&&payload.ticks){
     key.turned=true;
     this.state.knob(key.slot,payload.ticks);
   }else if(event==='touchTap'&&key.kind==='dial'){
     url=this.state.knob(key.slot,0,!!payload.hold);
   }else return;
   if(url)send('openUrl',arg('pluginUUID'),{url});
   clearTimeout(this.anim);this.anim=null;
   this.schedule();
 }
 close(){
   clearInterval(this.clock);clearTimeout(this.anim);clearTimeout(this.pending);clearTimeout(this.check);
   this.keys.clear();this.tiles=null;
   log('Atlas detached');
 }
}
ws.onopen=()=>{
 ws.send(JSON.stringify({event:arg('registerEvent'),uuid:arg('pluginUUID')}));
 log('Atlas 1.0 registered');
};
ws.onmessage=({data})=>{
 try{
   const msg=JSON.parse(data);
   if(msg.event==='systemDidWakeUp'){
     for(const deck of devices.values()){
       deck.state.live(Date.now());deck.nextRefresh=0;
       for(const key of deck.keys.values()){key.last=null;key.since=null}
       deck.schedule();
     }
   }
   if(!msg.device)return;
   if(msg.event==='willAppear'&&!devices.has(msg.device))devices.set(msg.device,new Deck());
   devices.get(msg.device)?.handle(msg);
 }catch(e){log('Event error '+String(e.stack).slice(0,320))}
};
function shutdown(){for(const deck of devices.values())deck.close();process.exit(0)}
ws.onerror=shutdown;ws.onclose=shutdown;
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
