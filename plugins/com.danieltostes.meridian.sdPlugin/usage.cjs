'use strict';
// Stable, documented app-server methods. The bundled CLI handles authentication.
// No chat is created and neither logs nor child data are forwarded to Stream Deck.
const {spawn} = require('node:child_process');
const {existsSync} = require('node:fs');
const {createInterface} = require('node:readline');
const path=require('node:path');
const win=process.platform==='win32';
function installedCli(){
 const list=[];
 const add=p=>{if(p&&path.isAbsolute(p)&&/\.exe$/i.test(p))list.push(p)};
 add(process.env.MERIDIAN_CODEX_EXE);
 const arch=process.arch==='arm64'?'aarch64':'x86_64';
 const native=arch+'-pc-windows-msvc';
 const platform='codex-win32-'+(arch==='aarch64'?'arm64':'x64');
 const dirs=(process.env.PATH||'').split(path.delimiter).map(s=>s.replace(/^"|"$/g,''));
 if(process.env.APPDATA)dirs.push(path.join(process.env.APPDATA,'npm'));
 if(process.env.LOCALAPPDATA)dirs.push(path.join(process.env.LOCALAPPDATA,'Microsoft','WindowsApps'));
 for(const dir of new Set(dirs)){
   if(!path.isAbsolute(dir)||dir.startsWith('\\\\'))continue;
   add(path.join(dir,'codex.exe'));
   const base=path.join(dir,'node_modules','@openai');
   for(const root of [path.join(base,'codex'),path.join(base,platform),path.join(base,'codex','node_modules','@openai',platform)])
     add(path.join(root,'vendor',native,'codex','codex.exe'));
 }
 return list;
}
const binaries = win?installedCli():[
  '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
  '/Applications/Codex.app/Contents/Resources/codex'
];

function compact(result) {
  const limits = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits;
  const windows = [];
  for (const w of [limits?.primary, limits?.secondary]) {
    const used = w?.usedPercent, mins = w?.windowDurationMins, stamp = w?.resetsAt;
    if (!Number.isFinite(used) || used < 0 || used > 100 || !Number.isSafeInteger(mins) || mins <= 0 ||
        !Number.isSafeInteger(stamp) || stamp <= 0) continue;
    const reset = stamp < 1e11 ? stamp * 1000 : stamp;
    if (reset <= 8640000000000000) windows.push({used, mins, reset});
  }
  return {windows};
}

async function readUsage() {
  const cli = binaries.find(existsSync);
  if (!cli) throw new Error('Codex CLI unavailable');
  return new Promise((resolve,reject) => {
    const proc = spawn(cli,win?['app-server']:['app-server','--stdio'], {
      cwd:win?__dirname:'/', windowsHide:true, stdio:['pipe','pipe','ignore'], detached:!win
    });
    let outcome, error, timer, reap, force, stage=0;
    const lines = createInterface({input:proc.stdout});
    const send = packet => proc.stdin.write(JSON.stringify(packet)+'\n');
    function signal(name) {
      if (!proc.pid || proc.exitCode !== null || proc.signalCode) return;
      try { if(win) proc.kill(name);else process.kill(-proc.pid,name); } catch { try { proc.kill(name); } catch {} }
    }
    function finish(value, reason) {
      if (stage===2) return;
      stage=2;
      outcome=value;
      if (reason) error=new Error(reason);
      clearTimeout(timer);
      lines.close();
      proc.stdin.end();
      reap=setTimeout(()=>signal('SIGTERM'),300);
      force=setTimeout(()=>signal('SIGKILL'),1000);
    }
    proc.once('close',()=>{
      clearTimeout(timer);clearTimeout(reap);clearTimeout(force);
      if (outcome) resolve(outcome);
      else reject(error || new Error('Codex usage unavailable'));
    });
    proc.once('error',()=>finish(null,'Codex CLI unavailable'));
    proc.stdin.on('error',()=>finish(null,'Codex input closed'));
    lines.on('error',()=>finish(null,'Codex output closed'));
    lines.on('line',line=>{
      if(stage===2) return;
      let packet;
      try { packet=JSON.parse(line); } catch { return; }
      if (!packet || packet.method || packet.id !== stage) return;
      if (packet.error || !packet.result) return finish(null,'Codex limits unavailable');
      if (stage===0) {
        stage=1;
        send({method:'initialized',params:{}});
        send({id:1,method:'account/rateLimits/read',params:{}});
      } else {
        finish(compact(packet.result));
      }
    });
    timer=setTimeout(()=>finish(null,'Codex usage timed out'),8500);
    send({id:0,method:'initialize',params:{clientInfo:{name:'meridian_stream_deck',title:'Meridian Stream Deck',version:'1.0.0'}}});
  });
}
module.exports={readUsage};
