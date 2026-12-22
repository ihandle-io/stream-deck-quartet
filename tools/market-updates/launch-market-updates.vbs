' Start the local Meridian quote updater without a recurring console window.
' Use the newest installed Stream Deck Node runtime, including after app updates.
Option Explicit
Dim shell, fso, root, nodeRoot, candidate, versionParts, score, bestScore, executable, updater
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = shell.ExpandEnvironmentStrings("%APPDATA%")
nodeRoot = fso.BuildPath(root, "Elgato\StreamDeck\NodeJS")
updater = fso.BuildPath(root, "Meridian\update-markets.cjs")
bestScore = -1
executable = ""
If Not fso.FolderExists(nodeRoot) Then WScript.Quit 2
If Not fso.FileExists(updater) Then WScript.Quit 2
For Each candidate In fso.GetFolder(nodeRoot).SubFolders
    versionParts = Split(candidate.Name, ".")
    If UBound(versionParts) = 2 Then
        If IsNumeric(versionParts(0)) And IsNumeric(versionParts(1)) And IsNumeric(versionParts(2)) Then
            score = CDbl(versionParts(0)) * 1000000 + CDbl(versionParts(1)) * 1000 + CDbl(versionParts(2))
            If CDbl(versionParts(0)) >= 24 And score > bestScore And fso.FileExists(fso.BuildPath(candidate.Path, "node.exe")) Then
                bestScore = score
                executable = fso.BuildPath(candidate.Path, "node.exe")
            End If
        End If
    End If
Next
If executable = "" Then WScript.Quit 2
WScript.Quit shell.Run("""" & executable & """ """ & updater & """", 0, True)
