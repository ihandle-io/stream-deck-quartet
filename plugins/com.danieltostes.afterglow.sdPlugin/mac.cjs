'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {restore}=require('./music.cjs');

const win=process.platform==='win32';
const local=path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'Afterglow');
const saved=win?path.join(local,'studio.json'):path.join(os.homedir(),'Library','Application Support','Afterglow','studio.json');
const audioDir=path.join(os.homedir(),'Music','Afterglow');
const log=win?path.join(local,'status.log'):path.join(os.homedir(),'Library','Logs','Afterglow','status.log');
function debug(s) {
  try {
    fs.mkdirSync(path.dirname(log),{recursive:true});
    if(fs.existsSync(log)&&fs.statSync(log).size>70000) fs.truncateSync(log);
    fs.appendFileSync(log,new Date().toISOString()+' '+s+'\n');
  }catch{}
}
function load() {
  try {return restore(JSON.parse(fs.readFileSync(saved,'utf8')))}
  catch {return restore()}
}
function save(prefs) {
  try {
    fs.mkdirSync(path.dirname(saved),{recursive:true});
    const tmp=saved+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify(prefs));
    fs.renameSync(tmp,saved);
    return true;
  }catch{debug('Could not write studio settings');return false}
}

function launch(name,args=[]) {
  const file=win?path.join(__dirname,'windows',name+'.exe'):path.join(__dirname,name);
  if(!win) {
    // Restore the execute bit if lost when unpacking.
    const mode=fs.statSync(file).mode;
    if(!(mode&0o100)) fs.chmodSync(file,(mode&0o777)|0o100);
  }
  const p=spawn(file,args,{cwd:__dirname,windowsHide:name==='Synth',stdio:['pipe','ignore','pipe']});
  p.stdin.on('error',()=>{});
  p.stderr?.on('data',()=>{});
  return p;
}
function write(proc,packet) {
  if(proc && !proc.stdin.destroyed && !proc.stdin.writableEnded && proc.stdin.writableLength<48000) {
    proc.stdin.write(JSON.stringify(packet)+'\n');
  }
}
function createDevices(update) {
  const players={};
  let idle,failedUntil=0;
  function end(name) {
    const child=players[name];
    if(!child)return;
    delete players[name];
    child.stdin.end();
    const endTimer=setTimeout(()=>{if(child.exitCode==null)child.kill()},1700);
    endTimer.unref();
    child.once('close',()=>clearTimeout(endTimer));
  }
  function open(name) {
    if(players[name])return players[name];
    if(name==='Synth' && Date.now()<failedUntil)return;
    let child;
    function ended(error) {
      if(child && players[name]!==child)return;
      delete players[name];
      if(error) {
        debug(name+' unavailable');
        if(name==='Synth') failedUntil=Date.now()+4500;
      }
      update(name,Boolean(error));
    }
    try {
      child=launch(name);
      players[name]=child;
      child.once('error',ended);
      child.once('close',ended);
      return child;
    } catch {ended(true)}
  }
  function sleepSoon() {
    clearTimeout(idle);
    idle=setTimeout(()=>end('Synth'),6200);
    idle.unref();
  }
  return {
    sound(event) {
      if(event.type==='hit' && event.voices.length && event.level>0){open('Synth');sleepSoon()}
      write(players.Synth,event);
    },
    stage(event) {write(players.Stage,event)},
    toggle() {
      if(players.Stage){end('Stage');return false}
      return !!open('Stage');
    },
    close() {
      clearTimeout(idle);
      end('Stage');
      end('Synth');
    }
  };
}
// Only the instrument events are captured. The renderer never opens a microphone.
function exportTake(take,seconds,reveal,onDone) {
  const directory=audioDir;
  let p,file,done=false;
  function finish(ok) {
    if(done)return;
    done=true;
    if(ok && reveal) {
      const finder=win?
        spawn(path.join(process.env.SystemRoot||'C:/Windows','explorer.exe'),['/select,',file],{stdio:'ignore'}):
        spawn('/usr/bin/open',['-R',file],{stdio:'ignore'});
      finder.unref();
      finder.on('error',()=>debug('Could not reveal WAV'));
    }
    debug(ok?'WAV saved':'WAV export failed');
    onDone(ok);
  }
  try {
    fs.mkdirSync(directory,{recursive:true});
    const stamp=new Date().toISOString().slice(0,19).replaceAll(':','-').replace('T',' ');
    file=path.join(directory,'Afterglow '+stamp+' '+randomUUID().slice(0,5)+'.wav');
    p=launch('Synth',['--wav',file,String(Math.max(1.0,seconds+1.6))]);
    p.once('error',()=>finish(false));
    p.once('close',code=>finish(code===0&&fs.existsSync(file)));
    p.stdin.end(take.map(e=>JSON.stringify(e)+'\n').join(''));
  }catch{finish(false)}
}
module.exports={debug,load,save,createDevices,exportTake};
