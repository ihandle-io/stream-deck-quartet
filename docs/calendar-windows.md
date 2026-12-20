# Meridian Calendar on Windows

By default all event titles appear as **Busy**. See [settings](settings.md) to opt in to titles. Private events retain the provider’s separate restrictions.

The quickest setup is to copy a calendar export into Meridian’s local folder. You can also opt in to reading the default calendar from a running copy of classic Outlook.

## Use a local calendar file

1. Open Meridian’s calendar on the Deck and press **Link events**. File Explorer opens `%APPDATA%\Meridian\calendar`. You can also paste that path into Explorer after the folder has been created.
2. Copy one or more UTF-8 `.ics` files directly into that folder. Extract ZIP files first. Meridian ignores subfolders, URLs, shortcuts and other file types.
3. Return to the Deck and press **Link events** again, reopen Calendar, or wait up to one minute while Calendar is visible. When Meridian has loaded your files, the button reads **Calendar**.

[Google Calendar’s export instructions](https://support.google.com/calendar/answer/37111?hl=en) cover single calendars and ZIP archives. For iCloud, choose the calendar in Calendar on your Mac and use **File → Export → Export**. Transfer the resulting ICS file to Windows. [Apple’s export guide](https://support.apple.com/guide/calendar/import-or-export-calendars-icl1023/mac) also explains the distinction between an individual calendar and an archive.

Exports are snapshots. Replace the old file with a fresh export to update it. Remove a file to stop showing it. The reader never edits the files, follows links in them, downloads attachments, signs in to an account or saves event contents to a separate cache. Anyone who can read the original export can read its contents. Keep the folder private.

## Optional live view from classic Outlook

1. Open **classic Outlook** on Windows with the profile you want to use.
2. In `%APPDATA%\Meridian\calendar`, create a plain UTF-8 file named `outlook.txt`. Its entire contents should be the word `enabled`. In File Explorer, enable file name extensions if needed to avoid creating `outlook.txt.txt`.
3. Reopen Calendar on the Deck. Keep Outlook running while using this source.

Remove `outlook.txt` or change the word to `disabled` to opt out. When enabled, Meridian reads the default calendar through the local Outlook object model using Windows PowerShell. It asks for the subject, timing, sensitivity and meeting status. Private or confidential items display as **Busy**. It does not create appointments or request message bodies, attendees or credentials. Outlook handles its own synchronization.

Classic Outlook and ICS files can be used together. Avoid adding an export of the same Outlook calendar twice. **New Outlook** users can use the ICS option. When the live option is enabled and Outlook is closed or unavailable, Meridian shows **Retry** instead of presenting a partial schedule as complete.

## Controls and troubleshooting

- **Calendar** opens the classic Outlook calendar when the registered desktop program is available. Otherwise Meridian tries the installed new Outlook app, then the import folder. The files are never imported into Outlook automatically.
- **No access** opens Windows [calendar privacy settings](https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings). Organizational policies, folder permissions and classic Outlook automation restrictions are separate controls. For a managed PC, local ICS files are the simplest option.
- **Retry** opens the local folder and checks again. Verify Outlook is running if enabled, and try a fresh export if a file is malformed. The reader accepts up to 64 ICS files, 16 MiB per file, 32 MiB total, and 16,000 events per source per query. Recurrence expansion has a 250,000-step limit and a 15-second worker timeout.
- Times with an explicit time zone follow that zone. A floating time uses the calendar’s default zone if supplied, otherwise the selected city. All-day events retain their dates when you switch cities. A timed event with no duration occupies a one-minute slot.
- Standard recurrence rules, individual exceptions, added or excluded dates, and rescheduled instances are supported. A series using a single range override for all future instances (`RANGE=THISANDFUTURE`) needs a fresh export with separate series or individual changes.

The local reader includes [ical.js 2.2.1](https://github.com/kewisch/ical.js/tree/v2.2.1), distributed unmodified as `win-cal-ical.cjs` with its [Mozilla Public License](https://www.mozilla.org/MPL/2.0/). The [original source package](https://registry.npmjs.org/ical.js/-/ical.js-2.2.1.tgz) includes the library source. Classic Outlook uses Microsoft’s [recurrence filtering](https://learn.microsoft.com/en-us/office/vba/api/outlook.items.includerecurrences) and [UTC appointment times](https://learn.microsoft.com/en-us/office/vba/api/outlook.appointmentitem.startutc).
