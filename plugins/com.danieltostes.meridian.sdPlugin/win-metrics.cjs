'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
// Both workers use plugin.js's existing newline JSON protocol. Optional FPS
// consumption never starts an ETW session, changes permissions or runs PresentMon.
module.exports=function worker(name,launch=spawn){
  if(name!=='metrics'&&name!=='fps')return null;
  if(name==='fps'&&!/^[a-z]:[\\/].+\.csv$/i.test(process.env.MERIDIAN_PRESENTMON_CSV||''))return null;
  const file=path.join(__dirname,'win-metrics.exe');
  if(!fs.existsSync(file))return null;
  return launch(file,[name],{cwd:__dirname,windowsHide:true,stdio:['ignore','pipe','pipe']});
};
