'use strict';
// Single Core Audio session for the two endpoints and three application dials.
// Polls are read-only. Report only levels acknowledged by the helper.
const path=require('node:path');
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const ids=['mic','output','mix','slack','chrome'];

module.exports=function audio(sound,debug=()=>{},launch=spawn){
  let active=false,child=null,restart=null,poll=null,timeout=null,reader=null;
  let outstanding=false,last={},packet={},queue=[];
  function publish(state){
    for(const id of ids){
      const next=state[id]||{available:false,level:0,muted:false};
      const prev=last[id];
      if(!prev||prev.available!==next.available||prev.level!==next.level||prev.muted!==next.muted){
        last[id]=next;sound(id,{...next});
      }
    }
  }
  function disconnect(){
    clearTimeout(poll);clearTimeout(timeout);clearTimeout(restart);
    const old=child;
    child=null;reader?.close();reader=null;
    outstanding=false;queue=[];packet={};
    if(old){old.stdin?.destroy();old.kill()}
    if(active){
      publish({});
      debug('Windows Core Audio unavailable, retrying');
      restart=setTimeout(connect,10000);restart.unref();
    }
  }
  function pump(){
    if(!active||!child||outstanding)return;
    clearTimeout(poll);
    const action=queue.shift();
    const line=!action?'read':action.ticks===undefined?'mute|'+action.id:'turn|'+action.id+'|'+action.ticks;
    outstanding=true;
    timeout=setTimeout(disconnect,8000);timeout.unref();
    try{child.stdin.write(line+'\n')}catch{disconnect()}
  }
  function connect(){
    if(!active||child)return;
    let proc;
    try{
      proc=child=launch(path.join(__dirname,'win-audio.exe'),[],{
        cwd:__dirname,windowsHide:true,stdio:['pipe','pipe','ignore']
      });
    }catch{disconnect();return}
    const failed=()=>{if(child===proc)disconnect()};
    proc.on('error',failed);proc.on('close',failed);proc.stdin.on('error',failed);proc.stdout.on('error',failed);
    reader=readline.createInterface({input:proc.stdout,crlfDelay:Infinity});
    reader.on('line',line=>{
      if(child!==proc||!outstanding)return;
      if(line==='.'){
        clearTimeout(timeout);outstanding=false;
        publish(packet);packet={};
        if(queue.length)pump();
        else {poll=setTimeout(pump,850);poll.unref()}
        return;
      }
      const m=/^(mic|output|mix|slack|chrome)\|(100|\d{1,2}|-)\|([01])$/.exec(line);
      if(m&&m[2]!=='-')packet[m[1]]={available:true,level:+m[2],muted:m[3]==='1'};
    });
    pump();
  }
  function enqueue(id,ticks){
    if(!active||!child||!ids.includes(id)||!last[id]?.available)return;
    if(ticks!==undefined&&(!Number.isSafeInteger(ticks)||!ticks))return;
    const tail=queue.at(-1);
    if(ticks!==undefined&&tail?.id===id&&tail.ticks!==undefined&&Math.sign(tail.ticks)===Math.sign(ticks)){
      tail.ticks+=ticks;
    }else{
      if(queue.length>=32)return;
      queue.push({id,ticks});
    }
    const a=queue.at(-1);
    if(a.ticks!==undefined)a.ticks=Math.max(-100,Math.min(100,a.ticks));
    pump();
  }
  return {
    start(){if(!active){active=true;publish({});connect()}},
    stop(){active=false;disconnect();last={}},
    rotate(id,ticks){if(ticks!==undefined)enqueue(id,ticks)},
    toggle(id){enqueue(id)}
  };
};
