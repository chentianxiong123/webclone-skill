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
guard args.count == 6, let pid = Int32(args[1]), pid > 0, let duration = Double(args[5]),
      (100...30000).contains(duration), AXIsProcessTrusted() else { fail("Expected AX permission and pid, title, click ID, watch ID, duration") }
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
guard active(), let trigger = find(args[3]), let watch = find(args[4]),
      attr(trigger, "AXRole") as? String == "AXButton", attr(trigger, "AXEnabled") as? Bool == true,
      let button = rect(trigger), let bounds = rect(window), bounds.contains(button) else { fail("Window or controls not ready") }
func hit(_ element: AXUIElement, _ r: CGRect) -> Bool {
    var found: AXUIElement?
    return AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(r.midX), Float(r.midY), &found) == .success &&
        found.map { CFEqual($0, element) } == true
}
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
