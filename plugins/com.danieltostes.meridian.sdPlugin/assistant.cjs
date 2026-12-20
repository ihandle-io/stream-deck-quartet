'use strict';
const {execFile}=require('node:child_process');
const path=require('node:path');
const {readUsage}=require('./usage.cjs');
const ids=new Set(['recap','usage','model','effort','speed']);
const win=process.platform==='win32';
const hints={
 menu:['Choose','in app'],
 ok:['Draft','added'],already:['Already','added'],copied:['Copied',win?'Ctrl + V':'Cmd + V'],access:['Allow','access'],chat:['Open','a chat'],
 input:['Click','input'],draft:['Check','draft'],copy:['Hold','to copy'],review:['Check',win?'app':'input'],failed:['Try','again'],
 picker:['Speed','menu'],single:['One','option'],nooptions:['No','options'],blocked:['No','change'],bolt:['Use','bolt'],speed:['Speed','control'],busy:['Wait','a moment']
};
module.exports=({state,render,debug})=>{
 const refresh=id=>render(new Set([id]));
 const last={};
 const notices=state.chatNotice={},timers={};
 let next=0,pending=false,locked=false,checked=false,resetTimer;
 function run(arg){
  return new Promise(resolve=>execFile(path.join(__dirname,win?'win-desktop.exe':'MacChat'),[arg],{windowsHide:true,env:{...process.env,MERIDIAN_LAST:last[arg]||""},timeout:6500,maxBuffer:500,cwd:__dirname},(err,out)=>{
   const code=out?.trim();
   if(!err&&['model','effort'].includes(arg)&&code.startsWith(arg+':')&&/^[A-Za-z0-9. +\-\/]{1,39}$/.test(code.split(':').slice(1).join(':')))return resolve(code);
   resolve(!err&&Object.hasOwn(hints,code)?code:'failed');
  }));
 }
 function flash(id,code){
  if(code.startsWith(id+':')){
   const [,main,extra]=code.split(':')[1].match(/^([^/]+)(?:\/(.+))?$/)||[];
   clearTimeout(timers[id]);
   last[id]=main;
   notices[id]={title:[main,extra||'Selected'],good:true};
   refresh(id);
   timers[id]=setTimeout(()=>{delete notices[id];refresh(id)},12000);
   return;
  }
  const good=['ok','already','copied','speed','picker'].includes(code);
  const title=code==='ok'&&id!=='recap'?hints.picker:hints[code];
  clearTimeout(timers[id]);
  notices[id]={title,good};
  refresh(id);
  timers[id]=setTimeout(()=>{delete notices[id];refresh(id)},good?1800:4400);
 }
 async function update(force=false){
  if(pending||(!force&&Date.now()<next))return;
  pending=true;
  try{
   const {windows}=await readUsage();
   if(!windows?.length)throw Error('empty');
   state.limits=windows;
   debug('Usage ready, windows '+windows.map(w=>w.mins).join(',')+' min');
   next=Math.min(Date.now()+300000,...windows.map(w=>w.reset+12000).filter(t=>t>Date.now()+10000));
  }catch{
   state.limits=[];next=Date.now()+90000;
   debug('No usage data, hold to retry');
  }finally{pending=false;refresh('usage')}
 }
 function tick(visible){
  if(!checked&&visible.some(id=>ids.has(id))){
   checked=true;
   // Permission preflight only. Never activate the app on page load.
   run('check').then(code=>debug('Assistant permission check '+code));
  }
  if(visible.includes('usage'))update();
 }
 async function press(id,hold){
  if(id==='usage'){
   clearTimeout(resetTimer);
   state.usageView=hold?0:((state.usageView||0)+1)%3;
   if(state.usageView)resetTimer=setTimeout(()=>{state.usageView=0;refresh(id)},9000);
   if(hold||!state.limits?.length){state.limits=null;update(true)}
   refresh(id);return;
  }
  if(!ids.has(id))return;
  if(locked){flash(id,'busy');return}
  locked=true;
  const action=id==='recap'&&hold?'copy':id;
  clearTimeout(timers[id]);notices[id]={title:['One','moment'],good:true};refresh(id);
  try{
   const code=await run(action);
   debug('Assistant '+action+' '+(code.includes(':')?'selected':code));
   flash(id,code);
  }finally{locked=false}
 }
 return {ids,tick,press};
};
