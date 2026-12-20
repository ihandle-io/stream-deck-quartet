import AppKit
import ApplicationServices
import CoreAudio

struct Snapshot: Encodable {
    var player = ""
    var playing: Bool?
    var repeatMode: String?
    var title = ""
    var artist = ""
    var notice: String?
    enum CodingKeys: String, CodingKey {
        case player, playing, title, artist, notice
        case repeatMode = "repeat"
    }
}
struct Player {
    let name: String
    let id: String
    let app: NSRunningApplication
}

// Core Audio exposes which processes are playing output. No audio is captured.
func outputProcesses() -> Set<pid_t> {
    guard #available(macOS 14.2, *) else { return [] }
    func address(_ key: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: key, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    }
    let system = AudioObjectID(kAudioObjectSystemObject)
    var property = address(kAudioHardwarePropertyProcessObjectList)
    var length: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(system, &property, 0, nil, &length) == noErr, length > 0 else { return [] }
    var list = [AudioObjectID](repeating: 0, count: Int(length) / MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(system, &property, 0, nil, &length, &list) == noErr else { return [] }
    var output = Set<pid_t>()
    for item in list where item != 0 {
        var value: UInt32 = 0, bytes: UInt32 = 4
        property = address(kAudioProcessPropertyIsRunningOutput)
        guard AudioObjectGetPropertyData(item, &property, 0, nil, &bytes, &value) == noErr, value == 1 else { continue }
        property = address(kAudioProcessPropertyPID)
        var pid: pid_t = 0
        if AudioObjectGetPropertyData(item, &property, 0, nil, &bytes, &pid) == noErr, pid > 0 { output.insert(pid) }
    }
    return output
}

func mediaKey(_ action: String, eligible: Bool) -> Snapshot {
    if action == "info" || action == "status" { return Snapshot(notice: "No player") }
    guard action != "repeat" else { return Snapshot(notice: "No repeat") }
    guard eligible, let code = ["playpause":16, "next":17, "previous":18][action] else {
        return Snapshot(notice: "No player")
    }
    guard CGPreflightPostEventAccess() || CGRequestPostEventAccess() else { return Snapshot(notice: "Allow access") }
    let pair = [0xA,0xB].compactMap { state in
        NSEvent.otherEvent(with: .systemDefined, location: .zero, modifierFlags: NSEvent.ModifierFlags(rawValue: UInt(state << 8)),
                           timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: 0, context: nil,
                           subtype: 8, data1: (code << 16) | (state << 8), data2: -1)?.cgEvent
    }
    guard pair.count == 2 else { return Snapshot(notice: "Unavailable") }
    pair.forEach { $0.post(tap: .cghidEventTap) }
    return Snapshot(player: "System", notice: "Media key")
}

// Only fixed operations and bundle identifiers are interpolated into AppleScript.
// The application dictionary is used only when that application is already open.
func scriptText(id: String, action: String) -> String {
    let spotify = id == "com.spotify.client"
    let command: String
    switch action {
    case "previous": command = "previous track"
    case "next": command = "next track"
    case "playpause": command = "playpause"
    case "repeat":
        command = spotify ? """
        if repeating enabled then
            set repeating to not (get repeating)
        else
            set msg to "No repeat"
        end if
        """ : """
        if song repeat is off then
            set song repeat to all
        else if song repeat is all then
            set song repeat to one
        else
            set song repeat to off
        end if
        """
    default: command = "set msg to \"\""
    }
    let repeatRead = spotify ? """
    if repeating enabled then
        if repeating then
            set r to "all"
        else
            set r to "off"
        end if
    end if
    """ : """
    if song repeat is off then
        set r to "off"
    else if song repeat is one then
        set r to "one"
    else if song repeat is all then
        set r to "all"
    end if
    """
    return """
    set msg to ""
    set r to ""
    set songName to ""
    set songArtist to ""
    set playFlag to ""
    if application id "\(id)" is not running then return {"", "", "", "", "No player"}
    with timeout of 4 seconds
        tell application id "\(id)"
            try
                \(command)
            on error
                set msg to "Unsupported"
            end try
            try
                if player state is playing then
                    set playFlag to "yes"
                else if player state is paused or player state is stopped then
                    set playFlag to "no"
                end if
            end try
            try
                \(repeatRead)
            end try
            try
                set songName to name of current track as text
                set songArtist to artist of current track as text
            end try
        end tell
    end timeout
    return {playFlag, r, songName, songArtist, msg}
    """
}

func run(_ action: String, hint: String) -> Snapshot {
    let players = [("Spotify", "com.spotify.client"), ("Music", "com.apple.Music")].compactMap { name, id -> Player? in
        guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: id)
            .first(where: { !$0.isTerminated && $0.isFinishedLaunching }) else { return nil }
        return Player(name: name, id: id, app: app)
    }
    let outputs = outputProcesses()
    let sounding = players.filter { outputs.contains($0.app.processIdentifier) }
    let pool = sounding.isEmpty ? players : sounding
    guard let p = pool.first(where: { $0.app.isActive }) ?? pool.first(where: { $0.name == hint }) ?? pool.first else {
        // Avoid blindly sending Play when no output process is available.
        return mediaKey(action, eligible: !outputs.isEmpty || hint == "System")
    }
    let target = NSAppleEventDescriptor(processIdentifier: p.app.processIdentifier)
    guard let desc = target.aeDesc else {
        return Snapshot(notice: "No player")
    }
    let preflight = withExtendedLifetime(target) {
        AEDeterminePermissionToAutomateTarget(desc, typeWildCard, typeWildCard, action != "status")
    }
    if action == "status" && preflight != noErr { return Snapshot(notice: "Allow access") }
    if preflight == errAEEventNotPermitted { return Snapshot(notice: "Allow access") }
    guard !p.app.isTerminated, let script = NSAppleScript(source: scriptText(id: p.id, action: action)) else {
        return Snapshot(notice: "No player")
    }
    var errors: NSDictionary?
    let reply = script.executeAndReturnError(&errors)
    guard errors == nil, reply.numberOfItems == 5 else {
        let code = errors?[NSAppleScript.errorNumber] as? Int
        return Snapshot(notice: code == -1743 ? "Allow access" : "Unavailable")
    }
    func field(_ index: Int) -> String {
        let value = reply.atIndex(index)?.stringValue ?? ""
        return value == "missing value" ? "" : String(value.prefix(200))
    }
    if field(5) == "No player" { return Snapshot(notice: "No player") }
    return Snapshot(player: p.name, playing: ["yes":true, "no":false][field(1)],
                    repeatMode: field(2).isEmpty ? nil : field(2), title: field(3),
                    artist: field(4), notice: field(5).isEmpty ? nil : field(5))
}

let arguments = CommandLine.arguments
if arguments.count >= 2 && ["previous","next","playpause","repeat","status","info"].contains(arguments[1]) {
    let info = run(arguments[1], hint: arguments.count == 3 ? arguments[2] : "")
    if let data = try? JSONEncoder().encode(info) { print(String(decoding: data, as: UTF8.self)) }
}
