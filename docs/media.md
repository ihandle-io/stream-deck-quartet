# Music controls on the skyline

Tap a city on Meridian to open its clock. The five middle keys on the bottom row control playback on the computer running Stream Deck. The city sets the clock’s time zone. It does not select a playback device.

| Key | What it does |
| --- | --- |
| Waveform | Show or hide player, track and artist information. Opening the panel asks for current status without starting or pausing playback. |
| Previous | Ask the current player for the previous track. Some players restart the current track first. |
| Play/pause | Toggle playback. The play icon is also the initial icon before a player reports its state. |
| Next | Ask for the next track. |
| Repeat | Cycle Off → All → One → Off where the player supports these modes. |

Using a transport key also shows the information panel. Operate a clock dial to return to the clock controls. Use Back or a non-media skyline key to leave the clock.

## Apple silicon Mac

Start playback in Spotify or Apple Music first. Meridian checks for running apps and uses AppleScript to communicate with one of them. On macOS 14.2 or later it prefers an app with an active audio output. If both match, the frontmost app wins, followed by the previous selection, then Spotify. Bring the desired player forward if the wrong app is selected.

- On first use, macOS may ask for Automation permission for the selected app. If you see **Allow access**, review **System Settings → Privacy & Security → Automation**. The helper has no command to open or activate Music or Spotify.
- Music supports all three repeat settings. Spotify’s Mac scripting interface reports a single repeating switch. **All** indicates that switch is on. Use Spotify itself to choose repeat-one. Some playback contexts disable repeat.
- With neither of those apps open, a running audio output on macOS 14.2 or later can enable a standard media-key fallback. macOS may ask for Accessibility permission to post these keys. The system decides which player receives them. This route does not supply track details, repeat controls or confirmation. A paused third-party player may need to be resumed in its own window first.

## Windows 11

Meridian asks Windows for its [current system media session](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessionmanager.getcurrentsession). This can be a browser tab or a desktop app. Start playback in the intended app if the wrong one is selected. The player decides which [transport controls](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessionplaybackcontrols) and metadata are available.

When no media session is exposed, Previous, Play/pause and Next can send a Windows media key. The **Media key** notice means the keystroke was sent. It does not confirm that a player responded. A session that rejects a command does not receive a second keystroke. **No repeat** means the current player does not expose a usable repeat setting.

## Privacy and verification

Opening the clock alone does not query a player. After you request information or use a media key, the helper reads the app name, playback state, repeat mode, current title and artist when available. The bridge polls a responding player about every 2.25 seconds. Leaving the last open clock stops the bridge and clears its snapshot. Anyone who can see your Deck can see the displayed titles. Neither helper records sound, writes a listening history, sends metadata online or logs titles. The waveform is an animation driven by playback state.

Run `node tests/media-player.cjs` from the project root to check both platform adapters with synthetic replies. The tests do not start a player, send keys or request permissions. The helpers were compiled on an Apple silicon Mac. Real playback and OS permission prompts still need verification on each target system.

## Rebuild the optional native helpers

The binaries are bundled. Rebuilding the Mac helper uses the Apple silicon SDK and an ad hoc signature. A rebuild may require granting Automation permission again.

```sh
out=plugins/com.danieltostes.meridian.sdPlugin/media-mac-player
xcrun swiftc -O -target arm64-apple-macosx14.0 native/mac/media-mac-player.swift -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker native/mac/media-mac-Info.plist -o "$out"
codesign -f -s - --identifier com.danieltostes.meridian.media "$out"
codesign --verify --strict "$out"
```

For Windows, use Roslyn with .NET Framework 4.8 targeting assemblies. Extract [Microsoft.Windows.SDK.Contracts 10.0.19041.2](https://www.nuget.org/packages/Microsoft.Windows.SDK.Contracts/10.0.19041.2) for its two build-time Windows metadata references. In a Visual Studio Developer Command Prompt, set SDKREF to that package’s extracted `ref\netstandard2.0` directory. No NuGet packages or PowerShell installation are required at runtime.

```bat
set "REF=%ProgramFiles(x86)%\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8"
csc -noconfig -nostdlib -target:exe -platform:anycpu -deterministic+ -optimize+ -langversion:5 -r:"%REF%\mscorlib.dll" -r:"%REF%\System.dll" -r:"%REF%\System.Core.dll" -r:"%REF%\System.Web.Extensions.dll" -r:"%REF%\Facades\System.Runtime.dll" -r:"%REF%\Facades\System.Runtime.InteropServices.WindowsRuntime.dll" -r:"%SDKREF%\Windows.Foundation.FoundationContract.winmd" -r:"%SDKREF%\Windows.Foundation.UniversalApiContract.winmd" -out:"plugins\com.danieltostes.meridian.sdPlugin\media-win-player.exe" "native\windows\media-win-player.cs"
```
