// Afterglow • stereo percussion and keys. No samples, files, or input devices.
// JSON lines via stdin. Offline: Synth --wav demo.wav 12 < score.jsonl
// Entries in an offline score use "at" in seconds, relative to the first frame.
import Foundation
import AVFoundation
import Darwin

private let fs = 48000.0
private let dt = 1.0 / fs
private let tau = Double.pi * 2.0
private func bound(_ x: Double) -> Double { min(1.0, max(0.0, x)) }
private func number(_ x: Any?) -> Double? {
    guard let n = (x as? NSNumber)?.doubleValue, n.isFinite else { return nil }
    return n
}
private enum Command {
    case note(Int, Int, Double, Int)
    case level(Double)
    case space(Double)
    case stop
}
private func decode(_ line: String) -> (Double, [Command])? {
    guard let d = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String:Any],
          let type = d["type"] as? String else { return nil }
    var jobs = [Command]()
    if type == "stop" { jobs.append(.stop) }
    else if type == "level" || type == "hit" || type == "space" {
        if let n = number(d["level"]) { jobs.append(.level(bound(n))) }
        if let n = number(d["space"]) { jobs.append(.space(bound(n))) }
        if type == "hit", let entries = d["voices"] as? [[Any]] {
            let scene = Int(min(2, max(0, number(d["scene"]) ?? 0)))
            for entry in entries.prefix(40) {
                guard entry.count >= 3, let i = number(entry[0]), let n = number(entry[1]),
                      let v = number(entry[2]), (0...4).contains(i), (0...127).contains(n), v > 0 else { continue }
                jobs.append(.note(Int(i), Int(n), bound(v), scene))
            }
        }
    }
    return (min(300, max(0, number(d["at"]) ?? 0)), jobs)
}

// Each voice has its own pitch, noise, stereo position and release envelope.
private struct Voice {
    var instrument = 0, scene = 0
    var t = 0.0, end = 0.0, w = 0.0, gain = 0.0
    var l = 0.0, r = 0.0, send = 0.0, release = 1.0
    var seed: UInt32 = 1
    var smooth = 0.0, mid = 0.0
    var dying = false
    var live: Bool { t < end }

    mutating func trigger(_ i: Int, _ key: Int, _ velocity: Double, _ palette: Int, _ serial: UInt32) {
        instrument = i; scene = palette
        t = 0; release = 1; dying = false; smooth = 0; mid = 0
        seed = (serial &* 91648253) | 1
        let note = min(96, max(23, key))
        let hz = 440 * exp2((Double(note) - 69) / 12)
        w = tau * hz
        let p: Double
        switch i {
        case 0:
            p = 0; gain = 0.81; send = 0.025; end = 0.78
            w = tau * (scene == 0 ? 50 : scene == 1 ? 64 : 55)
        case 1:
            p = -0.07; gain = 0.47; send = 0.29; end = 0.46
            w = tau * (scene == 1 ? 520 : scene == 2 ? 185 : 215)
        case 2:
            p = 0; gain = 0.51; send = 0.10; end = 1.24
        case 3:
            p = 0.28 * sin(Double(key) * 1.8); gain = 0.37; send = 0.88
            end = scene == 1 ? 1.04 : 2.1
        default:
            p = 0.15 * sin(Double(key) * 1.3); gain = 0.39; send = 1.0
            end = scene == 1 ? 1.26 : 2.25
        }
        gain *= velocity
        l = sqrt(1 - p); r = sqrt(1 + p)
    }
    mutating func noise() -> Double {
        seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5
        let n = Double(Int32(bitPattern: seed)) / 2147483648.0
        smooth += 0.52 * (n - smooth)
        mid += 0.13 * (n - mid)
        return smooth - mid
    }
    mutating func next() -> Double {
        let x = w * t
        var a = x
        let attack: Double
        switch instrument {
        case 0:
            // Pitch dive and a tiny band-limited beater transient.
            let bend = scene == 1 ? 7.0 : 11.8
            let sweep = x + bend * (1 - exp(-78 * t))
            let body = sin(sweep) + 0.18 * sin(2 * sweep) * exp(-16 * t)
            a = body * exp(-(scene == 1 ? 12 : 8) * t) + 0.27 * noise() * exp(-270 * t)
            attack = 1400
        case 1:
            let n = noise()
            if scene == 1 {
                // Short cross-stick with a hollow wooden resonance.
                a = (sin(x) + 0.64 * sin(2.81 * x)) * exp(-44 * t)
                a += (0.32 * sin(3.67 * x) + n * 1.3) * exp(-85 * t)
            } else {
                let body = (sin(x) + 0.52 * sin(1.67 * x)) * exp(-29 * t)
                let brush = scene == 2 ? 1.35 * exp(-18 * t) : 1.72 * exp(-20 * t)
                a = 0.6 * body + n * brush
            }
            attack = 1750
        case 2:
            let e = exp(-10 * t)
            let body = sin(x + e * 0.2 * sin(x))
            if scene == 0 {
                a = body + (0.29 + 0.17 * e) * sin(2 * x) + 0.20 * e * sin(3 * x)
            } else if scene == 1 {
                a = body + 0.45 * e * sin(2.01 * x) + 0.17 * e * sin(4.01 * x)
            } else {
                a = body + 0.3 * sin(2 * x) + 0.08 * sin(3 * x)
                a += 0.13 * noise() * exp(-120 * t)
            }
            a *= exp(-(scene == 1 ? 6.7 : 5.0) * t)
            attack = 355
        case 3:
            if scene == 0 {
                // Glass bell with a slowly decaying inharmonic shimmer.
                a = sin(x + 0.71 * exp(-8 * t) * sin(2.003 * x))
                a += 0.24 * sin(3.47 * x) * exp(-5 * t) + 0.08 * sin(5.11 * x) * exp(-9 * t)
                a *= exp(-3.75 * t)
            } else if scene == 1 {
                a = sin(x) * exp(-6.2 * t) + 0.43 * sin(3.997 * x) * exp(-21 * t)
                a += 0.14 * noise() * exp(-147 * t)
            } else {
                a = sin(x + 0.9 * exp(-8 * t) * sin(2.01 * x))
                a += 0.25 * sin(2.001 * x) * exp(-2 * t)
                a *= (0.93 + 0.07 * sin(31 * t)) * exp(-3.9 * t)
            }
            attack = scene == 1 ? 850 : 470
        default:
            let v = x + 0.11 * sin(31.3 * t) * (1 - exp(-6 * t))
            if scene == 0 {
                // Slightly detuned, rounded analog lead.
                a = 0.70 * sin(v) + 0.31 * sin(v * 1.004)
                a += (0.26 * sin(2 * v) + 0.16 * sin(3 * v)) * exp(-3 * t)
                a *= exp(-2.87 * t)
            } else if scene == 1 {
                a = sin(v) + (0.40 * sin(2 * v) + 0.18 * sin(3.01 * v)) * exp(-5 * t)
                a *= exp(-5.3 * t)
            } else {
                let reed = 0.51 * exp(-6 * t) * sin(3.003 * v)
                a = (sin(v + reed) + 0.19 * sin(2 * v)) * exp(-3.1 * t)
                a *= 0.92 + 0.08 * cos(29 * t)
            }
            attack = scene == 1 ? 450 : 165
        }
        let env = (1 - exp(-attack * t)) * min(1, (end - t) * 55)
        if dying { release = max(0, release - dt / 0.018) }
        t += dt
        if release == 0 { t = end }
        return a * gain * env * release
    }
}

// Cross-fed stereo reflections. The input send is small on the kick and bass
// so the low end stays centered even at the longest space setting.
private final class Rack {
    private var voices = Array(repeating: Voice(), count: 48)
    private var serial: UInt32 = 0
    private var target = 0.45, level = 0.45, space = 0.30, wet = 0.30
    private var dl = Array(repeating: 0.0, count: 16384)
    private var dr = Array(repeating: 0.0, count: 16384)
    private var idx = 0, age = 0, tail = 0
    private var lowL = 0.0, lowR = 0.0, fade = 1.0, stopping = false
    var idle: Bool { tail <= 0 }

    func apply(_ cmd: Command) {
        switch cmd {
        case let .level(v): target = v; if idle {level = v}
        case let .space(v): space = v; if idle {wet = v}
        case .stop:
            for i in voices.indices { voices[i].dying = true }
            stopping = true; tail = min(tail, 960)
        case let .note(i, n, v, s):
            if stopping { clearEcho() }
            if i == 0 || i == 2 {
                for j in voices.indices where voices[j].instrument == i { voices[j].dying = true }
            }
            var slot = 0
            for j in voices.indices {
                if !voices[j].live { slot = j; break }
                if voices[j].t > voices[slot].t { slot = j }
            }
            serial &+= 1
            voices[slot].trigger(i, n, v, s, serial)
            tail = 5 * Int(fs)
        }
    }
    private func clearEcho() {
        age = 0; lowL = 0; lowR = 0; fade = 1; stopping = false
    }
    @inline(__always) func pair() -> (Float, Float) {
        if idle { return (0, 0) }
        var left = 0.0, right = 0.0, sendL = 0.0, sendR = 0.0
        for i in voices.indices where voices[i].live {
            let a = voices[i].next()
            let l = a * voices[i].l, r = a * voices[i].r
            left += l; right += r
            sendL += l * voices[i].send; sendR += r * voices[i].send
        }
        let a = age >= 11413 ? dl[(idx - 11413) & 16383] : 0
        let b = age >= 15329 ? dr[(idx - 15329) & 16383] : 0
        let e = age >= 1621 ? dl[(idx - 1621) & 16383] : 0
        let f = age >= 2389 ? dr[(idx - 2389) & 16383] : 0
        lowL += 0.36 * (a - lowL); lowR += 0.36 * (b - lowR)
        let fb = 0.22 + 0.32 * wet
        dl[idx] = sendL + fb * lowR + 0.15 * f
        dr[idx] = sendR + fb * lowL + 0.15 * e
        idx = (idx + 1) & 16383; age = min(16384, age + 1)
        level += 0.008 * (target - level); wet += 0.003 * (space - wet)
        if stopping {fade = max(0, fade - dt / 0.018)}
        left += wet * fade * (0.55 * lowL + 0.25 * f)
        right += wet * fade * (0.55 * lowR + 0.25 * e)
        let factor = level * min(1, Double(tail) / 960) * 1.14
        tail -= 1
        if tail == 0 {clearEcho()}
        return (Float(tanh(left * factor) * 0.93), Float(tanh(right * factor) * 0.93))
    }
}

// The audio thread never waits for the input thread. All DSP state is confined
// to the renderer. The fixed-size queue moves value-only commands across.
private final class Live {
    let engine = AVAudioEngine()
    let rack = Rack()
    private let lock = NSLock()
    private var commands = Array(repeating: Command.stop, count: 512)
    private var head = 0, count = 0
    init() {
        let fmt = AVAudioFormat(standardFormatWithSampleRate: fs, channels: 2)!
        let source = AVAudioSourceNode(format: fmt) { [weak self] silence, _, size, buffers in
            guard let self else { return noErr }
            if self.lock.try() {
                while self.count > 0 {
                    self.rack.apply(self.commands[self.head])
                    self.head = (self.head + 1) & 511
                    self.count -= 1
                }
                self.lock.unlock()
            }
            let out = UnsafeMutableAudioBufferListPointer(buffers)
            guard out.count == 2,
                  let left = out[0].mData?.assumingMemoryBound(to: Float.self),
                  let right = out[1].mData?.assumingMemoryBound(to: Float.self) else {return -50}
            silence.pointee = ObjCBool(self.rack.idle)
            for j in 0..<Int(size) { (left[j], right[j]) = self.rack.pair() }
            return noErr
        }
        engine.attach(source)
        engine.connect(source, to: engine.mainMixerNode, format: fmt)
    }
    func send(_ batch: [Command]) {
        lock.lock()
        for cmd in batch {
            if count >= 512 { head = (head + 1) & 511; count -= 1 }
            commands[(head + count) & 511] = cmd; count += 1
        }
        lock.unlock()
    }
}

private func liveInput() throws {
    var player: Live?
    var level = 0.45, space = 0.3
    while let line = readLine() {
        guard let (_, batch) = decode(line), !batch.isEmpty else {continue}
        var hit = false
        for c in batch {
            switch c {
            case .level(let v): level = v
            case .space(let v): space = v
            case .note: hit = true
            case .stop: break
            }
        }
        if player == nil && hit {
            let p = Live()
            p.send([.level(level), .space(space)])
            player = p
        }
        if let p = player {
            p.send(batch)
            if hit && !p.engine.isRunning { try p.engine.start() }
        }
    }
    if let p = player {
        p.send([.stop]); usleep(48000); p.engine.stop()
    }
}

private func offline(_ file: String, _ seconds: Double) throws {
    var score = [(Int, Int, [Command])]()
    while let line = readLine() {
        guard let (time, batch) = decode(line) else {continue}
        score.append((Int((time * fs).rounded()), score.count, batch))
    }
    score.sort { ($0.0, $0.1) < ($1.0, $1.1) }
    let rack = Rack()
    var next = 0
    let frames = Int((seconds * fs).rounded())
    var wave = Data(capacity: 44 + 4 * frames)
    func u16(_ i: Int) { wave.append(UInt8(truncatingIfNeeded:i)); wave.append(UInt8(truncatingIfNeeded:i >> 8)) }
    func u32(_ i: Int) { u16(i); u16(i >> 16) }
    wave.append(contentsOf:"RIFF".utf8); u32(36 + 4 * frames)
    wave.append(contentsOf:"WAVEfmt ".utf8); u32(16); u16(1); u16(2)
    u32(Int(fs)); u32(Int(fs)*4); u16(4); u16(16)
    wave.append(contentsOf:"data".utf8); u32(frames * 4)
    for frame in 0..<frames {
        while next < score.count && score[next].0 == frame {
            for c in score[next].2 { rack.apply(c) }
            next += 1
        }
        let (l,r) = rack.pair()
        let scale = 32767 * min(1.0, Float(frames - frame) / 960)
        u16(Int((l * scale).rounded())); u16(Int((r * scale).rounded()))
    }
    try wave.write(to: URL(fileURLWithPath:file), options:.atomic)
}

do {
    let args = CommandLine.arguments
    if args.count == 1 { try liveInput() }
    else if args.count == 4 && args[1] == "--wav", let n = Double(args[3]), n > 0 && n <= 300 {
        try offline(args[2], n)
    } else { exit(64) }
} catch { fputs("Afterglow audio error\n", stderr); exit(1) }
