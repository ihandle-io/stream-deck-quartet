import AppKit
import ImageIO

// A local, disposable print proof. Input is a stream of JSON lines on stdin.
private struct Packet: Decodable {
    let title: String
    let png: Data
}

private struct Print {
    let title: String
    let image: CGImage

    init?(_ line: Data) {
        guard let packet = try? JSONDecoder().decode(Packet.self, from: line),
              packet.png.count <= 8 * 1024 * 1024,
              packet.png.starts(with: [137,80,78,71,13,10,26,10]),
              let source = CGImageSourceCreateWithData(packet.png as CFData, nil),
              CGImageSourceGetStatus(source) == .statusComplete,
              let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let w = info[kCGImagePropertyPixelWidth] as? Int, (1...1600).contains(w),
              let h = info[kCGImagePropertyPixelHeight] as? Int, (1...1600).contains(h),
              let cg = CGImageSourceCreateImageAtIndex(source, 0,
                        [kCGImageSourceShouldCacheImmediately: true] as CFDictionary),
              cg.width == w, cg.height == h else { return nil }
        let name = String(packet.title.prefix(160)).components(separatedBy: .controlCharacters)
            .joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        title = name.isEmpty ? "Prism" : name
        image = cg
    }

    func draw(in bounds: CGRect, on context: CGContext) {
        let inset = max(14, min(52, min(bounds.width, bounds.height) * 0.051))
        let page = bounds.insetBy(dx: inset, dy: inset)
        guard page.width > 0, page.height > 0 else { return }
        let scale = min(page.width / CGFloat(image.width), page.height / CGFloat(image.height))
        let w = CGFloat(image.width) * scale, h = CGFloat(image.height) * scale
        let rect = CGRect(x: bounds.midX - w/2, y: bounds.midY - h/2, width: w, height: h)
        context.saveGState()
        context.interpolationQuality = .high
        context.setShadow(offset: CGSize(width: 0, height: -3), blur: min(18, inset * 0.52),
                          color: CGColor(gray: 0, alpha: 0.42))
        context.draw(image, in: rect)
        context.restoreGState()
    }
}

// Scan each chunk once, even if a large packet arrives in many small writes.
// Ignore malformed lines and resynchronize at the next newline.
private func readPrints(_ publish: (Print) -> Void) -> Int {
    let maxLine = 12 * 1024 * 1024 // 8 MiB after base64 decoding plus JSON overhead.
    var line = Data(), skipping = false, count = 0
    func finish() {
        if !skipping, !line.isEmpty {
            autoreleasepool {
                if let frame = Print(line) { count += 1; publish(frame) }
            }
        }
        line.removeAll(keepingCapacity: true)
        skipping = false
    }
    var buf = [UInt8](repeating: 0, count: 65536)
    while true {
        let n = buf.withUnsafeMutableBytes { read(STDIN_FILENO, $0.baseAddress, $0.count) }
        if n < 0 && errno == EINTR { continue }
        guard n > 0 else { finish(); break }
        var rest = buf[..<n]
        while !rest.isEmpty {
            let end = rest.firstIndex(of: 10) ?? rest.endIndex
            if !skipping {
                if line.count + end - rest.startIndex > maxLine { skipping = true }
                else { line.append(contentsOf: rest[..<end]) }
            }
            if end == rest.endIndex { break }
            finish()
            rest = rest[(end+1)...]
        }
    }
    return count
}

// A busy window (including a live resize) never builds a backlog of frames.
private final class Latest: @unchecked Sendable {
    private let lock = NSLock()
    private var frame: Print?
    func replace(with value: Print) -> Bool {
        lock.lock(); defer { lock.unlock() }
        let wake = frame == nil
        frame = value
        return wake
    }
    func take() -> Print? {
        lock.lock(); defer { lock.unlock() }
        defer { frame = nil }
        return frame
    }
}

@MainActor
private final class Mat: NSView {
    var printFrame: Print? { didSet { needsDisplay = true } }
    override var isOpaque: Bool { true }
    override func draw(_ dirtyRect: NSRect) {
        NSColor(srgbRed: 0.109, green: 0.113, blue: 0.125, alpha: 1).setFill()
        bounds.fill()
        if let cg = NSGraphicsContext.current?.cgContext {
            printFrame?.draw(in: bounds, on: cg)
        }
    }
}

@MainActor
private final class ProofWindow: NSWindow {
    override func cancelOperation(_ sender: Any?) { performClose(sender) }
}

@MainActor
private final class Proof: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let mat = Mat()
    private var window: ProofWindow?

    func applicationDidFinishLaunching(_ note: Notification) {
        let main = NSMenu(), app = NSMenu(), win = NSMenu(title: "Window")
        app.addItem(withTitle: "Quit Proof", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        win.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        win.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        win.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)),
                    keyEquivalent: "f").keyEquivalentModifierMask = [.control, .command]
        main.addItem(withTitle: "Proof", action: nil, keyEquivalent: "").submenu = app
        main.addItem(withTitle: "Window", action: nil, keyEquivalent: "").submenu = win
        NSApp.mainMenu = main
        let latest = Latest()
        DispatchQueue.global(qos: .userInitiated).async {
            _ = readPrints { frame in
                if latest.replace(with: frame) {
                    DispatchQueue.main.async {
                        if let current = latest.take() { self.show(current) }
                    }
                }
            }
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
    }

    private func show(_ frame: Print) {
        mat.printFrame = frame
        if let window {
            if window.title != frame.title { window.title = frame.title }
            return
        }
        let area = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800)
        let ratio = CGFloat(frame.image.width) / CGFloat(frame.image.height)
        let height = min(1100, area.height * 0.81, area.width * 0.86 / ratio, 1440 / ratio)
        let rect = NSRect(x: 0, y: 0, width: max(360, height * ratio), height: max(260, height))
        let w = ProofWindow(contentRect: rect, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                            backing: .buffered, defer: false)
        w.title = frame.title
        w.appearance = NSAppearance(named: .darkAqua)
        w.collectionBehavior = [.fullScreenPrimary]
        w.contentMinSize = NSSize(width: 320, height: 220)
        w.isRestorable = false
        w.isReleasedWhenClosed = false
        w.tabbingMode = .disallowed
        w.isMovableByWindowBackground = true
        w.contentView = mat
        w.delegate = self
        w.center()
        window = w
        w.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }

    func windowWillClose(_ note: Notification) { NSApp.terminate(nil) }
}

if CommandLine.arguments.contains("--self-test") {
    // No NSApplication or onscreen windows. Exercise the same parser and drawing path.
    let latest = Latest()
    let count = readPrints { _ = latest.replace(with: $0) }
    guard let last = latest.take(), latest.take() == nil,
          let context = CGContext(data: nil, width: 800, height: 600, bitsPerComponent: 8,
                                  bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { fputs("Proof self-test failed: no valid print or context\n", stderr); exit(1) }
    last.draw(in: CGRect(x: 0, y: 0, width: 800, height: 600), on: context)
    guard context.makeImage() != nil else { exit(1) }
    print("PASS \(count) valid frames, latest \(last.image.width)x\(last.image.height) • \(last.title)")
} else {
    MainActor.assumeIsolated {
        let app = NSApplication.shared
        let proof = Proof()
        app.setActivationPolicy(.regular)
        app.delegate = proof
        withExtendedLifetime(proof) { app.run() }
    }
}
