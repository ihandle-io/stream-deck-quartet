'use strict';
// One transport per visible page. Initial rendering never contacts a player.
// The controller admits only fixed operations and never logs track metadata.
const {execFile}=require('node:child_process');
const path=require('node:path');
const keys=new Set(['info','previous','playpause','next','repeat']);
const modes=new Set(['off','all','one']);
const empty=()=>({playing:null,repeat:null,player:'',title:'',artist:''});
const clean=s=>typeof s==='string'?Array.from(s.replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim()).slice(0,180).join(''):'';

module.exports=function media({changed=()=>{},debug=()=>{},launch=execFile,platform=process.platform,interval=2250}={}){
  const native=platform==='win32'?'media-win-player.exe':platform==='darwin'?'media-mac-player':null;
  let active=false,task=null,poll=null,clear=null,epoch=0,state=empty(),queue=[];
  function publish(next){
    const same=Object.keys({...state,...next}).every(k=>state[k]===next[k]);
    state=next;
    if(!same)changed();
  }
  function display(raw){
    const notice=clean(raw.notice);
    const next={
      playing:typeof raw.playing==='boolean'?raw.playing:null,
      repeat:modes.has(raw.repeat)?raw.repeat:null,
      player:clean(raw.player),title:clean(raw.title),artist:clean(raw.artist)
    };
    clearTimeout(clear);
    if(notice){
      next.notice=notice;
      clear=setTimeout(()=>{if(active)publish({...state,notice:undefined})},2050);
      clear.unref();
    }
    publish(next);
  }
  function schedule(){
    if(!active||task)return;
    clearTimeout(poll);
    while(queue.length){
      const job=queue.shift();
      // Never replay a burst of old presses after an OS consent dialog.
      if(Date.now()-job.time>1800){job.done(false);continue}
      run(job);return;
    }
    if(!state.player||state.player==='System'||(state.player==='Windows'&&state.playing===null&&!state.title))return;
    poll=setTimeout(()=>run({action:'status',done:()=>{}}),interval);
    poll.unref();
  }
  function run(job){
    if(!active||task)return job.done(false);
    const generation=epoch;
    task=job;
    function finish(error,out){
      if(task!==job||generation!==epoch||!active)return;
      task=null;
      let packet;
      if(!error)try{packet=JSON.parse(out)}catch{}
      if(!packet||typeof packet!=='object'||Array.isArray(packet)){
        debug('Media helper unavailable');
        packet={notice:'Unavailable'};
      }
      display(packet);
      job.done(!packet.notice||packet.notice==='Media key');
      schedule();
    }
    const args=[job.action];
    if(platform==='darwin'&&['Music','Spotify','System'].includes(state.player))args.push(state.player);
    if(!native)return finish(new Error('Unsupported host'));
    try{
      job.child=launch(path.join(__dirname,native),args,{
        cwd:__dirname,windowsHide:true,encoding:'utf8',maxBuffer:65536,
        timeout:platform==='darwin'&&job.action!=='status'?26000:8500
      },finish);
    }catch(e){finish(e)}
  }
  return {
    start(){active=true},
    stop(){
      active=false;epoch++;clearTimeout(clear);clearTimeout(poll);
      const old=task;task=null;
      if(old){old.done(false);try{old.child?.kill()}catch{}}
      for(const job of queue)job.done(false);
      queue=[];state=empty();
    },
    press(action){
      if(!active||!keys.has(action)||queue.length>=8)return Promise.resolve(false);
      return new Promise(done=>{queue.push({action,time:Date.now(),done});schedule()});
    },
    snapshot(){return {...state}}
  };
};
