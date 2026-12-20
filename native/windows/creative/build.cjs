'use strict';
// node build.cjs <dotnet executable> <Roslyn csc.dll> <.NET Framework 4.8 reference directory> <unpacked WebView2 NuGet directory>
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const [dotnet,csc,refs,wv]=process.argv.slice(2).map(p=>path.resolve(p));
const out=id=>path.resolve(__dirname,'../../../plugins/com.danieltostes.'+id+'.sdPlugin/windows');
const after=out('afterglow'),prism=out('prism');
for(const folder of [after,prism]) fs.mkdirSync(folder,{recursive:true});
for(const f of ['LICENSE','NOTICE'])fs.copyFileSync(path.join(wv,f+'.txt'),path.join(after,'WebView2-'+f+'.txt'));
const web=['Core','WinForms'].map(n=>'Microsoft.Web.WebView2.'+n+'.dll');
for(const f of web)fs.copyFileSync(path.join(wv,'lib/net462',f),path.join(after,f));
fs.copyFileSync(path.join(wv,'runtimes/win-x64/native/WebView2Loader.dll'),path.join(after,'WebView2Loader.dll'));
for(const target of ['Stage','Proof','Synth']) {
 const dest=target==='Proof'?prism:after;
 const gui=target!=='Synth',stage=target==='Stage';
 const names=['mscorlib','System','System.Core','System.Xml','System.Runtime.Serialization',...(gui?['System.Drawing','System.Windows.Forms','System.Web.Extensions']:[])];
 const deps=names.map(n=>path.join(refs,n+'.dll')).concat(stage?web.map(f=>path.join(after,f)):[]);
 execFileSync(dotnet,[csc,'-nologo','-noconfig','-nostdlib',stage?'-platform:x64':'-platform:anycpu','-deterministic','-optimize+','-target:'+(gui?'winexe':'exe'),'-define:'+target.toUpperCase(),'-out:'+path.join(dest,target+'.exe'),...deps.map(f=>'-r:'+f),gui?'Preview.cs':'Synth.cs'],{cwd:__dirname,stdio:'inherit'});
}
