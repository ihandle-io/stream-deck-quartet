'use strict';
// Configuration is local, optional and read once per plugin process. Do not
// log paths, locations, parser errors or the contents of the user's file.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const win=process.platform==='win32';
const defaults=Object.freeze({label:'Berlin',lat:52.52,lon:13.41,zone:'Europe/Berlin'});

function preferences(){
  try{
    const root=win?(process.env.APPDATA||path.join(os.homedir(),'AppData','Roaming')):
      path.join(os.homedir(),'Library','Application Support');
    if(!path.isAbsolute(root)||/^[/\\]{2}/.test(root))return {};
    const folder=path.join(root,'Meridian'),file=path.join(folder,'settings.json');
    if(!fs.lstatSync(folder).isDirectory())return {};
    const st=fs.lstatSync(file);
    if(!st.isFile()||st.size>16384)return {};
    const obj=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    if(obj&&typeof obj==='object'&&!Array.isArray(obj))return obj;
  }catch{} // Missing/invalid config is normal on a fresh install.
  return {};
}

function forecastCity(value){
  const {lat,lon,zone,label}=value||{};
  if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180)return defaults;
  if(typeof zone!=='string'||!/^([A-Za-z][A-Za-z0-9_+\/-]{0,99})$/.test(zone))return defaults;
  try{new Intl.DateTimeFormat('en',{timeZone:zone})}catch{return defaults}
  if(typeof label!=='string'||!label.trim()||label.length>64)return defaults;
  // Only a display label is accepted. Its characters use the bundled typeface.
  const name=label.normalize('NFC').trim().replace(/\s+/g,' ');
  if(name.length>24||/[^\u0020-\u007E\u00A1-\u00FF’–—]/u.test(name))return defaults;
  return Object.freeze({label:name,lat,lon,zone});
}

function snapshotPath(value){
  if(typeof value!=='string'||value.length>4096||/[\x00-\x1f\x7f]/.test(value)||/^[/\\]{2}/.test(value))return '';
  // Reject URLs, relative names, UNC paths and Windows alternate data streams.
  if(win?!/^[a-z]:[\\/][^:]*$/i.test(value):!value.startsWith('/'))return '';
  return (win?path.win32:path.posix).normalize(value);
}

const config=preferences();
const forecast=forecastCity(config.forecast);
const locationQuery='?'+new URLSearchParams({latitude:forecast.lat,longitude:forecast.lon,timezone:forecast.zone});
module.exports=Object.freeze({
  forecast,locationQuery,
  showEventTitles:config.showEventTitles===true,
  marketNews:config.marketNews===true,
  marketFile:snapshotPath(config.marketFile)
});
