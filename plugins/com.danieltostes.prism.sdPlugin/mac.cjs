'use strict';
const fs=require('node:fs'),path=require('node:path');
const {homedir}=require('node:os');
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const win=process.platform==='win32';
const folder=win?path.join(process.env.LOCALAPPDATA||path.join(homedir(),'AppData','Local'),'PrismDeck'):
 path.join(homedir(),'Library','Application Support','PrismDeck');
const prefs=path.join(folder,'catalog.json');
const file=win?path.join(folder,'status.log'):path.join(homedir(),'Library','Logs','PrismDeck','status.log');
function log(note){
 try{
   fs.mkdirSync(path.dirname(file),{recursive:true});
   if(fs.existsSync(file)&&fs.statSync(file).size>96000)fs.renameSync(file,file+'.old');
   fs.appendFileSync(file,new Date().toISOString()+' '+note+'\n');
 }catch{}
}
function load(){
 try{return JSON.parse(fs.readFileSync(prefs,'utf8'))}catch{return null}
}
function save(data){
 try{
   fs.mkdirSync(folder,{recursive:true});
   const tmp=prefs+'.'+randomUUID()+'.tmp';
   fs.writeFileSync(tmp,JSON.stringify(data),{flag:'wx',mode:0o600});
   fs.renameSync(tmp,prefs);return true;
 }catch(e){log('Catalog write error '+e.code);return false}
}
function reveal(image){
 try{
   const p=win?spawn(path.join(process.env.SystemRoot||'C:/Windows','explorer.exe'),['/select,',image],{stdio:'ignore'}):
     spawn('/usr/bin/open',['-R',image],{stdio:'ignore'});
   p.on('error',()=>log('Could not reveal file'));
   p.unref();
 }catch{log('Could not reveal file')}
}
class Proof {
 constructor(ended){this.ended=ended}
 open(){
   if(this.proc)return;
   try{
     const bin=win?path.join(__dirname,'windows','Proof.exe'):path.join(__dirname,'Proof');
     if(!win){
       const mode=fs.statSync(bin).mode;
       if(!(mode&0o100))fs.chmodSync(bin,(mode&0o777)|0o100);
     }
     const p=spawn(bin,[],{cwd:__dirname,stdio:['pipe','ignore','ignore']});
     this.proc=p;
     const onexit=failure=>{
       if(this.proc!==p)return;
       this.proc=null;this.ended(failure);
     };
     p.once('error',()=>onexit(true));p.once('close',code=>onexit(code!==0));
     p.stdin.on('error',()=>{});
   }catch{this.ended(true)}
 }
 frame(packet){
   const pipe=this.proc?.stdin;
   if(pipe&&!pipe.destroyed&&!pipe.writableEnded&&pipe.writableLength<1000000)pipe.write(JSON.stringify(packet)+'\n');
 }
 close(){
   const p=this.proc;if(!p)return;
   this.proc=null;p.stdin.end();
   const t=setTimeout(()=>{if(p.exitCode===null)p.kill()},2000);
   t.unref();p.once('close',()=>clearTimeout(t));
 }
}
module.exports={Proof,load,save,log,reveal};
