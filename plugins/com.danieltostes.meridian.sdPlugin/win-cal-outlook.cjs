'use strict';
// Static PowerShell commands only. User data is never interpolated into
// a command or argument. Read from a running Outlook instance only.
const {execFile}=require('node:child_process');
const path=require('node:path');
const prelude=String.raw`
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
`;
const query=prelude+String.raw`
try {
  $app=[Runtime.InteropServices.Marshal]::GetActiveObject('Outlook.Application')
  $calendar=$app.Session.GetDefaultFolder(9)
  $items=$calendar.Items
  $items.Sort('[Start]',$false)
  $items.IncludeRecurrences=$true
  $first=[DateTimeOffset]::FromUnixTimeMilliseconds([int64]$env:MERIDIAN_FROM).LocalDateTime.AddDays(-2).ToString('g')
  $past=[DateTimeOffset]::FromUnixTimeMilliseconds([int64]$env:MERIDIAN_TO).LocalDateTime.AddDays(2).ToString('g')
  $hits=$items.Restrict("[Start] < '$past' AND [End] > '$first'")
  $list=[Collections.Generic.List[object]]::new()
  $entry=$hits.GetFirst()
  $i=0
  while ($null -ne $entry) {
    if (++$i -gt 16000) { throw 'size' }
    try {
      if ($entry.Class -eq 26 -and $entry.MeetingStatus -notin @(5,7)) {
        $begin=[datetime]::SpecifyKind($entry.StartUTC,[DateTimeKind]::Utc)
        $end=[datetime]::SpecifyKind($entry.EndUTC,[DateTimeKind]::Utc)
        $name='Busy'
        if ($entry.Sensitivity -eq 0) { $name=[string]$entry.Subject }
        $obj=@{
          title=$name
          start=([DateTimeOffset]$begin).ToUnixTimeMilliseconds()
          end=([DateTimeOffset]$end).ToUnixTimeMilliseconds()
          allDay=[bool]$entry.AllDayEvent
        }
        if ($obj.allDay) {
          $obj.dayStart=$entry.Start.ToString('yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture)
          $obj.dayEnd=$entry.End.ToString('yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture)
        }
        $list.Add($obj)
      }
    } finally { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($entry) }
    $entry=$hits.GetNext()
  }
  [Console]::Write((ConvertTo-Json -Compress -Depth 4 -InputObject @{status='ready';events=$list.ToArray()}))
} catch {
  if ($_.Exception.HResult -eq -2147024891) { [Console]::Write('{"status":"denied","events":[]}') }
  else { [Console]::Write('{"status":"error","events":[]}') }
}
`;
const launch=prelude+String.raw`
try {
  if ($env:MERIDIAN_ACTION -eq 'privacy') {
    Start-Process -FilePath 'ms-settings:privacy-calendar'
  } elseif ($env:MERIDIAN_ACTION -eq 'link') {
    Start-Process -FilePath $env:MERIDIAN_CALDIR
  } elseif ($env:MERIDIAN_ACTION -eq 'app') {
    $opened=$false
    foreach($key in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\OUTLOOK.EXE','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\OUTLOOK.EXE')) {
      if (Test-Path -LiteralPath $key) {
        $exe=(Get-Item -LiteralPath $key).GetValue('')
        if ($exe -and (Test-Path -LiteralPath $exe -PathType Leaf)) {
          Start-Process -FilePath $exe -ArgumentList '/select','outlook:calendar'
          $opened=$true
          break
        }
      }
    }
    if (!$opened) {
      $app=Get-StartApps -ErrorAction SilentlyContinue | Where-Object { $_.AppID -match '^Microsoft\.OutlookForWindows_[A-Za-z0-9]+![A-Za-z0-9.]+$' } | Select-Object -First 1
      if ($app) { Start-Process -FilePath "$env:SystemRoot\explorer.exe" -ArgumentList ("shell:AppsFolder\"+$app.AppID) }
      else { Start-Process -FilePath $env:MERIDIAN_CALDIR }
    }
  } else { exit 1 }
  [Console]::Write('ok')
} catch { exit 1 }
`;
function run(script,env){
  if(process.platform!=='win32'||!process.env.SystemRoot)return Promise.resolve('');
  const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  return new Promise(resolve=>execFile(exe,['-NoLogo','-NoProfile','-NonInteractive','-STA','-Command',script],
    {windowsHide:true,env:{...process.env,...env},timeout:15000,maxBuffer:16*1024*1024,encoding:'utf8'},
    (err,out)=>resolve(err?'':out.trim())));
}
async function list(from,to){
  try{
    const reply=JSON.parse(await run(query,{MERIDIAN_FROM:String(from),MERIDIAN_TO:String(to)}));
    if(reply.status==='denied')return {status:'denied',events:[]};
    if(reply.status==='ready'&&Array.isArray(reply.events))return reply;
  }catch{}
  return {status:'error',events:[]};
}
async function open(what,folder){
  return (await run(launch,{MERIDIAN_ACTION:what,MERIDIAN_CALDIR:folder}))==='ok';
}
module.exports={open,list};
