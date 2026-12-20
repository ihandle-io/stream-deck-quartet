'use strict';
const os=require('node:os'),path=require('node:path');
const {spawn,execFile}=require('node:child_process');
const helper=path.join(__dirname,'win-desktop.exe');
const hidden={windowsHide:true,cwd:__dirname};
function run(cmd){
 return new Promise(resolve=>execFile(helper,[cmd],{...hidden,timeout:8000,maxBuffer:1024},(err,out)=>resolve(err?'failed':out.trim())));
}
module.exports={
 logdir:path.join(process.env.LOCALAPPDATA||os.tmpdir(),'Meridian','Logs'),
 audio(sound,debug){
   const mixer=require('./win-audio.cjs')(sound,debug);
   return [mixer,{start(){mixer.start()},stop(){},rotate:(...a)=>mixer.rotate(...a),toggle:(...a)=>mixer.toggle(...a)}];
 },
 worker(name){return require('./win-metrics.cjs')(name)},
 async launch(key){
   if(['app','link','privacy'].includes(key))return require('./win-calendar.cjs').open(key);
   return (await run(key))==='ok';
 },
 awake(){return spawn(helper,['awake',String(process.pid)],{...hidden,stdio:'ignore'})},
 chime(){void run('chime')},
 focus(done){run('focus').then(value=>done(value==='on'||value==='off'||value==='settings',value))},
};
