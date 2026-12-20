'use strict';
const mac=require('./mac.cjs'),render=require('./render.cjs'),ui=require('./design.cjs');
const {Studio}=require('./art.cjs'),printer=require('./export.cjs');
const arg=name=>process.argv[process.argv.indexOf('-'+name)+1];
const ws=new WebSocket('ws://127.0.0.1:'+arg('port'));
const devices=new Map();
const svg=body=>'data:image/svg+xml;base64,'+Buffer.from(body).toString('base64');
function send(event,context,payload){
 if(ws.readyState===1)ws.send(JSON.stringify({event,context,payload}));
}
class Deck {
 constructor(){
   this.state=new Studio(mac.load());this.images=new render.Frames();
   this.keys=new Map();this.last=0;this.closed=false;
   this.proof=new mac.Proof(error=>{
     this.state.proof=false;this.images.proofKey='';
     if(error)this.notify('View error','Try again');else this.schedule();
   });
   render.init().then(()=>{this.ready=true;this.schedule()}).catch(e=>mac.log('Renderer failed '+e.message));
 }
 later(name,ms,callback){
   clearTimeout(this[name]);this[name]=setTimeout(()=>{
     this[name]=null;if(!this.closed)callback();
   },ms);
 }
 notify(message,foot='',time=1500){
   if(this.closed)return;
   this.state.flash=message;this.state.flashSub=foot;
   this.later('notice',time,()=>{this.state.flash=null;this.schedule()});
   this.schedule();
 }
 schedule(){
   if(!this.ready||this.wait||this.closed||!this.keys.size)return;
   this.later('wait',Math.max(14,this.last+88-performance.now()),()=>this.draw());
 }
 draw(){
   if(ws.readyState!==1||this.closed||!this.keys.size)return;
   if(ws.bufferedAmount>950000){this.schedule();return}
   const s=this.state;this.last=performance.now();
   clearTimeout(this.tick);
   try{
     if(!s.proof)this.proof.close();
     const {images,preview}=this.images.draw(s);
     if(preview){this.proof.open();this.proof.frame(preview)}
     for(const [ctx,key] of this.keys){
       const dial=key.kind==='dial';
       const picture=key.kind==='tile'?'data:image/png;base64,'+images[key.slot]:svg(dial?ui.dial(key.slot,s):ui.action(key.kind,s));
       if(key.last===picture)continue;
       send(dial?'setFeedback':'setImage',ctx,dial?{panel:picture}:{image:picture,target:0});
       key.last=picture;
     }
     if(s.playing)this.later('tick',Math.max(45,235+this.last-performance.now()),()=>{
       s.advance();this.dirty=true;this.schedule();
     });
   }catch(e){mac.log('Frame error '+String(e.stack).slice(0,320));s.playing=false}
 }
 print(gif){
   const s=this.state;
   if(s.saving==='busy')return;
   clearTimeout(this.result);
   s.playing=false;s.saving='busy';
   this.notify(gif?'GIF':'PNG + SVG','Rendering',30000);
   printer.run(s.item,s.format,gif).then(({image})=>{
     if(this.closed)return;
     s.saving='done';this.notify('Saved',gif?'GIF':'PNG + SVG',2100);
     mac.reveal(image);
   }).catch(e=>{
     mac.log('Print failed '+e.message);
     if(this.closed)return;
     s.saving='error';this.notify('Save error','Check Pictures',3400);
   }).finally(()=>{
     if(!this.closed)this.later('result',2300,()=>{s.saving=null;this.schedule()});
   });
 }
 flush(){
   if(this.dirty){
     this.dirty=!mac.save(this.state.data());
     if(this.dirty&&!this.closed)this.notify('Disk error','Draft unsaved');
   }
 }
 handle({event,action,context,device,payload={}}){
   if(event==='willAppear'){
     const kind=action.split('.').at(-1);
     if(!['sheet','mix','tile','save','dial'].includes(kind))return;
     const {column,row}=payload.coordinates||{};
     if(kind==='tile'&&(!Number.isInteger(column)||column<0||column>7||!Number.isInteger(row)||row<0||row>3))return;
     if(kind==='dial'&&(!Number.isInteger(column)||column<0||column>5))return;
     this.keys.set(context,{kind,slot:kind==='tile'?row*8+column:column});
     this.schedule();
     this.later('check',800,()=>mac.log('Visible '+this.keys.size+' controls, '+[...this.keys.values()].filter(k=>k.kind==='dial').length+' dials, '+[...this.keys.values()].filter(k=>k.last).length+' images sent'));
     return;
   }
   const key=this.keys.get(context);
   if(!key)return;
   if(event==='willDisappear'){
     this.keys.delete(context);
     if(!this.keys.size){this.close();devices.delete(device)}
     return;
   }
   const s=this.state;
   let message;
   if(event==='keyDown'||event==='dialDown'){
     if(key.since==null){key.since=performance.now();key.turned=false}
     return;
   }else if(event==='keyUp'||event==='dialUp'){
     if(key.since==null)return;
     const held=performance.now()-key.since>=650;
     key.since=null;
     if(key.turned)return;
     if(key.kind==='dial')message=s.knob(key.slot,0,held);
     else if(key.kind==='save'){this.print(held);return}
     else message=s.key(key.kind,key.slot,held);
   }else if(event==='dialRotate'&&key.kind==='dial'&&Number.isInteger(payload.ticks)&&payload.ticks){
     key.turned=true;message=s.knob(key.slot,payload.ticks);
   }else if(event==='touchTap'&&key.kind==='dial'){
     message=s.knob(key.slot,0,!!payload.hold);
   }else return;
   if(!s.playing)clearTimeout(this.tick);
   if(message)this.notify(message);
   else if(s.saving!=='busy'){s.flash=null;clearTimeout(this.notice)}
   this.dirty=true;this.later('writeTimer',600,()=>this.flush());
   this.schedule();
 }
 close(){
   this.closed=true;
   for(const name of ['check','wait','tick','result','writeTimer','notice'])clearTimeout(this[name]);
   this.proof.close();this.flush();
   this.keys.clear();this.images=null;
   mac.log('Prism detached');
 }
}
ws.onopen=()=>{
 ws.send(JSON.stringify({event:arg('registerEvent'),uuid:arg('pluginUUID')}));
 mac.log('Prism 1.0 registered');
};
ws.onmessage=({data})=>{
 try{
   const msg=JSON.parse(data);
   if(msg.event==='systemDidWakeUp'){
     for(const deck of devices.values()){
       deck.state.playing=false;clearTimeout(deck.tick);
       for(const key of deck.keys.values()){key.last=null;key.since=null}
       deck.schedule();
     }
   }
   if(!msg.device)return;
   if(msg.event==='willAppear'&&!devices.has(msg.device))devices.set(msg.device,new Deck());
   devices.get(msg.device)?.handle(msg);
 }catch(e){mac.log('Event error '+String(e.stack).slice(0,320))}
};
function shutdown(){for(const deck of devices.values())deck.close();process.exit(0)}
ws.onerror=shutdown;ws.onclose=shutdown;
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
