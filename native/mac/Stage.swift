import AppKit
import WebKit

// The stage is a disposable local window. Its lifetime follows the plugin pipe.
@MainActor
final class Stage: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate {
    private let testing = CommandLine.arguments.contains("--self-test")
    private let home = Bundle.main.executableURL!.resolvingSymlinksInPath().deletingLastPathComponent()
    private var window: NSWindow?
    private var web: WKWebView!
    private var keyMonitor: Any?
    private var ready = false
    private var inflight = false
    private var closing = false
    private var received = Data()
    private var pending = [[String:Any]]()
    private var lastState: [String:Any]?
    private var attempts = 0

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        let area = NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1280,height:800)
        let width: CGFloat = testing ? 1000 : min(1360, area.width * 0.84, area.height * 1.6)
        let frame = NSRect(x:0,y:0,width:width,height:width/2)
        web = WKWebView(frame:frame, configuration:config)
        web.underPageBackgroundColor = NSColor(calibratedRed:0.022,green:0.025,blue:0.065,alpha:1)
        web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = false
        web.allowsMagnification = false
        web.autoresizingMask = [.width,.height]
        if testing {
            // Exercise the same parser, including a split line and pre-load state.
            receive(Data("{\"type\":\"state\",\"scene\":".utf8))
            receive(Data("1,\"bpm\":123,\"playing\":true,\"space\":0.55}\n{\"type\":\"hit\",\"voices\":[[3,72,0.65]],\"step\":3}\n".utf8))
            DispatchQueue.main.asyncAfter(deadline:.now()+12) { self.fail("Stage test timeout") }
        } else {
            makeWindow(frame)
            FileHandle.standardInput.readabilityHandler = { [weak self] handle in
                let block = handle.availableData
                if block.isEmpty { handle.readabilityHandler = nil }
                DispatchQueue.main.async { self?.receive(block) }
            }
        }
        load()
    }

    private func makeWindow(_ frame:NSRect) {
        let w = NSWindow(contentRect:frame, styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView], backing:.buffered, defer:false)
        w.title = "Afterglow"
        w.titleVisibility = .hidden
        w.titlebarAppearsTransparent = true
        w.appearance = NSAppearance(named:.darkAqua)
        w.isMovableByWindowBackground = true
        w.collectionBehavior = [.fullScreenPrimary]
        w.contentMinSize = NSSize(width:600,height:330)
        w.isRestorable = false
        w.isReleasedWhenClosed = false
        w.tabbingMode = .disallowed
        w.backgroundColor = web.underPageBackgroundColor
        w.contentView = web
        w.delegate = self
        w.center()
        window = w
        let menu = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle:"Quit Afterglow",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let windowMenu = NSMenu()
        windowMenu.addItem(withTitle:"Close",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        windowMenu.addItem(withTitle:"Minimize",action:#selector(NSWindow.performMiniaturize(_:)),keyEquivalent:"m")
        windowMenu.addItem(withTitle:"Enter Full Screen",action:#selector(NSWindow.toggleFullScreen(_:)),keyEquivalent:"f").keyEquivalentModifierMask = [.command,.control]
        menu.addItem(withTitle:"Afterglow",action:nil,keyEquivalent:"").submenu = appMenu
        menu.addItem(withTitle:"Window",action:nil,keyEquivalent:"").submenu = windowMenu
        NSApp.mainMenu = menu
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching:.keyDown) { [weak self] e in
            if e.keyCode == 53 { self?.finish(); return nil }
            return e
        }
    }

    private func load() {
        ready = false
        inflight = false
        web.loadFileURL(home.appendingPathComponent("stage.html"),allowingReadAccessTo:home)
    }
    func webView(_ view:WKWebView, decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url?.standardizedFileURL == home.appendingPathComponent("stage.html").standardizedFileURL ? .allow : .cancel)
    }
    func webView(_ view:WKWebView, didFinish navigation:WKNavigation!) {
        ready = true
        if let w = window, !w.isVisible && !w.isMiniaturized {
            w.makeKeyAndOrderFront(nil)
            NSApp.activate()
        }
        flush()
    }
    func webViewWebContentProcessDidTerminate(_ view:WKWebView) {
        guard !closing, attempts < 1 else { fail("Stage renderer stopped"); return }
        attempts += 1
        if let state = lastState { pending = [state] }
        load()
    }
    func webView(_ view:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error) { fail("Unable to load the stage") }
    func webView(_ view:WKWebView,didFail navigation:WKNavigation!,withError error:Error) { fail("Unable to display the stage") }
    func windowWillClose(_ note:Notification) { finish() }

    private func receive(_ block:Data) {
        guard !closing else { return }
        guard !block.isEmpty else { finish(); return }
        received.append(block)
        while let cut = received.firstIndex(of:10) {
            let line = received[..<cut]
            defer { received.removeSubrange(...cut) }
            guard line.count < 65536,
                  let item = (try? JSONSerialization.jsonObject(with:line)) as? [String:Any],
                  let type = item["type"] as? String, type == "hit" || type == "state" else { continue }
            if type == "state" { lastState = item }
            if pending.count >= 128 { pending = lastState.map { [$0] } ?? [] }
            pending.append(item)
        }
        if received.count > 65536 { received.removeAll() }
        flush()
    }

    private func flush() {
        guard !closing, ready, !inflight, !pending.isEmpty else { return }
        let batch = pending
        pending.removeAll(keepingCapacity:true)
        inflight = true
        web.callAsyncJavaScript("return window.stage.receive(batch, test)",
            arguments:["batch":batch,"test":testing],in:nil,in:.page) { [weak self] outcome in
            guard let self, !self.closing else { return }
            self.inflight = false
            switch outcome {
            case .success(let value):
                if self.testing {
                    guard let text = value as? String, text.hasPrefix("PASS") else { self.fail("Stage validation failed"); return }
                    print(text)
                    self.finish()
                } else { self.flush() }
            case .failure(let error):
                self.fail(self.testing ? "Renderer test: \(error)" : "Stage rendering error")
            }
        }
    }

    private func fail(_ message:String) {
        FileHandle.standardError.write(Data((message+"\n").utf8))
        exit(1)
    }
    private func finish() {
        guard !closing else { return }
        closing = true
        if !testing { FileHandle.standardInput.readabilityHandler = nil }
        if let token = keyMonitor { NSEvent.removeMonitor(token) }
        web?.stopLoading()
        NSApp.terminate(nil)
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let stage = Stage()
    app.setActivationPolicy(CommandLine.arguments.contains("--self-test") ? .prohibited : .regular)
    app.delegate = stage
    withExtendedLifetime(stage) { app.run() }
}
