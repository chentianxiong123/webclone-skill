import Cocoa

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}
func attr(_ node: AXUIElement, _ key: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(node, key as CFString, &value) == .success else { return nil }
    return value
}
func rect(_ node: AXUIElement) -> CGRect? {
    guard let p = attr(node, "AXPosition"), let s = attr(node, "AXSize"),
          CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
    var point = CGPoint.zero, size = CGSize.zero
    guard AXValueGetValue(p as! AXValue, .cgPoint, &point), AXValueGetValue(s as! AXValue, .cgSize, &size),
          size.width > 0, size.height > 0 else { return nil }
    return CGRect(origin: point, size: size)
}
let args = CommandLine.arguments
let isNumbered = args.count == 5 && args[3] == "--numbered"
guard isNumbered || args.count == 6, let pid = Int32(args[1]), pid > 0,
      AXIsProcessTrusted() else { fail("Expected AX permission and valid window arguments") }
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 0.25)
guard let win = attr(app, "AXFocusedWindow") else { fail("No focused AX window") }
let window = win as! AXUIElement
func active() -> Bool {
    guard let current = attr(app, "AXFocusedWindow") else { return false }
    return CFEqual(current, window) && attr(window, "AXTitle") as? String == args[2] &&
        NSWorkspace.shared.frontmostApplication?.processIdentifier == pid
}
func find(_ id: String) -> AXUIElement? {
    let children = attr(window, "AXChildren") as? [AXUIElement] ?? []
    let hits = children.filter { attr($0, "AXIdentifier") as? String == id }
    return hits.count == 1 ? hits[0] : nil
}
func hit(_ element: AXUIElement, _ r: CGRect) -> Bool {
    var found: AXUIElement?
    return AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(r.midX), Float(r.midY), &found) == .success &&
        found.map { CFEqual($0, element) } == true
}
// Keep the original AX window and element references for the entire numbered run.
func numbered(_ identity: String) -> Never {
    guard CGPreflightScreenCaptureAccess(), active(), let primary = find(identity + ":1"),
          let other = find("other") else { fail("Expected screen access and bound AX buttons") }
    func capture() -> [String: Any]? {
        guard active(), let bounds = rect(window), let key = attr(primary, "AXIdentifier") as? String,
              key.hasPrefix(identity + ":") else { return nil }
        var rows = [[String: Any]]()
        for (node, identifier) in [(primary, key), (other, "other")] {
            guard let current = find(identifier), CFEqual(current, node),
                  attr(node, "AXRole") as? String == "AXButton",
                  let title = attr(node, "AXTitle") as? String, let enabled = attr(node, "AXEnabled") as? Bool,
                  let r = rect(node), bounds.contains(r), hit(node, r) else { return nil }
            rows.append(["id": title.lowercased(), "visible": true, "disabled": !enabled, "count": 1,
                         "rect": ["x": r.minX - bounds.minX, "y": r.minY - bounds.minY, "width": r.width, "height": r.height]])
        }
        guard active(), rect(window) == bounds, attr(primary, "AXIdentifier") as? String == key else { return nil }
        let space: [String: Any] = ["origin": "window", "unit": "pt", "width": bounds.width, "height": bounds.height]
        return ["revision": String(key.dropFirst(identity.count + 1)), "raw": ["space": space, "controls": rows] as [String: Any]]
    }
    func reply(_ value: [String: Any]) {
        let data = try! JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
        FileHandle.standardOutput.write(data + Data([10]))
    }
    reply(["ready": true])
    while let line = readLine() {
        guard let request = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else { fail("Invalid request") }
        if request["op"] as? String == "read" {
            reply(capture() ?? ["unbound": true])
            continue
        }
        guard request["op"] as? String == "click", let revision = request["revision"] as? String,
              let id = request["id"] as? String, ["open", "close"].contains(id),
              let frame = capture(), frame["revision"] as? String == revision,
              (attr(primary, "AXTitle") as? String)?.lowercased() == id,
              attr(primary, "AXEnabled") as? Bool == true, active() else { reply(["sent": false]); continue }
        guard AXUIElementPerformAction(primary, kAXPressAction as CFString) == .success else { fail("AXPress outcome unknown") }
        reply(["sent": true])
    }
    exit(0)
}
if isNumbered { numbered(args[4]) }
guard let duration = Double(args[5]), (100...30000).contains(duration) else { fail("Invalid duration") }
guard active(), let trigger = find(args[3]), let watch = find(args[4]),
      attr(trigger, "AXRole") as? String == "AXButton", attr(trigger, "AXEnabled") as? Bool == true,
      let button = rect(trigger), let bounds = rect(window), bounds.contains(button) else { fail("Window or controls not ready") }
func sample() -> [String: Any] {
    guard active(), let w = rect(window), let current = find(args[4]), CFEqual(current, watch),
          let r = rect(watch), w.contains(r), hit(watch, r) else { return ["issue": "UNCONFIRMED_AX_GEOMETRY"] }
    return ["space": ["width": w.width, "height": w.height, "origin": "window", "unit": "pt"] as [String: Any],
            "rect": ["x": r.minX - w.minX, "y": r.minY - w.minY, "width": r.width, "height": r.height]]
}
var initial = sample()
initial["ms"] = 0
guard initial["rect"] != nil, hit(trigger, button), rect(trigger) == button, active() else { fail("AX preflight failed") }
var frames = [initial]
let clock = ProcessInfo.processInfo
let start = clock.systemUptime
// AXPress may wait through the button highlight. Keep sampling during that wait.
let pressed = DispatchSemaphore(value: 0)
DispatchQueue.global(qos: .userInitiated).async {
    guard AXUIElementPerformAction(trigger, kAXPressAction as CFString) == .success else { fail("AXPress failed") }
    pressed.signal()
}
repeat {
    Thread.sleep(forTimeInterval: 0.013)
    var frame = sample()
    let ms = (clock.systemUptime - start) * 1000
    frame["ms"] = ms
    frames.append(frame)
    if ms >= duration { break }
} while true
guard pressed.wait(timeout: .now() + 1) == .success else { fail("AXPress timeout") }
let raw: [String: Any] = ["platform": "macos", "adapter": "AXPress", "action": ["kind": "click", "click": args[3]],
                          "watch": args[4], "frames": frames]
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: raw))
