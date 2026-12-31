import Cocoa

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 500, height: 180),
                      styleMask: [.titled], backing: .buffered, defer: false)
window.title = "Motion AX fixture"
window.center()
let movingPanel = NSButton(frame: NSRect(x: 20, y: 25, width: 100, height: 40))
movingPanel.title = "Panel"
movingPanel.setAccessibilityIdentifier("panel")
let mode = CommandLine.arguments.last!
class Handler: NSObject {
    @objc func start(_ sender: NSButton) {
        sender.isEnabled = false
        let start = ProcessInfo.processInfo.systemUptime
        Timer.scheduledTimer(withTimeInterval: 1.0 / 60, repeats: true) { timer in
            let t = min(1, (ProcessInfo.processInfo.systemUptime - start) / 0.5)
            let distance = mode == "bounce" ? min(400 * t, 400 - 250 * t) : 150 * t
            movingPanel.setFrameOrigin(NSPoint(x: 20 + distance, y: 25))
            if t >= 1 { timer.invalidate() }
        }
    }
}
let handler = Handler()
let trigger = NSButton(title: "Open", target: handler, action: #selector(Handler.start(_:)))
trigger.setAccessibilityIdentifier("open")
trigger.frame = NSRect(x: 20, y: 100, width: 100, height: 40)
window.contentView!.addSubview(trigger)
window.contentView!.addSubview(movingPanel)
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
print("ready")
fflush(stdout)
Timer.scheduledTimer(withTimeInterval: 45, repeats: false) { _ in app.terminate(nil) }
app.run()
