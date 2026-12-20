'use strict';
// Windows counterpart of cal-source.cjs. Only regular files in a dedicated
// local folder are considered. No prompts, app launches or network feeds
// while drawing a profile. See docs/calendar-windows.md.
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Worker}=require('node:worker_threads');
const outlook=require('./win-cal-outlook.cjs'),time=require('./cal-time.cjs');
const empty=(status='error')=>({status,events:[]});
function folder(){
  const base=process.env.APPDATA||path.join(os.homedir(),'AppData','Roaming');
  if(!path.isAbsolute(base)||/^[/\\]{2}/.test(base))throw Error('Local directory required');
  return path.join(base,'Meridian','calendar');
}
async function localFolder(create=false){
  const dir=folder();
  if(create)await fs.mkdir(dir,{recursive:true});
  for(const name of [path.dirname(dir),dir]){
    const s=await fs.lstat(name);
    if(!s.isDirectory()||s.isSymbolicLink())throw Error('Folder expected');
  }
  return dir;
}
function parse(files,from,to,zone){
  return new Promise(resolve=>{
    const worker=new Worker(path.join(__dirname,'win-cal-ics.cjs'),{
      workerData:{files,from,to,zone},resourceLimits:{maxOldGenerationSizeMb:256}
    });
    let done=false;
    const finish=data=>{
      if(done)return;
      done=true;clearTimeout(timer);worker.terminate().catch(()=>{});
      resolve(data);
    };
    const timer=setTimeout(()=>finish(empty()),15000);
    worker.once('message',finish);
    worker.once('error',()=>finish(empty()));
    worker.once('exit',()=>finish(empty()));
  });
}
async function calendar({from,to,zone,request=false}={}){
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to||to-from>400*86400000||
    typeof zone!=='string'||!/^[a-zA-Z0-9._+\/-]{1,128}$/.test(zone))return empty();
  try{
    time.wall(from,zone);time.wall(to,zone);
    let dir;
    try{dir=await localFolder(request===true)}
    catch(e){if(e.code==='ENOENT')return empty('ask');throw e}
    const entries=(await fs.readdir(dir,{withFileTypes:true})).filter(e=>e.isFile());
    const files=entries.filter(e=>/\.ics$/i.test(e.name)).map(e=>path.join(dir,e.name)).sort();
    const opt=entries.find(e=>e.name.toLowerCase()==='outlook.txt');
    let com=false;
    if(opt){
      const f=path.join(dir,opt.name);
      const stat=await fs.lstat(f);
      if(!stat.isFile()||stat.size>128)return empty();
      com=/^enabled$/i.test((await fs.readFile(f,'utf8')).trim());
    }
    if(files.length>64)return empty();
    if(!files.length&&!com)return empty('ask');
    const [ics,other]=await Promise.all([
      files.length?parse(files,from,to,zone):empty('ready'),
      com?outlook.list(from,to):empty('ready')
    ]);
    if(ics.status!=='ready')return empty();
    if(other.status!=='ready')return empty(other.status);
    const events=ics.events;
    for(const row of other.events){
      const {start,end}=row;
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end)continue;
      const title=String(row.title||'Busy').replace(/[\x00-\x1F\x7F]+/g,' ').trim().slice(0,240)||'Busy';
      const e={title,color:'#77ACFF',start,end:end===start?start+60000:end,allDay:!!row.allDay};
      if(e.allDay){
        e.dayStart=row.dayStart;e.dayEnd=row.dayEnd;
        if(time.instant(e.dayStart,0,0,zone)>=to||time.instant(e.dayEnd,0,0,zone)<=from)continue;
      }else if(start>=to||e.end<=from)continue;
      events.push(e);
    }
    events.sort((a,b)=>a.start-b.start||a.end-b.end);
    return {status:'ready',events};
  }catch(e){return empty(['EACCES','EPERM'].includes(e.code)?'denied':'error')}
}
// Call only in response to a gesture. Link events opens the import folder,
// Calendar opens Outlook or the folder, Privacy opens the Windows setting.
calendar.open=async what=>{
  if(process.platform!=='win32'||!['app','privacy','link'].includes(what))return false;
  try{return await outlook.open(what,what==='privacy'?'':await localFolder(true))}
  catch{return false}
};
module.exports=calendar;
