// Local Meridian actions. No app state is read until a physical key is pressed.
// Only fixed result codes and normalized menu choices go to stdout. Never send Return or create a conversation.
import AppKit
import ApplicationServices

let prompt = "Give me a short recap of this conversation in its current language. Include decisions, work completed, open questions and the most useful next step. Do not take any action."
let target = "com.openai.codex"
typealias Element = AXUIElement
func get(_ el: Element, _ name: String) -> CFTypeRef? {
    var ref: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, name as CFString, &ref) == .success else {return nil}
    return ref
}
func string(_ el: Element, _ name: String) -> String {
    (get(el, name) as? String ?? "").lowercased().trimmingCharacters(in:.whitespacesAndNewlines)
}
func nested(_ el: Element, _ attr: String) -> Element? {
    guard let x = get(el,attr), CFGetTypeID(x) == AXUIElementGetTypeID() else { return nil }
    return (x as! Element)
}
func equal(_ a:Element?, _ b:Element) -> Bool { a.map {CFEqual($0,b)} ?? false }
func wait(_ ms: Int) {Thread.sleep(forTimeInterval:Double(ms)/1000)}
func classes(_ el:Element) -> [String] {
    (get(el,"AXDOMClassList") as? [String] ?? []).map{$0.lowercased()}
}
func label(_ el:Element) -> String {
    for k in ["AXDescription","AXTitle","AXHelp"] {
        let v=string(el,k)
        if !v.isEmpty {return v}
    }
    return ""
}
func looksLikeEditor(_ role:String,_ id:String,_ css:[String],_ text:String) -> Bool {
    guard ["axtextarea","axtextfield","axgroup"].contains(role) else{return false}
    if ["prompt-textarea","chat-input","composer-text-input"].contains(id) {return true}
    if css.contains(where:{$0=="prosemirror" || $0=="codex-composer" || $0=="composer-input"}) {return true}
    guard role != "axgroup" else {return false}
    return ["work with codex","ask chatgpt","message chatgpt","ask anything","chat input","message input","ask a follow-up","ask for follow-up changes","reply to chat","send a message"].contains(text)
}
func isEditor(_ e:Element,role:String) -> Bool {
    if (get(e,"AXEnabled") as? Bool)==false { return false }
    let id = string(e,"AXDOMIdentifier"), css=classes(e)
    if looksLikeEditor(role,id,css,string(e,"AXPlaceholderValue")) {return true}
    return role != "axgroup" && looksLikeEditor(role,id,css,label(e))
}
func existingRoute(_ url: String) -> Bool {
    guard let path=URL(string:url)?.path else {return false}
    return path.range(of:#"/(c|thread|threads|conversation|conversations|local|tasks|chat|chats)/[a-zA-Z0-9_-]{8,}(/|$)"#,options:.regularExpression) != nil
}
func speedControl(_ name:String,_ css:[String]) -> Bool {
    if css.contains(where:{$0.hasPrefix("fastmodetoggle-")}) {return true}
    return ["speed standard","speed fast","speed ultrafast","toggle fast mode","select speed","fast mode","turn on fast mode","turn off fast mode","switch to fast mode","switch to standard speed","cycle speed"].contains(name)
}
func threadControl(_ name:String)->Bool {
    ["copy response","copy message","copy answer","edit message","good response","bad response","read aloud","retry response","branch in new chat","share chat","share conversation","rename chat","chat options","thread options","copy thread link","archive chat","copy conversation link","conversation options"].contains(name)
}
let buttons:Set<String>=["axbutton","axmenubutton","axcheckbox","axswitch","axpopupbutton","axmenuitem"]
let skip:Set<String>=["axstatictext","aximage","axlink","axoutline","axtable","axrow","axmenubar","axscrollbar","axtoolbar","axheading","axlistmarker","axslider"]
// Traverse from the bottom, where the editor and popovers live, and skip message text.
func walk(_ win:Element,_ seconds:Double,_ visit:(Element,String)->Bool) {
    var todo=[win], counter=0
    let end=ProcessInfo.processInfo.systemUptime+seconds
    while let el=todo.popLast(), counter<1650,ProcessInfo.processInfo.systemUptime<end {
        counter+=1
        let r=string(el,"AXRole")
        if skip.contains(r) {continue}
        if visit(el,r) {return}
        if buttons.contains(r) || r=="axtextarea" || r=="axtextfield" {continue}
        if r=="axgroup" && ["navigation","complementary"].contains(string(el,"AXLandmarkType")) {continue}
        let children=(get(el,"AXChildren") as? [Element] ?? [])
        todo.append(contentsOf:children.suffix(300))
    }
}
func routeOf(_ el:Element)->Bool {
    if let url=get(el,"AXURL") as? URL, existingRoute(url.absoluteString) {return true}
    return existingRoute(string(el,"AXDocument")) || existingRoute(string(el,"AXURL"))
}
let layoutMarks=CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn:"\u{200B}\u{FEFF}\u{2060}"))
func clean(_ text:String)->String {text.trimmingCharacters(in:layoutMarks)}
func collapsedEnd(_ value:String,_ location:Int,_ length:Int)->Bool {
    // AXValue may include trailing layout characters outside the editable region.
    guard length==0,location>=0,location<=value.utf16.count else {return false}
    let suffix=(value as NSString).substring(from:location)
    return clean(suffix).isEmpty
}
func selectionOf(_ input:Element)->CFRange? {
    guard let selection=get(input,"AXSelectedTextRange"),CFGetTypeID(selection)==AXValueGetTypeID() else {return nil}
    var actual=CFRange()
    return AXValueGetValue(selection as! AXValue,.cfRange,&actual) ? actual:nil
}
func put(_ el:Element,_ attr:String,_ value:CFTypeRef)->Bool {
    AXUIElementSetAttributeValue(el,attr as CFString,value) == .success
}
struct Driver {
    let running:NSRunningApplication
    let root:Element
    let win:Element
    var active:Bool {
        running.isActive && !running.isTerminated && NSWorkspace.shared.frontmostApplication?.processIdentifier==running.processIdentifier
    }
    var same:Bool {active && equal(nested(root,"AXFocusedWindow"),win)}
    var focused:Element? {nested(root,"AXFocusedUIElement")}
    func chord(_ flags:CGEventFlags, key:CGKeyCode=46)->Bool {
        guard same,let down=CGEvent(keyboardEventSource:nil,virtualKey:key,keyDown:true),
            let up=CGEvent(keyboardEventSource:nil,virtualKey:key,keyDown:false) else {return false}
        down.flags=flags;up.flags=flags
        down.postToPid(running.processIdentifier)
        up.postToPid(running.processIdentifier)
        return true
    }
    func speed()->String {
        // Only press an explicitly identified native speed control, never a menu item by position.
        wait(180)
        for _ in 0..<2 {
            guard same else {return "picker"}
            var found:Element?
            walk(win,0.65){el,r in
                guard buttons.contains(r),speedControl(label(el),classes(el)),
                   (get(el,"AXEnabled") as? Bool) != false else {return false}
                found=el
                return true
            }
            if let b=found,same,AXUIElementPerformAction(b,kAXPressAction as CFString) == .success {return "speed"}
            wait(140)
        }
        return "bolt"
    }
    func recap()->String {
        var proof=routeOf(win)
        let current=focused
        var editors=[Element]()
        if let f=current,isEditor(f,role:string(f,"AXRole")) {editors.append(f)}
        // Traverse ancestors without fetching any conversation body.
        if let f=editors.first {
            var n:Element?=f
            for _ in 0..<32 {
                guard let p=n else {break}
                if string(p,"AXRole")=="axwebarea" {proof=proof || routeOf(p);break}
                n=nested(p,"AXParent")
            }
        }
        let wasFocused = !editors.isEmpty
        if !proof || !wasFocused {
            walk(win,2.1){e,r in
                if r=="axwebarea" {proof=proof || routeOf(e)}
                if !proof && buttons.contains(r) {proof=threadControl(label(e))}
                if !wasFocused && (r=="axtextarea" || r=="axtextfield" || r=="axgroup") && isEditor(e,role:r) {
                    if !editors.contains(where:{equal($0,e)}) {editors.append(e)}
                }
                return (wasFocused && proof) || editors.count>1
            }
        }
        guard editors.count==1,let input=editors.first,same else {return "input"}
        let placeholder=string(input,"AXPlaceholderValue")
        if !proof && !["work with codex","ask for follow-up changes","ask a follow-up"].contains(placeholder) {return "chat"}
        if !equal(focused,input) {
            guard put(input,"AXFocused",kCFBooleanTrue) else {return "input"}
            wait(100)
        }
        func safe()->Bool {same && equal(focused,input)}
        guard safe() else {return "input"}
        // Only examine the chosen editor's draft. Preserve it and avoid duplicate insertions.
        guard let before=get(input,"AXValue") as? String else {return "input"}
        let draft=clean(before)
        if draft.hasSuffix(prompt) {return "already"}
        let add=(draft.isEmpty || before.hasSuffix(" ") ? "" : " ")+prompt
        func unchanged()->Bool {safe() && get(input,"AXValue") as? String==before}
        func inserted()->Bool {
            guard let after=get(input,"AXValue") as? String else {return false}
            let text=clean(after)
            return text.hasSuffix(prompt) && clean(String(text.dropLast(prompt.count)))==draft
        }
        // Chromium AXValue may have a trailing newline while AXSelectedTextRange is
        // absent, zero or stale. Use native End in the verified, focused composer.
        func clearSelection()->Bool {
            if let range=selectionOf(input),range.length>0 {return false}
            return (get(input,"AXSelectedText") as? String ?? "").isEmpty
        }
        func atEnd()->Bool {
            if draft.isEmpty {return true}
            guard let sel=selectionOf(input) else {return false}
            return collapsedEnd(before,sel.location,sel.length)
        }
        if !atEnd() || !clearSelection() {
            guard unchanged(),chord([.maskCommand],key:125) else {return "input"}
            wait(85)
            for _ in 0..<4 {
                if atEnd() && clearSelection() {break}
                wait(40)
            }
        }
        guard unchanged() else {return "input"}
        guard clearSelection() else {return "draft"}
        // If Electron omits the range, Cmd+Down still moved the caret. Never
        // write AXValue or replace a selection. Paste via the editor's normal handler.
        if atEnd() && put(input,"AXSelectedText",add as CFString) {
            for _ in 0..<5 {
                wait(45)
                if inserted() {return "ok"}
            }
            if !unchanged() {return "review"}
        }
        guard unchanged(),clearSelection() else {return "review"}
        let board=NSPasteboard.general
        let mark=board.changeCount
        var old=[NSPasteboardItem]()
        guard let items=board.pasteboardItems else {return "copy"}
        for item in items {
            let saved=NSPasteboardItem()
            for type in item.types {
                if type.rawValue.lowercased().contains("concealed") || type.rawValue.lowercased().contains("transient") {return "copy"}
                guard let d=item.data(forType:type), d.count<=8_000_000,saved.setData(d,forType:type) else {return "copy"}
            }
            old.append(saved)
        }
        guard unchanged(),clearSelection(),board.changeCount==mark,
              let down=CGEvent(keyboardEventSource:nil,virtualKey:9,keyDown:true),
              let up=CGEvent(keyboardEventSource:nil,virtualKey:9,keyDown:false) else {return "input"}
        board.clearContents()
        let written=board.setString(add,forType:.string)
        let serial=board.changeCount
        defer {
            if board.changeCount==serial {
                board.clearContents()
                if !old.isEmpty {_=board.writeObjects(old)}
            }
        }
        guard written,unchanged(),clearSelection(),board.changeCount==serial else{return "copy"}
        down.flags=[.maskCommand]; up.flags=[.maskCommand]
        down.postToPid(running.processIdentifier); up.postToPid(running.processIdentifier)
        for _ in 0..<16 {
            wait(55)
            if inserted() {return "ok"}
        }
        return "review"
    }
}
// Read only controls from the model/effort popover. Results are restricted
// to normalized model and effort labels. No window titles or chat text are returned.
let decisionRoles:Set<String>=["axmenuitem","axradiobutton","axcheckbox","axbutton","axpopupbutton","axmenubutton","axslider","axswitch"]
let levels=["Extra High","Very High","Minimal","Low","Light","Medium","High","Max","Ultra","Pro","Standard","Extended","Instant","Thinking","Heavy","Balanced","Deep"]
func effortName(_ raw:String)->String? {
    let v=raw.lowercased().trimmingCharacters(in:.whitespacesAndNewlines)
    for name in levels {
        let s=name.lowercased()
        if v==s || v.hasPrefix(s+",") || v.hasPrefix(s+" ") || v.hasPrefix(s+"\n") || v.hasPrefix(s+" ·")
            || v.hasPrefix("power "+s+",") || v.hasPrefix("power: "+s) || v.hasPrefix("reasoning effort: "+s) {return name}
    }
    return nil
}
func modelName(_ raw:String)->String? {
    let v=raw.lowercased().replacingOccurrences(of:"‑",with:"-").replacingOccurrences(of:"–",with:"-").trimmingCharacters(in:.whitespacesAndNewlines)
    guard let found=v.range(of:#"^(?:(?:chat)?gpt[ -]?[0-9]+(?:\.[0-9]+)?[a-z]?|o[13456]|codex[- ]spark)(?:[ -](?:codex|pro|mini|nano|instant|thinking|spark|max|chat|turbo|fast|plus|preview)){0,3}(?=\b|$)"#,options:.regularExpression) else {return nil}
    let tokens=String(v[found]).split(whereSeparator:{$0==" " || $0=="-"}).map(String.init)
    var head=tokens[0].replacingOccurrences(of:"chatgpt",with:"gpt").uppercased(),tail=tokens.dropFirst()
    if head=="GPT",let version=tail.first {head+="-"+version;tail=tail.dropFirst()}
    if head=="CODEX" {head="Codex"}
    if head.hasPrefix("O") {head=head.lowercased()}
    let result=([head]+tail.map{$0.capitalized}).joined(separator:" ")
    return result.count<=36 ? result:nil
}
func eligible(_ name:String)->Bool {
    let text=name.lowercased()
    return !["locked","upgrade","subscribe","not available","unavailable","usage limit reached","unlock","buy credits","purchase","get access","increase limit","keep holding","sign up","try for"].contains(where:{text.contains($0)})
}
func position(_ raw:String)->(Int,Int)? {
    let text=raw.lowercased()
    guard let range=text.range(of:#"\b[1-9][0-9]? of [1-9][0-9]?\b"#,options:.regularExpression) else {return nil}
    let nums=text[range].split(separator:" ").compactMap{Int($0)}
    if nums.count==2 && nums[0]<=nums[1] && nums[1]<=14 {return (nums[0],nums[1])}
    return nil
}
func checked(_ e:Element)->Bool {
    if !string(e,"AXMenuItemMarkChar").isEmpty {return true}
    if (get(e,"AXValue") as? NSNumber)?.intValue==1 || (get(e,"AXChecked") as? Bool)==true {return true}
    return ["checked","true","selected","1"].contains(string(e,"AXValue"))
}
func menuFields(_ e:Element)->[String] {
    var info=["AXDescription","AXTitle","AXHelp","AXValueDescription","AXValue"].map{string(e,$0)}.filter{!$0.isEmpty}
    // Text inside the native control may be exposed as child labels.
    var layer=[e]
    for _ in 0..<3 {
        var next=[Element]()
        for n in layer.prefix(12) {
            for c in (get(n,"AXChildren") as? [Element] ?? []).prefix(12) {
                let r=string(c,"AXRole")
                if r=="axstatictext" {
                    let s=string(c,"AXValue")
                    if !s.isEmpty {info.append(s)}
                }else if r=="axgroup" {next.append(c)}
            }
        }
        layer=next
        if layer.isEmpty {break}
    }
    return info
}
struct Choice {
    let node:Element
    let name:String
    let selected:Bool
}
func unique(_ reverseChoices:[Choice])->[Choice] {
    var choices=[Choice]()
    for row in reverseChoices.reversed() {
        if let n=choices.firstIndex(where:{$0.name==row.name}) {if row.selected {choices[n]=row}}
        else {choices.append(row)}
    }
    return choices
}
func nextChoice(_ names:[String],current:String?)->Int? {
    guard !names.isEmpty else {return nil}
    if let current=current,let ix=names.firstIndex(of:current) {return (ix+1)%names.count}
    return 0
}
struct Picker {
    var power:Element?
    var modelList:Element?
    var effortList:Element?
    var models=[Choice]()
    var efforts=[Choice]()
    var modelSeen:String?
    var levelSeen:String?
    var hasSpeed=false
    var populated:Bool {hasSpeed || power != nil || modelList != nil || effortList != nil || !models.isEmpty || !efforts.isEmpty}
}
extension Driver {
    func inspect(_ seconds:Double=0.55)->Picker {
        var p=Picker()
        let deadline=ProcessInfo.processInfo.systemUptime+seconds
        var nodes=[win],count=0
        while let e=nodes.popLast(),count<1150, ProcessInfo.processInfo.systemUptime<deadline {
            count+=1
            let role=string(e,"AXRole")
            if role=="axslider" || decisionRoles.contains(role) {
                let css=classes(e), name=label(e)
                let isMenu=role=="axmenuitem" || role=="axradiobutton"
                let isPower=css.contains(where:{$0.hasPrefix("sliderkeyboardcontrol-")}) || name=="power" || name.hasPrefix("power,")
                let isToggle=css.contains(where:{$0.hasPrefix("viewtoggle-") || $0.hasPrefix("modelpickertrigger-")})
                if speedControl(name,css){p.hasSpeed=true;continue}
                if !isMenu && !isPower && !isToggle && !(role=="axbutton" && (name=="select model" || name=="select effort")) {continue}
                if (get(e,"AXEnabled") as? Bool)==false {continue}
                let fields=menuFields(e)
                let all=fields.joined(separator:" ")
                guard eligible(all) else {continue}
                if isPower && !name.hasPrefix("auto mode") {p.power=e;continue}
                let model=fields.compactMap(modelName).first
                let level=fields.compactMap(effortName).first
                if name=="select model" || (isToggle && name != "select effort") {
                    p.modelList=e
                    if let m=model {p.modelSeen=m}
                }else if name=="select effort" || name=="reasoning effort" || name=="effort" {
                    p.effortList=e
                    if let v=level {p.levelSeen=v}
                }else if let model=model,isMenu {
                    p.models.append(Choice(node:e,name:model,selected:checked(e)))
                }else if let level=level,isMenu && !name.contains("speed") {
                    p.efforts.append(Choice(node:e,name:level,selected:checked(e)))
                }
                continue
            }
            if skip.contains(role) || role=="axtextarea" || role=="axtextfield" {continue}
            // Browser popovers are mounted after the conversation. Stop after the
            // popover, without traversing the rest of the history.
            if role=="axgroup" && ["navigation","complementary"].contains(string(e,"AXLandmarkType")) {continue}
            if p.populated && (role=="axwebarea" || role=="axscrollarea") && count>35 {break}
            nodes.append(contentsOf:(get(e,"AXChildren") as? [Element] ?? []).suffix(220))
        }
        p.models=unique(p.models);p.efforts=unique(p.efforts)
        return p
    }
    func press(_ b:Element)->Bool {
        same && (get(b,"AXEnabled") as? Bool) != false && AXUIElementPerformAction(b,kAXPressAction as CFString) == .success
    }
    func power(_ node:Element)->String {
        guard same else {return "chat"}
        let start=menuFields(node)
        let at=start.compactMap(position).first
        if at?.1==1 {return "single"}
        if !equal(focused,node) {
            _=put(node,"AXFocused",kCFBooleanTrue)
            wait(65)
        }
        func onPower()->Bool {
            guard same,let f=focused else {return false}
            return equal(f,node) || (string(f,"AXRole")=="axmenuitem" && label(f)=="power")
        }
        guard onPower() else {return "blocked"}
        let wrap=at.map{$0.0==$0.1} ?? false
        let steps=wrap ? ((at?.1 ?? 2)-1):1
        for _ in 0..<steps {
            guard onPower(),chord([],key:wrap ? 123:124) else {return "blocked"}
            wait(70)
        }
        wait(100)
        guard onPower(),let activePower=focused else {return "blocked"}
        let result=menuFields(activePower)
        let now=result.compactMap(position).first
        let newLabel=result.compactMap(effortName).first
        let oldLabel=start.compactMap(effortName).first
        var status="blocked"
        if let n=now,n.0 != at?.0 {
            status="effort:"+(newLabel ?? "Level "+String(n.0))+"/"+String(n.0)+" of "+String(n.1)
        }else if let v=newLabel,v != oldLabel {status="effort:"+v}
        else if at==nil && newLabel==nil {status="effort:Right/Key sent"}
        // Escape is scoped to the still-focused Power control, never a chat.
        if onPower() {_=chord([],key:53)}
        return status
    }
    func change(_ key:String)->String {
        // The regular model picker holds the single-setting controls. The Recent
        // Models shortcut can also change speed and effort, so avoid that shortcut.
        guard same else {return "chat"}
        var p=Picker()
        if let f=focused,["axmenuitem","axradiobutton","axslider"].contains(string(f,"AXRole")) {p=inspect(0.25)}
        if !p.populated {
            guard chord([.maskControl,.maskShift]) else {return "chat"}
            wait(205)
            p=inspect()
            if !p.populated {wait(110);p=inspect()}
        }
        guard same else {return "chat"}
        let model=key=="model"
        if !model,let control=p.power {return power(control)}
        var current=model ? p.modelSeen:p.levelSeen
        var choices=model ? p.models:p.efforts
        if choices.count<2,let button=model ? p.modelList:p.effortList {
            guard press(button) else {return "blocked"}
            wait(195)
            p=inspect(0.72)
            if !model,let powerButton=p.power {return power(powerButton)}
            choices=model ? p.models:p.efforts
            if current==nil {current=model ? p.modelSeen:p.levelSeen}
        }
        guard choices.count>1 else {return choices.count==1 ? "single":"nooptions"}
        if let selected=choices.first(where:{$0.selected}) {current=selected.name}
        if current==nil,let f=focused,let choice=choices.first(where:{equal($0.node,f)}) {
            // The picker normally focuses its checked menuitemradio on open.
            current=choice.name
        }
        if current==nil {
            let hint=ProcessInfo.processInfo.environment["MERIDIAN_LAST"]
            if let h=hint,choices.contains(where:{$0.name==h}) {current=h}
        }
        guard let next=nextChoice(choices.map{$0.name},current:current),same else {return "blocked"}
        let item=choices[next]
        guard eligible(menuFields(item.node).joined(separator:" ")),press(item.node) else {return "blocked"}
        return key+":"+item.name
    }
}

func perform(_ key:String)->String {
    if key=="copy" {
        let p=NSPasteboard.general
        p.clearContents()
        return p.setString(prompt,forType:.string) ? "copied" : "failed"
    }
    guard ["check","recap","model","effort","speed"].contains(key) else {return "failed"}
    guard AXIsProcessTrusted(), CGPreflightPostEventAccess() else {return "access"}
    if key=="check" {return "ok"}
    let apps=NSRunningApplication.runningApplications(withBundleIdentifier:target)
    guard let app=apps.first(where:{$0.isActive}) ?? (apps.count==1 ? apps.first : nil) else {return "chat"}
    let root=AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(root,0.28)
    if !app.isActive { _=app.activate(options:[]) }
    for _ in 0..<22 {if app.isActive {break};wait(40)}
    guard app.isActive else {return "chat"}
    if ["recap","speed","model","effort"].contains(key) {
        // Ask Electron to expose standard accessibility attributes when needed.
        _=put(root,"AXManualAccessibility",kCFBooleanTrue)
        wait(120)
    }
    guard let window=nested(root,"AXFocusedWindow"),(get(window,"AXMinimized") as? Bool) != true,
          string(window,"AXSubrole") != "axdialog" else {return "chat"}
    let d=Driver(running:app,root:root,win:window)
    if key=="recap" {return d.recap()}
    if key=="speed" {
        guard d.chord([.maskControl,.maskShift]) else {return "chat"}
        return d.speed()
    }
    return d.change(key)
}
#if SELF_TEST
precondition(effortName("Extra High, 4 of 5")=="Extra High")
precondition(modelName("GPT-5.5 Pro, selected")=="GPT-5.5 Pro")
precondition(!eligible("GPT-5.5, locked"))
precondition(!eligible("Usage limit reached"))
precondition(modelName("New chat")==nil)
precondition(position("High, 3 of 5. More")?.0==3)
precondition(nextChoice(["Low","High"],current:"High")==0)
precondition(nextChoice(["Low","High"],current:"Low")==1)
precondition(existingRoute("app://-/local/00000000-0000-0000-0000-000000000000"))
precondition(existingRoute("https://chatgpt.com/c/abcde12345"))
precondition(!existingRoute("codex://threads/new"))
precondition(!existingRoute("file:///index.html"))
precondition(looksLikeEditor("axtextarea","",["prosemirror"],""))
precondition(!looksLikeEditor("axtextfield","search",[],"search"))
precondition(!looksLikeEditor("axtextfield","search",[],"terminal"))
precondition(!speedControl("enable higher usage",[]))
precondition(speedControl("speed standard",[]))
precondition(speedControl("",["fastmodetoggle-class"]))
precondition(collapsedEnd("hello\n",5,0))
precondition(collapsedEnd("\n\u{200B}",0,0))
precondition(!collapsedEnd("hello",1,0))
precondition(!collapsedEnd("hello",5,2))
precondition(!prompt.contains("\n"))
precondition(perform("unknown")=="failed")
print("Meridian helper self-tests passed")
#else
print(perform(CommandLine.arguments.dropFirst().first ?? ""))
#endif
