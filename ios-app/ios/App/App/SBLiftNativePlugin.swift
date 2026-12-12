import UIKit
import Capacitor
import Photos

/// Native features the website asks for through Capacitor's bridge (see src/lib/native.ts in the website).
/// Registered by MainViewController; available only inside the SBLift app.
@objc(SBLiftNativePlugin)
public class SBLiftNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SBLiftNativePlugin"
    public let jsName = "SBLiftNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveVideos", returnType: CAPPluginReturnPromise)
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

    /// Most videos the site may ask to save at once (its own limit is the same).
    private static let maxVideos = 50

    /// Saves your recordings to Photos (video library: Select → Save). Options: items [{ url, fileName }],
    /// short-lived https download links the site signed for your own videos. Asks for add-only Photos access.
    /// Resolves { saved: Int }; rejects "denied" when Photos access is refused.
    @objc func saveVideos(_ call: CAPPluginCall) {
        let raw = call.getArray("items", JSObject.self) ?? []
        let items: [(URL, String)] = raw.compactMap { item in
            guard let s = item["url"] as? String, let url = URL(string: s), url.scheme == "https" else { return nil }
            return (url, Self.safeFileName(item["fileName"] as? String, fallback: "SBLift.mp4"))
        }
        guard !items.isEmpty, items.count == raw.count, items.count <= Self.maxVideos else {
            call.reject("Invalid request")
            return
        }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                call.reject("denied")
                return
            }
            Task {
                let dir = FileManager.default.temporaryDirectory.appendingPathComponent("save-videos", isDirectory: true)
                try? FileManager.default.removeItem(at: dir)
                try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                defer { try? FileManager.default.removeItem(at: dir) }
                var saved = 0
                for (url, name) in items {
                    do {
                        let (tmp, response) = try await URLSession.shared.download(from: url)
                        guard (response as? HTTPURLResponse)?.statusCode == 200 else { continue }
                        let file = dir.appendingPathComponent(name)
                        try? FileManager.default.removeItem(at: file)
                        try FileManager.default.moveItem(at: tmp, to: file)
                        try await PHPhotoLibrary.shared().performChanges {
                            PHAssetCreationRequest.forAsset().addResource(with: .video, fileURL: file, options: nil)
                        }
                        try? FileManager.default.removeItem(at: file)
                        saved += 1
                    } catch {
                        continue
                    }
                }
                if saved == 0 {
                    call.reject("Couldn't save the videos")
                } else {
                    call.resolve(["saved": saved])
                }
            }
        }
    }

    /// Letters, digits, dot, dash and underscore only; never a path.
    static func safeFileName(_ raw: String?, fallback: String = "SBLift.png") -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "._-"))
        let cleaned = String((raw ?? "").unicodeScalars.filter { allowed.contains($0) }.map(Character.init))
            .trimmingCharacters(in: CharacterSet(charactersIn: "."))
        return cleaned.isEmpty ? fallback : String(cleaned.prefix(80))
    }
}
