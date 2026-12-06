import ReplayKit
import SwiftUI
import WebKit

/// Full-screen WKWebView shell displaying the exact Allen Live UI, paired with
/// native Background Audio + ReplayKit System Broadcast Picker.
struct AllenContentView: View {
    @StateObject private var client = AllenLiveClient()

    var body: some View {
        ZStack {
            Color(red: 8.0 / 255.0, green: 12.0 / 255.0, blue: 21.0 / 255.0)
                .ignoresSafeArea()

            AllenWebViewContainer(client: client)
                .ignoresSafeArea(edges: .bottom)

            // Hidden ReplayKit system picker triggered programmatically when user taps Share Screen in Web UI
            HiddenBroadcastPicker(client: client)
                .frame(width: 1, height: 1)
                .opacity(0.015)
                .allowsHitTesting(false)
        }
        .preferredColorScheme(.dark)
    }
}

private struct AllenWebViewContainer: UIViewRepresentable {
    let client: AllenLiveClient

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.websiteDataStore = .default()
        config.userContentController.add(client, name: "allenNative")

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.uiDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 8.0 / 255.0, green: 12.0 / 255.0, blue: 21.0 / 255.0, alpha: 1.0)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        client.webView = webView
        webView.load(URLRequest(url: AllenConfig.webAppURL))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKUIDelegate {
        @available(iOS 15.0, *)
        func webView(
            _ webView: WKWebView,
            requestMediaCapturePermissionFor origin: WKSecurityOrigin,
            initiatedByFrame frame: WKFrameInfo,
            type: WKMediaCaptureType,
            decisionHandler: @escaping (WKPermissionDecision) -> Void
        ) {
            decisionHandler(.grant)
        }
    }
}

private struct HiddenBroadcastPicker: UIViewRepresentable {
    let client: AllenLiveClient

    func makeUIView(context: Context) -> RPSystemBroadcastPickerView {
        let picker = RPSystemBroadcastPickerView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
        picker.preferredExtension = AllenConfig.broadcastExtensionBundleID
        picker.showsMicrophoneButton = false
        client.broadcastPicker = picker
        return picker
    }

    func updateUIView(_ uiView: RPSystemBroadcastPickerView, context: Context) {
        uiView.preferredExtension = AllenConfig.broadcastExtensionBundleID
    }
}
