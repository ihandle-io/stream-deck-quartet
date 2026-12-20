'use strict';
// Run the app through Launch Services so Calendar consent belongs to the
// signed helper. A private FIFO carries one JSON line, without a data file.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile), sleep=ms=>new Promise(r=>setTimeout(r,ms));
const app=path.join(__dirname,'Meridian Calendar.app');
const states=new Set(['ready','denied','ask','restricted','error']);
const fail=()=>({status:'error',events:[]});
let pending;

async function invoke(args) {
  let directory,fd;
  try {
    directory=fs.mkdtempSync(path.join(os.tmpdir(),'meridian-'));
    const fifo=path.join(directory,'reply');
    await exec('/usr/bin/mkfifo',['-m','600',fifo],{timeout:3000});
    fd=fs.openSync(fifo,fs.constants.O_RDWR|fs.constants.O_NONBLOCK);
    // open -W can exit before the reply has been fully consumed. Keep
    // draining while it runs, and finish on a newline, even for large lists.
    const timeout=args[0]==='--request'?120000:15000;
    let failed=false;
    const child=execFile('/usr/bin/open',['-n','-g','-W','--stdout',fifo,app,'--args',...args],
      {timeout:timeout+2000},err=>{failed=!!err});
    child.unref();
    const chunk=Buffer.alloc(65536), parts=[];
    let size=0;
    for(const end=performance.now()+timeout;performance.now()<end;){
      let n=0;
      try{n=fs.readSync(fd,chunk,0,chunk.length,null)}
      catch(e){if(e.code!=='EAGAIN')throw e}
      if(!n){
        if(failed)return fail();
        await sleep(20);
        continue;
      }
      size+=n;
      if(size>16*1024*1024)return fail();
      parts.push(Buffer.from(chunk.subarray(0,n)));
      if(chunk[n-1]!==10)continue;
      const result=JSON.parse(Buffer.concat(parts,size).toString('utf8'));
      if(!states.has(result.status))return fail();
      if(result.status!=='ready'||args[0]!=='--list')return {status:result.status,events:[]};
      if(!Array.isArray(result.events))return fail();
      return {status:'ready',events:result.events};
    }
  } catch {
    // Calendar payloads and process errors are never logged.
  } finally {
    if(fd!==undefined)try{fs.closeSync(fd)}catch{}
    if(directory)try{fs.rmSync(directory,{recursive:true,force:true})}catch{}
  }
  return fail();
}
function requestAccess(){
  // EventKit is called only while .notDetermined. Coalesce simultaneous
  // explicit gestures and never trigger a consent request from --list.
  return pending??=invoke(['--request']).finally(()=>{pending=null});
}

module.exports=async function calendar({from,to,zone,request=false}={}){
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to||
     to-from>400*86400000||typeof zone!=='string'||!/^[a-zA-Z0-9._+\/-]{1,128}$/.test(zone))return fail();
  if(request===true){
    const access=await requestAccess();
    if(access.status!=='ready')return access;
  }
  return invoke(['--list',String(from),String(to),zone]);
};

// Direct diagnostics return only permission state, and never query events.
if(require.main===module){
  const mode=process.argv[2];
  const result=mode==='--request'?requestAccess():
    ['--status','--self-test'].includes(mode)?invoke([mode]):Promise.resolve(fail());
  result.then(({status})=>{console.log(JSON.stringify({status}));if(status==='error')process.exitCode=1});
}
