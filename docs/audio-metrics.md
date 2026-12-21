# Meridian audio and performance on Windows

The Windows helpers use the .NET Framework 4.8 runtime, included on current Windows 11 installations. Stream Deck starts them when the relevant controls are visible. They run in your signed-in Windows session. No new audio driver, administrator access, Windows service, PowerShell configuration or account connection is required. The supplied helpers are unsigned.

## Mixer

These controls apply on Meridian’s Home page. While another view owns the strip, its own dial controls apply.

| Dial | Windows target |
| --- | --- |
| Mic | Default multimedia capture endpoint, including its endpoint mute switch |
| Output | Default multimedia playback endpoint |
| Active app or App mix | Sessions on that playback device matching the foreground executable or pinned app |
| Slack | Slack desktop sessions under slack.exe |
| Chrome | Google Chrome sessions under chrome.exe, across tabs and profiles |

Turning moves the scalar level by three percentage points per detent. Pressing toggles mute. The bridge checks actual levels after each change and polls for outside changes about once a second. If a level is unavailable, the dial does nothing. Microphone mute affects the selected Windows endpoint. A meeting app may have its own mute state or use a different input.

The three application dials use shared-mode audio sessions on the default playback device. Play something in an app to create its session. An exclusive stream, a protected or multi-process session, or a program routed to another device may be unavailable. A web version of Slack playing in Chrome belongs to Chrome. App mix can overlap another dial.

For multiple matching sessions, the displayed level is the highest scalar and the mute indicator means every matched session is muted. Rotation moves each matching session by the same increment, subject to the 0–100% limits. Pressing mutes the group or restores audio if all sessions are muted. The bridge never falls back to changing master volume when an app has no matching session.

To pin dial three, set the optional Windows user environment variable `MERIDIAN_MIX_PROCESS` to an executable name such as `Spotify.exe`, then fully quit and restart Stream Deck. Use the process name without its folder. Remove the variable and restart to follow the foreground window again. The helper uses process names locally to match audio sessions. It only returns channel IDs, percentages and mute flags to Meridian.

Microsoft documents the [endpoint volume controls](https://learn.microsoft.com/en-us/windows/win32/api/endpointvolume/nn-endpointvolume-iaudioendpointvolume), [session enumeration](https://learn.microsoft.com/en-us/windows/win32/api/audiopolicy/nn-audiopolicy-iaudiosessionmanager2) and [per-session volume controls](https://learn.microsoft.com/en-us/windows/win32/api/audioclient/nn-audioclient-isimpleaudiovolume).

## Performance readings

The sampler sends one JSON line per second. Unavailable readings are null and appear as a dash.

- CPU comes from the busy share of elapsed [Windows processor times](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getsystemtimes). On machines with more than 64 logical processors, Windows can restrict this call to the current processor group.
- RAM uses total physical memory less available physical memory from [GlobalMemoryStatusEx](https://learn.microsoft.com/en-us/windows/win32/api/sysinfoapi/nf-sysinfoapi-globalmemorystatusex). The capacity and used-memory values divide bytes by 1,073,741,824.
- Network throughput counts received and transmitted bytes on active Ethernet and Wi-Fi adapters in decimal Mbps. A virtual adapter exposed as Ethernet can count the same traffic twice.
- GPU reports the busiest engine from the Windows GPU Engine utilization counters, summing processes per engine across available adapters. This follows the [busiest-engine approach described by Microsoft](https://devblogs.microsoft.com/directx/gpus-in-the-task-manager/). Drivers or counter sets without those readings leave the tile blank.
- Battery and AC connection status use [GetSystemPowerStatus](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getsystempowerstatus). Desktops without a reported battery show no battery percentage.
- Temperatures are optional. Meridian first uses local WMI sensors from Libre Hardware Monitor or Open Hardware Monitor. It can also read CPU temperature from an installed MSI Center SDK and GPU temperature from the NVIDIA driver's `nvidia-smi` utility. Meridian requests MSI's existing hardware monitoring mode if its sample is stale, so MSI Center can stay closed or minimized. No additional sensor driver is installed. Generic thermal zones are excluded. MSI's sensor interface is version-dependent and was tested on an AMD Ryzen 9 9950X3D with MSI Center SDK 3.2026.1118.01.

## Optional application FPS

If you already record a [PresentMon CSV](https://github.com/GameTechDev/PresentMon/blob/main/README-ConsoleApplication.md), set the user variable `MERIDIAN_PRESENTMON_CSV` to its full path on a fixed local drive, for example `C:\Captures\game.csv`. Optionally set `MERIDIAN_PRESENTMON_APP` to the exact Application column value, such as `game.exe`. Restart Stream Deck after changing variables.

The helper tails newly appended rows. It expects Application, ProcessID, SwapChainAddress and either MsBetweenPresents or FrameTime in milliseconds. Header names are matched case-insensitively. Once per second it selects the busiest matching process and swap chain by frame count and divides 1,000 by its mean frame interval. This measures the recorded application cadence. It can differ from displayed frame rate. Missing, stale or incompatible data produces a dash.

### Automatic game capture (optional)

The Windows ZIP includes `Watch-MeridianFps.exe`. It is a separate, unsigned utility that starts the separately installed PresentMon console executable for games in Steam libraries, common launcher directories or paths you configure. It keeps the selected game under observation when you Alt-Tab, switches to another recognized foreground game, and stops capturing when the game closes. A game that stops rendering in the background may have no frame data. The utility relays PresentMon's CSV standard output to a shared local file for live readings.

1. Download `PresentMon-2.6.1-x64.exe` from the [official PresentMon releases](https://github.com/GameTechDev/PresentMon/releases). PresentMon is a separate download.
2. Create `%LOCALAPPDATA%\Meridian\PresentMon` and copy both executables into it. You may optionally put one game installation directory per line in `game-directories.txt` in that folder.
3. Set the user environment variable `MERIDIAN_PRESENTMON_CSV` to the absolute path of `frames.csv` in that folder. Remove any fixed `MERIDIAN_PRESENTMON_APP` filter if you want the watcher to follow different games. Completely restart Stream Deck after changing environment variables.
4. Start `Watch-MeridianFps.exe`. For automatic startup, create a shortcut to it in `shell:startup`. If PresentMon cannot access tracing, follow its instructions for granting your Windows account tracing access, then sign in again. The watcher does not install drivers or change permissions.

To stop the watcher, end its process in Task Manager and remove its Startup shortcut if you created one. `frames.csv` contains local application names, process IDs and frame intervals. It is refreshed for each recording and may remain on disk after capture ends.

## Verification and rebuilding

From the package root, run `node tests/win-audio-metrics.cjs` with Node 24 for the offline mock and binary checks. On Windows, adding `--windows-read-only` also polls the native mixer and system counters without changing levels. The macOS build verified compilation and the offline tests. Live Windows hardware behavior needs Windows verification.

The source is in `native/windows/win-audio.cs`, `native/windows/win-metrics.cs` and `native/windows/Watch-MeridianFps.cs`. To rebuild in a Visual Studio Developer Command Prompt with the .NET Framework 4.8 targeting pack and Roslyn available, use these commands from the package root.

```bat
set "OUT=plugins\com.danieltostes.meridian.sdPlugin"
set "REF=%ProgramFiles(x86)%\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8"
for %N in (audio metrics) do csc -noconfig -nostdlib -target:exe -platform:anycpu -deterministic+ -optimize+ -langversion:5 -r:"%REF%\mscorlib.dll" -r:"%REF%\System.dll" -r:"%REF%\System.Core.dll" -r:"%REF%\System.Management.dll" -r:"%REF%\System.Web.Extensions.dll" -out:"%OUT%\win-%N.exe" "native\windows\win-%N.cs"
csc -noconfig -nostdlib -target:winexe -platform:anycpu -deterministic+ -optimize+ -langversion:5 -r:"%REF%\mscorlib.dll" -r:"%REF%\System.dll" -r:"%REF%\System.Core.dll" -out:"%OUT%\windows\Watch-MeridianFps.exe" "native\windows\Watch-MeridianFps.cs"
```
