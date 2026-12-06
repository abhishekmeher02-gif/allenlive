import CoreImage
import ReplayKit
import UIKit

final class SampleHandler: RPBroadcastSampleHandler {
    private let appGroupId = "group.com.allenlive.app"
    private let ciContext = CIContext()
    private var lastFrameTimestamp: TimeInterval = 0

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        let defaults = UserDefaults(suiteName: appGroupId)
        defaults?.set(true, forKey: "broadcast_active")
        defaults?.set(Date().timeIntervalSince1970, forKey: "broadcast_updated_at")
    }

    override func broadcastFinished() {
        let defaults = UserDefaults(suiteName: appGroupId)
        defaults?.set(false, forKey: "broadcast_active")
    }

    override func processSampleBuffer(
        _ sampleBuffer: CMSampleBuffer,
        with sampleBufferType: RPSampleBufferType
    ) {
        guard sampleBufferType == .video else { return }

        let now = Date().timeIntervalSince1970
        // Cap screen capture to 1 FPS for Gemini Live API
        guard now - lastFrameTimestamp >= 0.95 else { return }
        lastFrameTimestamp = now

        guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        let ciImage = CIImage(cvPixelBuffer: pixelBuffer)

        // Downscale to max 960px width to keep frames fast and lightweight
        let maxDim: CGFloat = 960
        let extent = ciImage.extent
        let scale = min(1.0, maxDim / max(extent.width, extent.height))
        let scaled = ciImage.transformed(by: CGAffineTransform(scaleX: scale, y: scale))

        guard let cgImage = ciContext.createCGImage(scaled, from: scaled.extent) else { return }
        let image = UIImage(cgImage: cgImage)
        guard let jpegData = image.jpegData(compressionQuality: 0.65) else { return }

        if let containerURL = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: appGroupId
        ) {
            let fileURL = containerURL.appendingPathComponent("latest_broadcast_frame.jpg")
            try? jpegData.write(to: fileURL, options: .atomic)

            let defaults = UserDefaults(suiteName: appGroupId)
            defaults?.set(true, forKey: "broadcast_active")
            defaults?.set(now, forKey: "broadcast_updated_at")
        }
    }
}
