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
guard [3, 5].contains(args.count), AXIsProcessTrusted(), CGPreflightScreenCaptureAccess() else {
    fail("Requires Accessibility and Screen Recording permissions")
}
guard let owner = NSWorkspace.shared.frontmostApplication, owner.bundleIdentifier == args[1] else {
    fail("Requested application is not frontmost")
}
let pid = owner.processIdentifier
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 0.35)
guard let focused = attr(app, "AXFocusedWindow") else { fail("No focused window") }
let window = focused as! AXUIElement
guard let bounds = rect(window) else { fail("No window bounds") }

// Only use a unique on-screen window owned by the selected process. Never capture the display.
func windowID() -> Int {
    guard !owner.isTerminated, NSWorkspace.shared.frontmostApplication?.processIdentifier == pid,
          let current = attr(app, "AXFocusedWindow"), CFEqual(current, window), rect(window) == bounds,
          let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
            as? [[String: Any]] else { fail("Window changed") }
    let matches = windows.compactMap { row -> Int? in
        guard row[kCGWindowOwnerPID as String] as? Int32 == pid, row[kCGWindowLayer as String] as? Int == 0,
              let box = row[kCGWindowBounds as String] as? [String: Any],
              let r = CGRect(dictionaryRepresentation: box as CFDictionary), r == bounds else { return nil }
        return row[kCGWindowNumber as String] as? Int
    }
    guard matches.count == 1, matches[0] > 0 else { fail("No unique window matching AX bounds") }
    return matches[0]
}

let roles: Set<String> = ["AXButton", "AXCheckBox", "AXRadioButton", "AXPopUpButton", "AXMenuButton",
    "AXSlider", "AXTextField", "AXComboBox", "AXLink", "AXDisclosureTriangle", "AXSwitch", "AXIncrementor"]
func scan() -> Data {
    var controls = [[String: Any]](), visited = 0, truncated = false
    func visit(_ node: AXUIElement, _ depth: Int) {
        if visited >= 1500 || controls.count >= 512 || depth > 24 { truncated = true; return }
        visited += 1
        if let role = attr(node, "AXRole") as? String, roles.contains(role) {
            var item: [String: Any] = ["role": role]
            if let r = rect(node) {
                item["rect"] = ["x": r.minX - bounds.minX, "y": r.minY - bounds.minY, "width": r.width, "height": r.height]
            }
            if let enabled = attr(node, "AXEnabled") as? Bool { item["disabled"] = !enabled }
            if let hidden = attr(node, "AXHidden") as? Bool, hidden { item["hidden"] = true }
            // Avoid input values and document text. Labels and pixels can still be private.
            if role != "AXTextField" && role != "AXComboBox" {
                for key in ["AXTitle", "AXDescription"] {
                    if let name = attr(node, key) as? String, !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        item["label"] = String(name.prefix(120)); break
                    }
                }
            }
            controls.append(item)
        }
        for child in attr(node, "AXChildren") as? [AXUIElement] ?? [] {
            visit(child, depth + 1)
            if truncated { break }
        }
    }
    visit(window, 0)
    let result: [String: Any] = ["bundle": args[1], "width": bounds.width, "height": bounds.height,
                                 "visited": visited, "truncated": truncated, "controls": controls]
    return try! JSONSerialization.data(withJSONObject: result, options: [.sortedKeys])
}
let id = windowID()
func capture(_ path: String) throws -> Data? {
    guard windowID() == id else { fail("Window changed between samples") }
    let before = scan()
    guard windowID() == id else { fail("Window changed before capture") }
    let process = Process()
    process.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    process.arguments = ["-x", "-o", "-l", String(id), path]
    try process.run()
    process.waitUntilExit()
    guard process.terminationStatus == 0 else { fail("Window capture failed") }
    guard windowID() == id else { fail("Window changed during capture") }
    let stable = scan() == before
    guard windowID() == id else { fail("Window changed during verification") }
    if !stable {
        try FileManager.default.removeItem(atPath: path)
        return nil
    }
    return before
}

if args.count == 3 {
    guard let data = try capture(args[2]) else { fail("AX state changed during capture") }
    FileHandle.standardOutput.write(data)
} else {
    guard let count = Int(args[3]), (2...20).contains(count),
          let gap = Int(args[4]), (100...5000).contains(gap) else { fail("Invalid sampling limits") }
    let start = ProcessInfo.processInfo.systemUptime
    for i in 0..<count {
        if i > 0 { Thread.sleep(forTimeInterval: Double(gap) / 1000) }
        let stem = args[2] + "/f" + String(i)
        var retries = 0
        var sample = try capture(stem + ".png")
        while sample == nil && retries < 2 {
            retries += 1
            Thread.sleep(forTimeInterval: 0.15)
            sample = try capture(stem + ".png")
        }
        guard let data = sample else { fail("AX state did not stabilize") }
        try data.write(to: URL(fileURLWithPath: stem + ".json"), options: .withoutOverwriting)
        print(Int((ProcessInfo.processInfo.systemUptime - start) * 1000), retries)
    }
}
