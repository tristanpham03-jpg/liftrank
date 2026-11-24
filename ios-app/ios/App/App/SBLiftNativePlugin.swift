import UIKit
import Capacitor

/// Native features the website asks for through Capacitor's bridge (see src/lib/native.ts in the website).
/// Registered by MainViewController; available only inside the SBLift app.
@objc(SBLiftNativePlugin)
public class SBLiftNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SBLiftNativePlugin"
    public let jsName = "SBLiftNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise)
    ]

    /// Largest file the site may hand over for sharing (a PR card is a few hundred KB).
    private static let maxBytes = 15 * 1024 * 1024

    /// Shares a file the page made (e.g. a PR card image) through the iOS share sheet.
    /// Options: data (base64), fileName. Resolves { completed: Bool }.
    @objc func shareFile(_ call: CAPPluginCall) {
        guard let encoded = call.getString("data"),
              let data = Data(base64Encoded: encoded),
              !data.isEmpty, data.count <= Self.maxBytes else {
            call.reject("Invalid file")
            return
        }
        let name = Self.safeFileName(call.getString("fileName"))
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("share", isDirectory: true)
        let fileURL = dir.appendingPathComponent(name)
        do {
            // One shared file at a time: clear the previous one.
            try? FileManager.default.removeItem(at: dir)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try data.write(to: fileURL, options: [.atomic, .completeFileProtection])
        } catch {
            call.reject("Couldn't prepare the file")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.bridge?.viewController else {
                call.reject("Not ready")
                return
            }
            let sheet = UIActivityViewController(activityItems: [fileURL], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, completed, _, error in
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["completed": completed])
                }
            }
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = presenter.view
                popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.maxY, width: 0, height: 0)
            }
            presenter.present(sheet, animated: true)
        }
    }

    /// Letters, digits, dot, dash and underscore only; never a path.
    static func safeFileName(_ raw: String?) -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "._-"))
        let cleaned = String((raw ?? "").unicodeScalars.filter { allowed.contains($0) }.map(Character.init))
            .trimmingCharacters(in: CharacterSet(charactersIn: "."))
        return cleaned.isEmpty ? "SBLift.png" : String(cleaned.prefix(80))
    }
}
