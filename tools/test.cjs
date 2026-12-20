'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const files=fs.readdirSync(path.join(root,'tests')).filter(x=>x.endsWith('.cjs')&&x!=='creative-audio.cjs');
for(const file of files){
 const result=spawnSync(process.execPath,[path.join(root,'tests',file)],{cwd:root,env:{...process.env,TZ:'Europe/Berlin'},timeout:90000,stdio:'inherit'});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('Failed '+file);
}
console.log('All applicable tests complete. Native Windows calls are outside the offline suite.');
