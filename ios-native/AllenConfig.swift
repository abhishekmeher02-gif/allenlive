import Foundation

/// Shared config compiled into BOTH `AllenLive` (main app) and `AllenBroadcastExtension`.
enum AllenConfig {
    /// Publicly reachable Allen Live HTTPS URL (do NOT add a trailing slash).
    static let serverBaseURL = "https://vaniflow.ai.studio"

    /// Replaced automatically during GitHub Actions cloud build (or set manually in Xcode).
    /// Must be at least 12 characters. Both main app and broadcast extension share this compiled value,
    /// so NO paid Apple App Groups entitlement is needed!
    static let relayKey = "REPLACE_WITH_YOUR_OWN_SECRET_KEY"

    /// Automatically detects the embedded Broadcast Extension bundle ID (works even after Sideloadly re-signs!).
    static var broadcastExtensionBundleID: String {
        if let pluginsURL = Bundle.main.builtInPlugInsURL,
           let items = try? FileManager.default.contentsOfDirectory(
               at: pluginsURL,
               includingPropertiesForKeys: nil
           ) {
            for item in items where item.pathExtension == "appex" {
                if let bundleID = Bundle(url: item)?.bundleIdentifier {
                    return bundleID
                }
            }
        }
        return "\(Bundle.main.bundleIdentifier ?? "com.allenlive.app").AllenBroadcastExtension"
    }

    static var webAppURL: URL {
        URL(string: "\(serverBaseURL)/?nativeIos=1")!
    }

    static var wsLiveURL: URL {
        let wsBase = serverBaseURL
            .replacingOccurrences(of: "https://", with: "wss://")
            .replacingOccurrences(of: "http://", with: "ws://")
        return URL(string: "\(wsBase)/ws/live")!
    }

    static var screenFrameEndpoint: URL {
        URL(string: "\(serverBaseURL)/api/ios-screen-frame")!
    }
}
