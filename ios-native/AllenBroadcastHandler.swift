import CoreImage
import ReplayKit
import UIKit

/// ReplayKit Broadcast Upload Extension for system-wide vertical screen capture across all iOS apps.
/// Works on a Free Apple ID (Personal Team) because it streams directly to `/api/ios-screen-frame`
/// using `AllenConfig.relayKey` — ZERO App Groups entitlement required!
final class AllenBroadcastHandler: RPBroadcastSampleHandler {
    private let ciContext = CIContext(options: [.useSoftwareRenderer: false])
    private let uploadSession: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 4
        config.timeoutIntervalForResource = 5
        return URLSession(configuration: config)
    }()

    private var lastFrameTime: CFTimeInterval = 0
    private var isUploading = false

    override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
        guard sampleBufferType == .video else { return }

        // Cap at 1 FPS and skip if previous upload is still in flight (keeps memory well under iOS 50MB extension limit)
        let now = CACurrentMediaTime()
        guard now - lastFrameTime >= 1.0, !isUploading else { return }
        lastFrameTime = now

        guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }

        let jpegData: Data? = autoreleasepool {
            let ciImage = CIImage(cvPixelBuffer: pixelBuffer)
            guard let cgImage = ciContext.createCGImage(ciImage, from: ciImage.extent) else { return nil }

            // Render vertical rectangle (540x960) JPEG for Allen Live
            let targetSize = CGSize(width: 540, height: 960)
            let renderer = UIGraphicsImageRenderer(size: targetSize)
            return renderer.jpegData(withCompressionQuality: 0.65) { ctx in
                UIColor.black.setFill()
                ctx.fill(CGRect(origin: .zero, size: targetSize))
                let uiImage = UIImage(cgImage: cgImage)
                let scale = min(targetSize.width / uiImage.size.width, targetSize.height / uiImage.size.height)
                let drawW = uiImage.size.width * scale
                let drawH = uiImage.size.height * scale
                let rect = CGRect(
                    x: (targetSize.width - drawW) / 2,
                    y: (targetSize.height - drawH) / 2,
                    width: drawW,
                    height: drawH
                )
                uiImage.draw(in: rect)
            }
        }

        guard let jpegData else { return }
        uploadFrame(jpegData)
    }

    private func uploadFrame(_ jpegData: Data) {
        guard let body = try? JSONSerialization.data(withJSONObject: [
            "data": jpegData.base64EncodedString()
        ]) else { return }

        var request = URLRequest(url: AllenConfig.screenFrameEndpoint)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(AllenConfig.relayKey)", forHTTPHeaderField: "Authorization")
        request.httpBody = body

        isUploading = true
        uploadSession.dataTask(with: request) { [weak self] _, _, _ in
            self?.isUploading = false
        }.resume()
    }
}
