[CmdletBinding(SupportsShouldProcess)]
param([switch]$UseManagedSnapshot)

$ErrorActionPreference = 'Stop'
$taskName = 'Meridian Market Updates'
$root = Join-Path $env:APPDATA 'Meridian'
$settingsFile = Join-Path $root 'settings.json'
$marketFile = Join-Path $root 'markets.json'
$launcher = Join-Path $root 'launch-market-updates.vbs'
$nodeRoot = Join-Path $env:APPDATA 'Elgato\StreamDeck\NodeJS'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name

foreach ($name in 'update-markets.cjs', 'launch-market-updates.vbs') {
    if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $name) -PathType Leaf)) {
        throw "Missing $name beside the setup script."
    }
}
$nodes = Get-ChildItem -LiteralPath $nodeRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' -and [version]$_.Name -ge [version]'24.0.0' -and
        (Test-Path -LiteralPath (Join-Path $_.FullName 'node.exe') -PathType Leaf) }
if (-not $nodes) { throw 'Install Stream Deck and the Meridian plugin first so the Node 24 runtime is available.' }

$settings = [PSCustomObject]@{}
if (Test-Path -LiteralPath $settingsFile) {
    $file = Get-Item -LiteralPath $settingsFile
    if ($file.PSIsContainer -or $file.Length -gt 16384) { throw 'Existing Meridian settings file is invalid.' }
    $settings = Get-Content -LiteralPath $settingsFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($settings -isnot [PSCustomObject]) { throw 'Existing Meridian settings must contain a JSON object.' }
}
$selected = $settings.marketFile
$sameFile = $selected -is [string] -and [IO.Path]::IsPathRooted($selected) -and
    [IO.Path]::GetFullPath($selected) -eq $marketFile
if ($selected -and -not $sameFile -and -not $UseManagedSnapshot) {
    throw 'Meridian already has another quote file selected. Re-run with -UseManagedSnapshot to switch to the managed local feed.'
}

$exe = Join-Path $env:WINDIR 'System32\wscript.exe'
$arguments = '//B //NoLogo "'+$launcher+'"'
$existingTask = Get-ScheduledTask -TaskName $taskName -TaskPath '\' -ErrorAction SilentlyContinue
if ($existingTask -and ($existingTask.Actions.Count -ne 1 -or
    $existingTask.Actions[0].Execute -ne $exe -or $existingTask.Actions[0].Arguments -ne $arguments)) {
    throw 'A task with this name uses another command. Review it in Task Scheduler before continuing.'
}

if (-not $PSCmdlet.ShouldProcess($root, 'Install the local quote updater and schedule 10-minute updates')) { return }

if ($existingTask -and $existingTask.State -eq 'Running') {
    $deadline = (Get-Date).AddSeconds(60)
    do {
        Start-Sleep -Seconds 1
        $existingTask = Get-ScheduledTask -TaskName $taskName -TaskPath '\'
    } while ($existingTask.State -eq 'Running' -and (Get-Date) -lt $deadline)
    if ($existingTask.State -eq 'Running') { throw 'A market refresh is still running. Run setup again after it finishes.' }
}

New-Item -ItemType Directory -Path $root -Force | Out-Null
foreach ($name in 'update-markets.cjs', 'launch-market-updates.vbs') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination (Join-Path $root $name) -Force
}

if ($settings.PSObject.Properties['marketFile']) { $settings.marketFile = $marketFile }
else { $settings | Add-Member -NotePropertyName marketFile -NotePropertyValue $marketFile }
$temp = Join-Path $root ('settings-' + [guid]::NewGuid().ToString('N') + '.tmp')
$backup = $temp + '.bak'
try {
    $json = $settings | ConvertTo-Json -Depth 20
    [IO.File]::WriteAllText($temp, $json + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    if (Test-Path -LiteralPath $settingsFile) {
        [IO.File]::Replace($temp, $settingsFile, $backup)
        Remove-Item -LiteralPath $backup
    }
    else { [IO.File]::Move($temp, $settingsFile) }
} finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
}

$action = New-ScheduledTaskAction -Execute $exe -Argument $arguments
$repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
$logon = New-ScheduledTaskTrigger -AtLogOn -User $identity
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$taskSettings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 4) `
    -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $taskName -TaskPath '\' -Action $action -Trigger @($repeat, $logon) `
    -Principal $principal -Settings $taskSettings -Description 'Refreshes the local Meridian market snapshot.' -Force | Out-Null
Start-ScheduledTask -TaskName $taskName -TaskPath '\'
Write-Host 'Market updates are enabled for this Windows user. Restart Stream Deck to load the quote file.'
