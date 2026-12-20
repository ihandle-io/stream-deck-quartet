'use strict';
const mac=require('./mac.cjs');
const design=require('./design.cjs');
const music=require('./music.cjs');
const panorama=require('./panorama.json');
const {pink,teal,cream,violet,blue}=design;
const {cities,clamp,wrap,random}=music;
const arg=name=>process.argv[process.argv.indexOf('-'+name)+1];
const ws=new WebSocket('ws://127.0.0.1:'+arg('port'));
const devices=new Map();
const svgCache=new Map();
function svgImage(name,make) {
  if(!svgCache.has(name)) svgCache.set(name,'data:image/svg+xml;base64,'+Buffer.from(make()).toString('base64'));
  return svgCache.get(name);
}
function send(event,context,payload) {
  if(ws.readyState===1)ws.send(JSON.stringify({event,context,payload}));
}
function output(ctx,dial,image) {
  if(dial) send('setFeedback',ctx,{panel:image});
  else send('setImage',ctx,{image,target:0});
}
const prefs=mac.load();
let needsSave;
function saveSoon() {
  clearTimeout(needsSave);
  needsSave=setTimeout(flush,450);
}
function flush() {
  if(needsSave){
    clearTimeout(needsSave);needsSave=null;
    if(!mac.save(prefs)) for(const deck of devices.values())deck.flash(2,'Disk error','Save failed','mix',pink);
  }
}
class Afterglow {
  constructor() {
    this.prefs=prefs;
    this.mode='sky';
    this.keys=new Map();
    this.pressed=new Map();
    this.notice={};
    this.timers={};
    this.lights=new Map();
    this.playing=false;
    this.step=-1;
    this.stage=false;
    this.recordedSeconds=null;
    this.hardware=mac.createDevices((name,failed)=>{
      if(name==='Stage')this.stage=false;
      if(failed)this.flash(name==='Stage'?4:5,name,'Unavailable',name==='Stage'?'stage':'mute',pink);
      this.paint();
    });
    this.clock=setInterval(()=>this.paint(),1000);
  }
  get city(){return prefs.cities[prefs.scene]}
  get bank(){return this.city.banks[this.city.bank]}
  get level(){return prefs.muted?0:prefs.level}
  get space(){return prefs.dry?0:prefs.space}
  later(name,fn,ms) {
    clearTimeout(this.timers[name]);
    this.timers[name]=setTimeout(()=>{delete this.timers[name];fn()},ms);
  }
  flash(i,title,detail,shape,color,ms=1600) {
    this.notice[i]=[title,detail,shape,color];
    this.later('notice'+i,()=>{delete this.notice[i];this.paint()},ms);
    this.paint();
  }
  state() {
    this.hardware.stage({type:'state',scene:prefs.scene,bpm:this.city.bpm,playing:this.playing,
      mode:this.mode,space:this.space,glow:prefs.glow});
  }
  event(message) {
    this.hardware.sound(message);
    if(this.take)this.take.events.push({...message,at:(performance.now()-this.take.start)/1000});
  }
  hit(voices,position={}) {
    const packet={type:'hit',voices,scene:prefs.scene,level:this.level,space:this.space,...position};
    this.event(packet);
    this.hardware.stage(packet);
  }
  stop() {
    this.playing=false;
    clearTimeout(this.timers.beat);
    this.step=-1;
    this.event({type:'stop'});
    this.lights.clear();
    this.state();
    this.paint();
  }
  play() {
    if(this.playing)return;
    this.playing=true;
    this.step=-1;
    this.nextBeat=performance.now();
    this.state();
    this.beat();
  }
  beat() {
    if(!this.playing)return;
    this.step=(this.step+1)%8;
    const scene=cities[prefs.scene];
    const interval=30000/this.city.bpm;
    const beat=music.voices(prefs.scene,this.bank,this.step);
    this.hit(beat,{step:this.step});
    if(this.mode==='sky') {
      for(const [instrument] of beat) {
        this.pulse((3-instrument)*8+this.step,2);
      }
    }
    const now=performance.now();
    if(now-this.nextBeat>interval/2)this.nextBeat=now;
    this.nextBeat+=interval*(1+(this.step%2?-1:1)*scene.swing);
    this.later('beat',()=>this.beat(),Math.max(1,this.nextBeat-performance.now()));
    this.paint();
  }
  pulse(slot,amount) {
    const now=performance.now();
    const previous=this.lights.get(slot);
    if(previous && previous.amount>amount && now-previous.at<100)return;
    this.lights.set(slot,{amount,at:now});
    if(!this.timers.animation)this.later('animation',()=>this.fade(),90);
  }
  fade() {
    const now=performance.now();
    for(const [index,light] of this.lights){
      if(now-light.at<85)continue;
      if(--light.amount<=0)this.lights.delete(index);
    }
    this.paint();
    if(this.lights.size)this.later('animation',()=>this.fade(),105);
  }
  note(slot) {
    const row=slot>>3,col=slot%8;
    const note=music.keyNote(prefs.scene,slot);
    this.hit([[4,note,0.87]],{x:(col+0.5)/8,y:(row+0.5)/4});
    this.pulse(slot,3);
    if(row>0)this.pulse(slot-8,1);
    if(row<3)this.pulse(slot+8,1);
    if(col>0)this.pulse(slot-1,1);
    if(col<7)this.pulse(slot+1,1);
    this.paint();
  }
  changePad(slot,hold) {
    const value=music.edit(prefs.scene,this.city,slot,hold),row=slot>>3;
    if(value && !this.playing)this.hit([[row,music.pitch(prefs.scene,row,value),0.72]]);
    saveSoon();
    this.paint();
  }
  record() {
    if(this.take){this.finishTake(true);return}
    if(!this.level){this.flash(5,'Unmute','to record','mute',cream);return}
    this.take={start:performance.now(),events:[]};
    this.recordedSeconds=0;
    this.later('record',()=>this.finishTake(true),60000);
    if(!this.playing)this.play();
    this.paint();
  }
  finishTake(reveal) {
    clearTimeout(this.timers.record);
    if(!this.take)return;
    const take=this.take;
    this.take=null;
    this.recordedSeconds=null;
    if(!take.events.some(e=>e.type==='hit' && e.voices.length && e.level)) {
      this.flash(1,'No notes','Try again','record',cream);
      return;
    }
    const seconds=(performance.now()-take.start)/1000;
    this.flash(1,'Saving','WAV','record',pink);
    mac.exportTake(take.events,seconds,reveal,ok=>{
      if(!this.keys.size || this.take)return;
      if(ok)this.flash(1,'Saved','Music','spark',teal,2400);
      else this.flash(1,'Save error','Check Music','record',pink,3600);
    });
  }
  echoTone(group,bad=false) {
    const note=music.degree(prefs.scene,[5,7,8,10][group]);
    this.game.light=group;
    this.game.wrong=bad;
    this.hit([[4,bad?38:note,0.84]],{x:(group+0.5)/4,y:0.5});
    this.paint();
    this.later('unlight',()=>{if(this.game){this.game.light=-1;this.paint()}},bad?450:270);
  }
  gameStart(reset) {
    if(reset) {
      this.game={sequence:[random(4),random(4),random(4)],index:0,light:-1};
    }
    const g=this.game;
    clearTimeout(this.timers.unlight);
    g.phase='watch';g.light=-1;g.index=0;
    this.paint();
    const next=()=>{
      if(g.index===g.sequence.length) {
        g.index=0;g.phase='play';g.light=-1;this.paint();return;
      }
      this.echoTone(g.sequence[g.index++]);
      this.later('game',next,Math.max(430,655-g.sequence.length*13));
    };
    this.later('game',next,660);
  }
  guess(group) {
    const g=this.game;
    if(g.phase==='fail'){this.gameStart(false);return}
    if(g.phase!=='play')return;
    if(group!==g.sequence[g.index]){
      g.phase='fail';this.echoTone(group,true);
      this.later('game',()=>this.gameStart(false),1300);
      return;
    }
    g.index++;
    this.echoTone(group);
    if(g.index<g.sequence.length)return;
    g.phase='win';
    prefs.best=Math.max(prefs.best,g.sequence.length-2);
    saveSoon();
    this.later('game',()=>{
      if(g.sequence.length>=101){this.gameStart(true);return}
      g.sequence.push(random(4));
      this.gameStart(false);
    },1000);
    this.paint();
  }
  echoMode() {
    if(this.mode==='echo') {
      clearTimeout(this.timers.game);
      clearTimeout(this.timers.unlight);
      this.game=null;
      this.mode=this.previousMode;
      this.stop();
      if(this.resume)this.play();
    }else{
      this.previousMode=this.mode;
      this.resume=this.playing;
      this.finishTake(false);
      this.stop();
      this.mode='echo';
      this.gameStart(true);
    }
    this.state();this.paint();
  }
  knob(index,ticks,held) {
    const turn=ticks!==0;
    if(this.mode==='echo' && index<4) {
      if(!turn)this.gameStart(false);
      return;
    }
    if(index===0){
      prefs.scene=wrap(prefs.scene+(ticks||1),3);
      this.step=-1;
      this.lights.clear();
      if(this.playing){this.nextBeat=performance.now();this.beat()}
    }else if(index===1){
      if(turn)this.city.bpm=clamp(this.city.bpm+ticks,60,158);
      else {this.record();return}
    }else if(index===2){
      if(turn)this.city.bank=wrap(this.city.bank+ticks,4);
      else {
        music.remix(prefs.scene,this.city,held);
        this.flash(2,held?'Restored':'Remixed','Loop '+'ABCD'[this.city.bank],'mix',cream,950);
      }
    }else if(index===3){
      if(turn){prefs.space=clamp(prefs.space+ticks*0.04,0,1);prefs.dry=false}
      else prefs.dry=!prefs.dry;
      this.event({type:'space',space:this.space});
    }else if(index===4){
      if(turn)prefs.glow=clamp(prefs.glow+ticks*0.05,0,1);
      else this.stage=this.hardware.toggle();
    }else if(index===5){
      if(turn){prefs.level=clamp(prefs.level+ticks*0.025,0,1);prefs.muted=false}
      else prefs.muted=!prefs.muted;
      this.event({type:'level',level:this.level});
    }
    if(turn)delete this.notice[index];
    saveSoon();
    this.state();this.paint();
  }
  press(key) {
    if(key.kind==='pad') {
      if(this.mode==='sky')this.note(key.slot);
      if(this.mode==='echo')this.guess((key.slot%8)>>1);
    }else if(key.kind==='play') {
      if(this.mode==='echo')this.gameStart(false);
      else if(this.playing){this.finishTake(true);this.stop()}
      else this.play();
    }else if(key.kind==='studio') {
      if(this.mode==='echo'){this.gameStart(true);return}
      this.mode=this.mode==='sky'?'studio':'sky';
      this.lights.clear();this.state();this.paint();
    }else if(key.kind==='echo')this.echoMode();
  }
  frame(key) {
    const {slot,kind}=key;
    if(kind==='dial')return 'data:image/svg+xml;base64,'+Buffer.from(design.dial(slot,this)).toString('base64');
    if(kind!=='pad'){
      const id=this.mode==='echo'?({play:'again',studio:'new',echo:'exit'})[kind]:
        kind==='play' && this.playing?'stop':kind==='studio' && this.mode==='studio'?'sky':kind;
      return svgCache.has(id)?svgCache.get(id):svgImage(id,()=>design.action(id));
    }
    if(this.mode==='sky'){
      const phase=this.lights.get(slot)?.amount||0;
      return 'data:image/png;base64,'+panorama[prefs.scene][slot][phase];
    }
    if(this.mode==='studio'){
      const active=this.step===slot%8;
      return svgImage(['S',slot,prefs.scene,this.bank[slot],active].join('/'),
        ()=>design.studio(slot,prefs.scene,this.bank,active));
    }
    const {light,wrong}=this.game;
    const lit=light===((slot%8)>>1);
    return svgImage(['E',slot,lit,lit&&wrong].join('/'),()=>design.echo(slot,light,wrong));
  }
  paint() {
    if(!this.keys.size)return;
    if(this.take)this.recordedSeconds=Math.min(60,Math.floor((performance.now()-this.take.start)/1000));
    for(const [ctx,key] of this.keys) {
      if(ws.bufferedAmount>2400000){this.later('retry',()=>this.paint(),70);break}
      const image=this.frame(key);
      if(image===key.last)continue;
      output(ctx,key.kind==='dial',image);
      key.last=image;
    }
  }
  handle({event,action,context,device,payload={}}) {
    if(event==='willAppear'){
      const kind=action.split('.').at(-1);
      const {column,row}=payload.coordinates||{};
      if(!['play','studio','echo','dial','pad'].includes(kind))return;
      let slot=0;
      if(kind==='pad'){
        if(!Number.isInteger(column)||!Number.isInteger(row)||column<0||column>=8||row<0||row>=4)return;
        slot=row*8+column;
      }
      if(kind==='dial'){
        if(!Number.isInteger(column)||column<0||column>5)return;
        slot=column;
      }
      const key={slot,kind};
      this.keys.set(context,key);
      const frame=this.frame(key);
      output(context,kind==='dial',frame);
      key.last=frame;
      this.later('loaded',()=>mac.debug('Visible '+this.keys.size+' controls, '+[...this.keys.values()].filter(k=>k.kind==='dial').length+' dials'),300);
      return;
    }
    const key=this.keys.get(context);
    if(!key)return;
    if(event==='willDisappear'){
      this.keys.delete(context);this.pressed.delete(context);
      if(!this.keys.size){this.close();devices.delete(device)}
    }else if(event==='keyDown'||event==='dialDown'){
      if(this.pressed.has(context))return;
      this.pressed.set(context,{at:performance.now(),mode:this.mode});
      if(event==='keyDown')this.press(key);
    }else if(event==='keyUp'||event==='dialUp'){
      const press=this.pressed.get(context);
      this.pressed.delete(context);
      if(!press)return;
      const held=performance.now()-press.at>=600;
      if(key.kind==='dial')this.knob(key.slot,0,held);
      else if(key.kind==='pad'&&this.mode==='studio'&&press.mode==='studio')this.changePad(key.slot,held);
    }else if(key.kind==='dial'){
      if(event==='dialRotate'&&Number.isInteger(payload.ticks)&&payload.ticks)this.knob(key.slot,payload.ticks,false);
      else if(event==='touchTap')this.knob(key.slot,0,!!payload.hold);
    }
  }
  close() {
    this.keys.clear();
    this.finishTake(false);
    clearInterval(this.clock);
    for(const timer of Object.values(this.timers))clearTimeout(timer);
    this.hardware.close();
    flush();
    mac.debug('Deck detached, playback stopped');
  }
}
ws.onopen=()=>{
  ws.send(JSON.stringify({event:arg('registerEvent'),uuid:arg('pluginUUID')}));
  mac.debug('Afterglow 1.0 registered');
};
ws.onmessage=({data})=>{
  try {
    const message=JSON.parse(data);
    const {device,event}=message;
    if(event==='systemDidWakeUp'){
      for(const deck of devices.values()){
        deck.finishTake(false);
        deck.stop();
        for(const key of deck.keys.values())key.last=null;
        deck.paint();
      }
    }
    if(!device)return;
    if(event==='willAppear'&&!devices.has(device))devices.set(device,new Afterglow());
    devices.get(device)?.handle(message);
  }catch(e){mac.debug('Event error '+String(e.stack).slice(0,240))}
};
function shutdown(){
  for(const deck of devices.values())deck.close();
  process.exit(0);
}
ws.onclose=shutdown;ws.onerror=shutdown;
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
