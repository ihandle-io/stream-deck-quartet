# Meridian on Windows

## App shortcuts

**ChatGPT** opens the installed app when it can be found, with chatgpt.com as a fallback. **Code** opens Visual Studio Code. **Call** opens OBSBOT Center. **Notes** opens Notepad. **Desktop** shows or restores the desktop. **Awake** keeps the display and PC awake for up to an hour. A second press cancels it. Closing Stream Deck ends the session.

For a custom target, create the folder `%APPDATA%\Meridian\Apps` in Explorer and put a Windows shortcut to the app there. Use one of the following names, including the hidden .lnk extension. These shortcuts are launched only by pressing the corresponding key.

| Key | Shortcut filename |
| --- | --- |
| Code | code.lnk |
| Call | call.lnk |
| ChatGPT | gpt.lnk |
| Notes | notes.lnk |
| PC in the weather view | weather.lnk |

**DND** opens notification settings. It looks for a single visible Do Not Disturb switch in English, German or Portuguese, then checks the result. It leaves the page open if it cannot identify the switch. The displayed result is temporary. It does not start a timed Windows Focus session.

## Assistant controls

The center key opens the assistant page. Press it again to return. Desktop controls depend on the installed app version and accessible control names. They do not operate inside a browser. Use the intended desktop app in the foreground.

- **New chat**, **Dictate** and **Stop** look for matching buttons. Dictate and Stop only act in a foreground ChatGPT or Codex window. An alert means the helper could not make a safe match.
- **Recap** is for a conversation you already have open. It tries to append to one identifiable editable composer. It sends nothing. If the editor does not support direct insertion, hold the key to copy the prompt, then paste with Ctrl+V. A hold deliberately replaces the clipboard.
- **Model**, **Effort** and **Speed** look for the matching controls in the desktop app. The helper can advance a clearly selected option. If it only opens the picker, choose an option there. These controls are best effort and depend on the app’s current English interface.
- **Usage** reads the signed-in Codex CLI’s rate-limit windows. Press to cycle views. Hold for an update. A missing reading can mean the CLI is unavailable or not signed in. If the desktop app and CLI are separate installations, set the Windows user variable `MERIDIAN_CODEX_EXE` to the full path of a trusted command-line `codex.exe`. Restart Stream Deck after changing a variable. Do not select the desktop GUI executable.

## What to verify on a PC

1. Import all four plugins and the single profile. Check the center and bottom-right navigation keys, then reconnect the Deck and check them again.
2. Check both default audio devices in Windows. Turn each dial while the corresponding app is playing sound. Verify mute against Windows before using it in a call.
3. Test Date with a known event and compare the same event in the three city time zones. For classic Outlook, keep Outlook open.
4. Check a running game's actual FPS feed and temperature provider if available. Compare CPU, GPU and memory with Task Manager.
5. Test assistant buttons in a disposable conversation. Confirm that Recap leaves a draft unsent.
6. Play a note and save a short take in Afterglow. Open Stage, animate the Atlas map and save a print from Prism.

Status logs are in `%LOCALAPPDATA%\Meridian\Logs`. The plugin does not log event titles or draft contents. Do not share calendar exports when reporting a problem.
