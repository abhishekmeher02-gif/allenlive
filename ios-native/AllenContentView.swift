import AVFoundation
import ReplayKit
import SwiftUI

/// Drop-in SwiftUI screen for the Xcode iOS app (`ContentView.swift`).
struct AllenContentView: View {
    @StateObject private var client = AllenLiveClient()
    @State private var typedMessage = ""

    var body: some View {
        ZStack {
            Color(red: 0.04, green: 0.04, blue: 0.06).ignoresSafeArea()

            VStack(spacing: 16) {
                HStack {
                    Text("Allen Live")
                        .font(.title2.bold())
                        .foregroundColor(.white)
                    Spacer()
                    Text(client.isConnected ? "LIVE" : client.isConnecting ? "CONNECTING..." : "IDLE")
                        .font(.caption.bold())
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(client.isConnected ? Color.green.opacity(0.2) : Color.white.opacity(0.08))
                        .foregroundColor(client.isConnected ? .green : .gray)
                        .cornerRadius(8)
                }

                if let err = client.errorMessage {
                    Text(err)
                        .font(.caption)
                        .foregroundColor(.red)
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.red.opacity(0.12))
                        .cornerRadius(10)
                }

                if client.isCameraOn {
                    VStack(spacing: 8) {
                        CameraPreviewLayerView(session: client.captureSession)
                            .frame(width: 180, height: 180)
                            .clipShape(RoundedRectangle(cornerRadius: 16))
                            .overlay(
                                RoundedRectangle(cornerRadius: 16)
                                    .stroke(Color.white.opacity(0.15), lineWidth: 1)
                            )

                        HStack(spacing: 10) {
                            Button("Flip") { client.flipCamera() }
                                .buttonStyle(.bordered)
                            if client.isBackCamera {
                                Button(client.isWideCamera ? "0.5x Wide" : "1x") {
                                    client.toggleWideCamera()
                                }
                                .buttonStyle(.bordered)
                            }
                        }
                        .font(.caption)
                    }
                }

                VStack(alignment: .leading, spacing: 8) {
                    if !client.liveUserSubtitle.isEmpty {
                        Text("You: \(client.liveUserSubtitle)")
                            .font(.subheadline)
                            .foregroundColor(.white.opacity(0.85))
                    }
                    if !client.liveAllenSubtitle.isEmpty {
                        Text("Allen: \(client.liveAllenSubtitle)")
                            .font(.subheadline.weight(.medium))
                            .foregroundColor(.cyan)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding()
                .background(Color.white.opacity(0.05))
                .cornerRadius(14)

                Spacer()

                HStack(spacing: 12) {
                    Button {
                        if client.isConnected {
                            client.stopLive()
                        } else {
                            client.startLive()
                        }
                    } label: {
                        Text(client.isConnected ? "End Live" : "Start Live")
                            .font(.headline)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .background(client.isConnected ? Color.red : Color.cyan)
                            .foregroundColor(.black)
                            .cornerRadius(14)
                    }

                    Button {
                        client.toggleCamera()
                    } label: {
                        Image(systemName: client.isCameraOn ? "video.fill" : "video")
                            .padding(14)
                            .background(Color.white.opacity(0.1))
                            .foregroundColor(.white)
                            .cornerRadius(14)
                    }

                    BroadcastPickerRepresentable()
                        .frame(width: 50, height: 50)
                        .background(Color.white.opacity(0.1))
                        .cornerRadius(14)
                }

                HStack {
                    TextField("Silent type to Allen...", text: $typedMessage)
                        .textFieldStyle(.roundedBorder)
                    Button("Send") {
                        client.sendText(typedMessage)
                        typedMessage = ""
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(!client.isConnected || typedMessage.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .padding()
        }
    }
}

private struct BroadcastPickerRepresentable: UIViewRepresentable {
    func makeUIView(context: Context) -> RPSystemBroadcastPickerView {
        let picker = RPSystemBroadcastPickerView(frame: CGRect(x: 0, y: 0, width: 50, height: 50))
        picker.preferredExtension = AllenConfig.broadcastExtensionBundleID
        picker.showsMicrophoneButton = false
        return picker
    }

    func updateUIView(_ uiView: RPSystemBroadcastPickerView, context: Context) {}
}

private struct CameraPreviewLayerView: UIViewRepresentable {
    let session: AVCaptureSession

    func makeUIView(context: Context) -> PreviewUIView {
        let view = PreviewUIView()
        view.videoPreviewLayer.session = session
        view.videoPreviewLayer.videoGravity = .resizeAspectFill
        return view
    }

    func updateUIView(_ uiView: PreviewUIView, context: Context) {}

    final class PreviewUIView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var videoPreviewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }
}
