'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const apps={settings:'com.apple.systempreferences',weather:'com.apple.weather',app:'com.apple.iCal',
 code:'com.microsoft.VSCode',call:'com.obsbot.OBSBOT_Center',notes:'com.apple.Notes',monitor:'com.apple.ActivityMonitor'};
const idle={stdio:'ignore'};
module.exports={
 logdir:path.join(os.homedir(),'Library','Logs','Meridian'),
 audio(sound,debug){return [require('./volume.cjs')(sound,debug),require('./wave.cjs')(sound,debug)]},
 worker(name){
   const file=path.join(__dirname,name+'.py');
   return fs.existsSync(file)?spawn('/usr/bin/python3',['-B','-E','-s',file],{cwd:__dirname,stdio:['ignore','pipe','pipe']}):null;
 },
 launch(key,send,ctx){
   if(key==='privacy'){send('openUrl',undefined,{url:'x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars'});return Promise.resolve(true)}
   if(!apps[key])return Promise.resolve(false);
   return new Promise(resolve=>{
     const p=spawn('/usr/bin/open',['-b',apps[key]],idle);
     p.once('error',()=>resolve(false));p.once('close',code=>resolve(code===0));
   })
 },
 awake(){return spawn('/usr/bin/caffeinate',['-di','-t','3600','-w',String(process.pid)],idle)},
 chime(){spawn('/usr/bin/afplay',['-v','0.3','/System/Library/Sounds/Glass.aiff'],idle).on('error',()=>{})},
 focusState(){
   const p=path.join(os.homedir(),'Library','DoNotDisturb','DB','Assertions.json');
   const db=JSON.parse(fs.readFileSync(p,'utf8')).data[0];
   return (db.storeAssertionRecords||[]).some(a=>a.assertionDetails?.assertionDetailsModeIdentifier==='com.apple.donotdisturb.mode.default');
 },
 focus(done){
   const p=spawn('/usr/bin/shortcuts',['run','Meridian Focus'],{...idle,timeout:20000});
   p.on('error',()=>done(false));p.on('close',code=>done(code===0));
 }
};
