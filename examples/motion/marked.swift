import Cocoa

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let launch = UUID().uuidString
let runtime = UUID().uuidString
let external = CommandLine.arguments.last == "--ax"

final class Panel: NSObject, NSWindowDelegate {
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 360, height: 140),
                          styleMask: [.titled], backing: .buffered, defer: false)
    let button = NSButton(frame: NSRect(x: 50, y: 46, width: 110, height: 36))
    let identity = UUID().uuidString
    var version = 1 { didSet { publishVersion() } }
    var armed: Int?
    func publishVersion() { button.setAccessibilityIdentifier(identity + ":" + String(version)) }
    var clicks: [String] = []
    var scope: [String: String] {
        ["runtime": runtime, "processInstance": launch, "windowInstance": identity]
    }
    var target: String { button.title.lowercased() }
    override init() {
        super.init()
        window.title = "Numbered control fixture"
        window.delegate = self
        window.center()
        button.title = "Open"
        publishVersion()
        button.target = self
        button.action = #selector(toggle(_:))
        window.contentView!.addSubview(button)
        let other = NSButton(frame: NSRect(x: 200, y: 46, width: 110, height: 36))
        other.title = "Other"
        other.setAccessibilityIdentifier("other")
        window.contentView!.addSubview(other)
    }
    func windowDidResignKey(_ notification: Notification) { version += 1 }
    @objc func toggle(_ sender: NSButton) {
        if external {
            guard armed == version, window.isKeyWindow else { return }
            armed = nil
        }
        clicks.append(target)
        button.title = target == "open" ? "Close" : "Open"
        version += 1
    }
    func capture(_ marked: Bool) -> [String: Any] {
        let view = window.contentView!, bounds = view.bounds
        let controls = view.subviews.compactMap { $0 as? NSButton }.map { b -> [String: Any] in
            let r = b.frame
            return ["id": b.title.lowercased(), "count": 1, "visible": !b.isHidden, "disabled": !b.isEnabled,
                    "rect": ["x": r.minX, "y": bounds.maxY - r.maxY, "width": r.width, "height": r.height]]
        }
        let space: [String: Any] = ["origin": "window", "unit": "pt", "width": bounds.width,
                                    "height": bounds.height, "pixelScale": window.backingScaleFactor]
        var frame: [String: Any] = ["scope": scope, "revision": String(version),
                                    "raw": ["space": space, "controls": controls] as [String: Any]]
        if marked, let bitmap = view.bitmapImageRepForCachingDisplay(in: bounds) {
            view.cacheDisplay(in: bounds, to: bitmap)
            frame["image"] = bitmap.representation(using: .png, properties: [:])?.base64EncodedString()
        }
        return frame
    }
}

let a = Panel(), b = Panel()
func respond(_ data: [String: Any]) {
    // Session observations are compared by serialized value across reads.
    let bytes = try! JSONSerialization.data(withJSONObject: data, options: [.sortedKeys])
    FileHandle.standardOutput.write(bytes + Data([10]))
}
func handle(_ request: [String: Any]) -> [String: Any] {
    let op = request["op"] as? String
    if op == "counts" { return ["a": a.clicks, "b": b.clicks] }
    if external && op == "arm" {
        guard a.window.isKeyWindow, request["revision"] as? String == String(a.version),
              request["id"] as? String == a.target else { return ["armed": false] }
        a.armed = a.version
        return ["armed": true]
    }
    if op == "focusA" { a.window.makeKeyAndOrderFront(nil) }
    if op == "focusB" { b.window.makeKeyAndOrderFront(nil) }
    if external { return ["scope": a.window.isKeyWindow ? a.scope : b.scope] }
    guard let panel = [a,b].first(where: { $0.window.isKeyWindow && $0.window.isVisible }) else {
        return ["error": "No active fixture window"]
    }
    if op == "click" {
        // Validate on the same main-thread turn as the native button action.
        guard request["scope"] as? [String: String] == panel.scope,
              request["revision"] as? String == String(panel.version), request["id"] as? String == panel.target,
              panel.button.isEnabled, !panel.button.isHidden else { return ["sent": false] }
        panel.button.performClick(nil)
        return ["sent": true]
    }
    return panel.capture(op == "marked")
}

b.window.orderFront(nil)
a.window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
Timer.scheduledTimer(withTimeInterval: 0.4, repeats: false) { _ in
    respond(["scope": a.scope, "window": a.window.windowNumber])
    DispatchQueue.global().async {
        while let line = readLine() {
            DispatchQueue.main.sync {
                guard let request = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else { return }
                respond(handle(request))
            }
        }
        DispatchQueue.main.async { app.terminate(nil) }
    }
}
Timer.scheduledTimer(withTimeInterval: 45, repeats: false) { _ in app.terminate(nil) }
app.run()
