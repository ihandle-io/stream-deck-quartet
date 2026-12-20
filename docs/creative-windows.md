# Afterglow, Atlas and Prism on Windows

Use the Windows packages on a 64-bit Windows PC with .NET Framework 4.8 or 4.8.1. The desktop helpers ship precompiled. They run as the current user without PowerShell, elevation, or execution policy changes.

## Afterglow

Press a sky key or Play to hear the instrument through the default Windows playback device. Turn the sixth dial for output level and press to mute. The audio helper uses WinMM and closes after an idle period. It synthesizes the five instruments locally. No microphone is used.

Press the second dial to record. Press again to finish. The helper also finishes at one minute. Recordings use 48 kHz, stereo, 16-bit PCM in `%USERPROFILE%\Music\Afterglow`. Explorer selects the new file when a take is saved from the deck.

Press the fifth dial to open or close Stage. Turn it to adjust the intensity of the light effects. Stage runs the same local HTML, city artwork and animation as the Mac version. It receives music events through the plugin pipe. F11 toggles full screen and Escape closes the window.

Stage requires the x64 Microsoft Edge WebView2 Runtime. Microsoft [includes the Evergreen runtime with Windows 11](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution#evergreen-runtime-distribution). If Stage reports **Unavailable**, check for the [official Evergreen runtime](https://developer.microsoft.com/microsoft-edge/webview2/) before retrying. Audio, recording, and the deck controls work independently of Stage. `%LOCALAPPDATA%\Afterglow` holds studio settings, a status log, and WebView2 profile data.

## Atlas

The globe, cities, routes and solar calculations run locally. ISS mode refreshes orbital elements from CelesTrak or SatNOGS. The last usable data and a status log live in `%LOCALAPPDATA%\AtlasDeck`. Predictions expire after 72 hours without fresh orbital data. Hold the first dial to open the selected coordinates in [Google Maps](https://developers.google.com/maps/documentation/urls/get-started#search-action) in the default browser. This sends the selected point to Google.

## Prism

Press the first dial for a resizable live preview. Double-click or press F11 for full screen. Escape closes it. Tap Save for PNG and SVG or hold for a looping GIF. Explorer reveals the export in `%USERPROFILE%\Pictures\Prism`. The plugin leaves the Windows desktop background unchanged. The gallery and a status log live in `%LOCALAPPDATA%\PrismDeck`.

The export folders above are literal paths under the user profile. They can differ from redirected OneDrive Music and Pictures folders.

## Source and verification

Run these commands from the source directory with Node 24. They use synthetic inputs and temporary files. They do not play sound, launch a preview, or use a physical Stream Deck.

```sh
node tests/creative.cjs
node tests/creative-audio.cjs
```

The first test simulates both platform branches and checks the actual scene files, globe tiles, rendered proofs and exports. The second runs the local audio executable offline. On an Apple silicon Mac, pass the path to a .NET 8 host as the last argument to also run the Windows executable's managed WAV renderer and compare the PCM samples. Windows live playback, WebView2 and desktop interaction still need a Windows device for an end-to-end check.

To rebuild from source, obtain the [.NET SDK](https://dotnet.microsoft.com/download/dotnet/8.0), extract the [Framework 4.8 reference assemblies](https://www.nuget.org/packages/Microsoft.NETFramework.ReferenceAssemblies.net48/1.0.3) and [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3537.50), then supply paths in this order.

```sh
node native/windows/creative/build.cjs /path/to/dotnet /path/to/sdk/8.0.428/Roslyn/bincore/csc.dll /path/to/net48/build/.NETFramework/v4.8 /path/to/webview2
```

The build copies Microsoft's WebView2 Core, WinForms and x64 loader DLLs into the Afterglow plugin with the matching license and third-party notice. The Evergreen runtime remains a system dependency.
