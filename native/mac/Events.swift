// Build from work/calendar. The usage string is part of the signed Mach-O.
// xcrun swiftc -O -parse-as-library -target arm64-apple-macosx14.0 Events.swift -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker Info.plist -o ../build/com.danieltostes.meridian.sdPlugin/Events
// codesign --force --sign - --identifier com.danieltostes.meridian.events ../build/com.danieltostes.meridian.sdPlugin/Events
import Foundation
import CoreGraphics
import EventKit

private struct Event: Encodable {
    let start, end: Int64
    let title: String
    let allDay: Bool
    let color: String
    let dayStart, dayEnd: String?
}
private struct Reply: Encodable {
    let status: String
    var events: [Event]? = nil
}

private func status() -> String {
    switch EKEventStore.authorizationStatus(for: .event) {
    case .notDetermined: return "ask"
    case .fullAccess: return "ready"
    case .denied, .writeOnly: return "denied"
    case .restricted: return "restricted"
    @unknown default: return "error"
    }
}

private func rgb(_ color: CGColor?) -> String {
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
          let c = color?.converted(to: space, intent: .defaultIntent, options: nil)?.components,
          c.count >= 3 else { return "#5199E9" }
    return "#" + c.prefix(3).map { String(format: "%02X", Int((min(1, max(0, $0)) * 255).rounded())) }.joined()
}

private func milliseconds(_ date: Date) -> Int64 {
    Int64((date.timeIntervalSince1970 * 1000).rounded())
}

private struct Window {
    let from, until: Date
    var source = Calendar(identifier: .gregorian)
    var target = Calendar(identifier: .gregorian)
    init?(_ lo: Int64, _ hi: Int64, _ tz: String, local: TimeZone = .current) {
        guard lo >= -62135596800000, hi <= 253402300800000, lo < hi,
              hi - lo <= 400 * 86_400_000, let zone = TimeZone(identifier: tz) else { return nil }
        from = Date(timeIntervalSince1970: Double(lo) / 1000)
        until = Date(timeIntervalSince1970: Double(hi) / 1000)
        source.timeZone = local
        target.timeZone = zone
    }

    // EventKit supplies floating all-day boundaries in the Mac's default zone.
    // Rebuild the civil dates in the chosen zone. A calendar day can be 23 or 25 hours.
    func floating(_ d: Date) -> (Date,String)? {
        var c = source.dateComponents([.year, .month, .day], from: d)
        c.hour = 12
        guard let noon = target.date(from: c), let y = c.year, let m = c.month, let day = c.day else { return nil }
        return (target.startOfDay(for: noon), String(format: "%04d-%02d-%02d", y, m, day))
    }

    func range(_ begin: Date, _ finish: Date, _ all: Bool) -> (Date,Date,String?,String?)? {
        var a = begin, b = finish
        var start, end: String?
        if all {
            var limit = source.startOfDay(for: finish)
            if limit < finish || limit <= source.startOfDay(for: begin) {
                guard let next = source.date(byAdding: .day, value: 1, to: limit) else { return nil }
                limit = next
            }
            guard let first = floating(begin), let last = floating(limit) else { return nil }
            (a, start) = first
            (b, end) = last
        }
        guard a < until, b >= a, b > from || (a == b && a == from) else { return nil }
        return (a, b, start, end)
    }

    // A nil calendars filter includes all EventKit sources. EventKit expands
    // recurrences, including individual edits, for the supplied date interval.
    func read() -> Reply {
        let permission = status()
        guard permission == "ready" else { return Reply(status: permission, events: []) }
        let store = EKEventStore()
        let margin: TimeInterval = 2 * 86400
        let query = store.predicateForEvents(withStart: from.addingTimeInterval(-margin),
                                            end: until.addingTimeInterval(margin), calendars: nil)
        var rows: [Event] = []
        for e in store.events(matching: query) {
            guard e.status != .canceled,
                  e.attendees?.contains(where: { $0.isCurrentUser && $0.participantStatus == .declined }) != true,
                  let a = e.startDate, let b = e.endDate,
                  let (first,last,ds,de) = range(a,b,e.isAllDay) else { continue }
            rows.append(Event(start: milliseconds(first), end: milliseconds(last),
                              title: e.title ?? "", allDay: e.isAllDay, color: rgb(e.calendar?.cgColor),
                              dayStart: ds, dayEnd: de))
        }
        rows.sort { ($0.start,$0.end,$0.title) < ($1.start,$1.end,$1.title) }
        let final = status()
        return Reply(status: final, events: final == "ready" ? rows : [])
    }
}

@main private struct Events {
    static func run(_ args: [String]) async -> Reply {
        if args == ["--status"] { return Reply(status: status()) }
        if args == ["--request"] {
            let current = status()
            guard current == "ask" else { return Reply(status: current) }
            let store = EKEventStore()
            do { _ = try await store.requestFullAccessToEvents() }
            catch { let s = status(); return Reply(status: s == "ask" ? "error" : s) }
            return Reply(status: status())
        }
        if args.first == "--list" {
            guard args.count == 4, let lo = Int64(args[1]), let hi = Int64(args[2]),
                  let w = Window(lo,hi,args[3]) else { return Reply(status: "error", events: []) }
            return w.read()
        }
        if args == ["--self-test"] {
            // No EventKit access. The same floating date in Kiritimati and New York.
            let iso = ISO8601DateFormatter()
            func dt(_ s: String) -> Date { iso.date(from:s)! }
            let lo = dt("2026-03-08T05:00:00Z"), hi = dt("2026-03-09T04:00:00Z")
            let w = Window(milliseconds(lo),milliseconds(hi),"America/New_York",
                           local: TimeZone(identifier:"Pacific/Kiritimati")!)!
            let item = w.range(dt("2026-03-07T10:00:00Z"),dt("2026-03-08T10:00:00Z"),true)
            let ok = item?.0 == lo && item?.1 == hi && item?.2 == "2026-03-08" && item?.3 == "2026-03-09"
                && w.range(lo,hi,false)?.0 == lo && w.range(hi,hi,false) == nil
                && w.range(lo.addingTimeInterval(-30),lo,false) == nil
                && Window(0,401*86400000,"UTC") == nil && Window(0,1,"Invalid/Zone") == nil
            return Reply(status: ok ? "ready" : "error")
        }
        return Reply(status: "error")
    }
    static func main() async {
        let answer = await run(Array(CommandLine.arguments.dropFirst()))
        guard let data = try? JSONEncoder().encode(answer) else { print("{\"status\":\"error\"}"); return }
        print(String(decoding: data, as: UTF8.self))
    }
}
