import AVFoundation
import Combine
import CoreImage
import Foundation
import UIKit

@MainActor
final class AllenLiveManager: NSObject, ObservableObject {
    // Replace with your published AI Studio App host (without https://)
    // Example: "ais-pre-5dcvlctsoqnh5nwyapwjx6-1006972684222.asia-east1.run.app"
    static let serverHost = "ais-pre-5dcvlctsoqnh5nwyapwjx6-1006972684222.asia-east1.run.app"
    static let appGroupId = "group.com.allenlive.app"
    static let broadcastExtensionBundleId = "com.allenlive.app.broadcast"

    @Published var isConnected = false
    @Published var isConnecting = false
    @Published var statusText = "Offline"
    @Published var errorMessage: String?

    @Published var micOn = true
    @Published var cameraOn = false
    @Published var isFrontCamera = true
    @Published var isScreenBroadcasting = false

    @Published var expression = "neutral"
    @Published var userSubtitle = ""
    @Published var allenSubtitle = ""
    @Published var latestCameraImage: UIImage?

    private var webSocketTask: URLSessionWebSocketTask?
    private var urlSession: URLSession?

    private let audioEngine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
    private var playbackFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 24000, channels: 1, interleaved: false)!
    private var micConverter: AVAudioConverter?
    private let targetInputFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: false)!

    private var captureSession: AVCaptureSession?
    private var videoOutput: AVCaptureVideoDataOutput?
    private let videoQueue = DispatchQueue(label: "com.allenlive.camera.queue")
    private let ciContext = CIContext()
    private var latestCameraFrame: UIImage?
    private var frameTimer: Timer?

    private var currentUserTurn = ""
    private var currentAllenTurn = ""
    private var userTurnActive = false
    private var allenTurnActive = false

    func startLive(voiceName: String = "Puck") {
        guard !isConnected && !isConnecting else { return }
        isConnecting = true
        statusText = "Connecting..."
        errorMessage = nil

        do {
            try configureBackgroundAudioSession()
            try startAudioEngine()
        } catch {
            errorMessage = "Audio setup failed: \(error.localizedDescription)"
            isConnecting = false
            statusText = "Error"
            return
        }

        guard let url = URL(string: "wss://\(Self.serverHost)/ws/live") else {
            errorMessage = "Invalid server URL."
            isConnecting = false
            statusText = "Error"
            return
        }

        let session = URLSession(configuration: .default)
        self.urlSession = session
        let task = session.webSocketTask(with: url)
        self.webSocketTask = task
        task.resume()

        sendJSON(["type": "start", "voiceName": voiceName])
        receiveLoop()
        startFrameBroadcastLoop()
    }

    func stopLive() {
        frameTimer?.invalidate()
        frameTimer = nil

        sendJSON(["type": "stop"])
        webSocketTask?.cancel(with: .goingAway, reason: nil)
        webSocketTask = nil
        urlSession?.invalidateAndCancel()
        urlSession = nil

        stopAudioEngine()
        stopCamera()

        isConnected = false
        isConnecting = false
        statusText = "Offline"
    }

    func sendTextPrompt(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        if !isConnected {
            startLive()
        }
        playerNode.stop()
        playerNode.play()
        userSubtitle = trimmed
        sendJSON(["type": "text", "text": trimmed])
    }

    func toggleMic() {
        micOn.toggle()
        if !micOn {
            sendJSON(["type": "audio_end"])
        }
    }

    func toggleCamera() {
        if cameraOn {
            stopCamera()
        } else {
            startCamera()
        }
    }

    func flipCamera() {
        isFrontCamera.toggle()
        if cameraOn {
            stopCamera()
            startCamera()
        }
    }

    // MARK: - Background Audio Session (Keeps Voice + Mic Active Across Apps)

    private func configureBackgroundAudioSession() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(
            .playAndRecord,
            mode: .voiceChat,
            options: [.defaultToSpeaker, .allowBluetooth, .mixWithOthers]
        )
        try session.setPreferredSampleRate(24000)
        try session.setActive(true)
    }

    private func startAudioEngine() throws {
        audioEngine.attach(playerNode)
        audioEngine.connect(playerNode, to: audioEngine.mainMixerNode, format: playbackFormat)

        let inputNode = audioEngine.inputNode
        let hwFormat = inputNode.outputFormat(forBus: 0)
        micConverter = AVAudioConverter(from: hwFormat, to: targetInputFormat)

        inputNode.removeTap(onBus: 0)
        inputNode.installTap(onBus: 0, bufferSize: 4096, format: hwFormat) { [weak self] buffer, _ in
            guard let self else { return }
            Task { @MainActor in
                self.processMicBuffer(buffer)
            }
        }

        audioEngine.prepare()
        try audioEngine.start()
        playerNode.play()
    }

    private func stopAudioEngine() {
        audioEngine.inputNode.removeTap(onBus: 0)
        playerNode.stop()
        audioEngine.stop()
    }

    private func processMicBuffer(_ buffer: AVAudioPCMBuffer) {
        guard isConnected, micOn, let converter = micConverter else { return }
        let ratio = targetInputFormat.sampleRate / buffer.format.sampleRate
        let outFrames = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 1
        guard let converted = AVAudioPCMBuffer(pcmFormat: targetInputFormat, frameCapacity: outFrames) else { return }

        var error: NSError?
        var consumed = false
        converter.convert(to: converted, error: &error) { _, outStatus in
            if consumed {
                outStatus.pointee = .noDataNow
                return nil
            }
            consumed = true
            outStatus.pointee = .haveData
            return buffer
        }
        guard error == nil, converted.frameLength > 0, let int16Ptr = converted.int16ChannelData?[0] else {
            return
        }

        let data = Data(bytes: int16Ptr, count: Int(converted.frameLength) * 2)
        sendJSON(["type": "audio", "data": data.base64EncodedString()])
    }

    private func playPcm24k(base64: String) {
        guard let data = Data(base64Encoded: base64) else { return }
        let sampleCount = data.count / 2
        guard sampleCount > 0,
              let buffer = AVAudioPCMBuffer(pcmFormat: playbackFormat, frameCapacity: AVAudioFrameCount(sampleCount)),
              let floatChannel = buffer.floatChannelData?[0] else { return }

        buffer.frameLength = AVAudioFrameCount(sampleCount)
        data.withUnsafeBytes { rawBuf in
            let int16Samples = rawBuf.bindMemory(to: Int16.self)
            for i in 0..<sampleCount {
                floatChannel[i] = Float(int16Samples[i]) / 32768.0
            }
        }

        if !playerNode.isPlaying {
            playerNode.play()
        }
        playerNode.scheduleBuffer(buffer)
    }

    // MARK: - Camera + ReplayKit Background Screen Compositor (1 FPS)

    private func startCamera() {
        let session = AVCaptureSession()
        session.sessionPreset = .vga640x480
        if #available(iOS 16.0, *), session.isMultitaskingCameraAccessSupported {
            session.isMultitaskingCameraAccessEnabled = true
        }

        let position: AVCaptureDevice.Position = isFrontCamera ? .front : .back
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else {
            errorMessage = "Could not access camera."
            return
        }
        session.addInput(input)

        let output = AVCaptureVideoDataOutput()
        output.alwaysDiscardsLateVideoFrames = true
        output.setSampleBufferDelegate(self, queue: videoQueue)
        if session.canAddOutput(output) {
            session.addOutput(output)
        }

        self.captureSession = session
        self.videoOutput = output
        cameraOn = true

        DispatchQueue.global(qos: .userInitiated).async {
            session.startRunning()
        }
    }

    private func stopCamera() {
        captureSession?.stopRunning()
        captureSession = nil
        videoOutput = nil
        latestCameraFrame = nil
        latestCameraImage = nil
        cameraOn = false
    }

    private func startFrameBroadcastLoop() {
        frameTimer?.invalidate()
        frameTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.sendCombinedVisionFrame()
            }
        }
    }

    private func loadBroadcastScreenFrame() -> UIImage? {
        let defaults = UserDefaults(suiteName: Self.appGroupId)
        let active = defaults?.bool(forKey: "broadcast_active") ?? false
        let updatedAt = defaults?.double(forKey: "broadcast_updated_at") ?? 0
        let isFresh = active && (Date().timeIntervalSince1970 - updatedAt < 5.0)
        isScreenBroadcasting = isFresh
        guard isFresh,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroupId) else {
            return nil
        }
        let fileURL = container.appendingPathComponent("latest_broadcast_frame.jpg")
        guard let data = try? Data(contentsOf: fileURL) else { return nil }
        return UIImage(data: data)
    }

    private func sendCombinedVisionFrame() {
        guard isConnected else { return }
        let camImg = cameraOn ? latestCameraFrame : nil
        let screenImg = loadBroadcastScreenFrame()

        let finalImage: UIImage?
        if let screen = screenImg, let cam = camImg {
            let renderer = UIGraphicsImageRenderer(size: CGSize(width: 960, height: 540))
            finalImage = renderer.image { ctx in
                UIColor(red: 0.04, green: 0.05, blue: 0.09, alpha: 1).setFill()
                ctx.fill(CGRect(x: 0, y: 0, width: 960, height: 540))
                screen.draw(in: CGRect(x: 0, y: 0, width: 672, height: 540))
                cam.draw(in: CGRect(x: 676, y: 130, width: 280, height: 280))
            }
        } else {
            finalImage = screenImg ?? camImg
        }

        guard let jpeg = finalImage?.jpegData(compressionQuality: 0.68) else { return }
        sendJSON(["type": "video", "data": jpeg.base64EncodedString()])
    }

    // MARK: - WebSocket Messaging

    private func sendJSON(_ object: [String: Any]) {
        guard let task = webSocketTask,
              let data = try? JSONSerialization.data(withJSONObject: object),
              let text = String(data: data, encoding: .utf8) else { return }
        task.send(.string(text)) { _ in }
    }

    private func receiveLoop() {
        webSocketTask?.receive { [weak self] result in
            guard let self else { return }
            switch result {
            case .success(let message):
                if case .string(let text) = message {
                    Task { @MainActor in
                        self.handleServerMessage(text)
                    }
                }
                Task { @MainActor in
                    self.receiveLoop()
                }
            case .failure(let error):
                Task { @MainActor in
                    self.errorMessage = error.localizedDescription
                    self.isConnected = false
                    self.isConnecting = false
                    self.statusText = "Error"
                }
            }
        }
    }

    private func handleServerMessage(_ raw: String) {
        guard let data = raw.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let type = json["type"] as? String else { return }

        switch type {
        case "ready", "connected":
            isConnected = true
            isConnecting = false
            statusText = "Live"
        case "audio":
            if let b64 = json["data"] as? String {
                playPcm24k(base64: b64)
            }
        case "interrupted":
            playerNode.stop()
            playerNode.play()
            userTurnActive = false
            allenTurnActive = false
        case "input_transcript":
            if let text = json["text"] as? String {
                currentUserTurn = userTurnActive ? (currentUserTurn + text) : text
                userTurnActive = true
                userSubtitle = currentUserTurn.trimmingCharacters(in: .whitespacesAndNewlines)
            }
        case "output_transcript":
            if let text = json["text"] as? String {
                currentAllenTurn = allenTurnActive ? (currentAllenTurn + text) : text
                allenTurnActive = true
                allenSubtitle = currentAllenTurn.trimmingCharacters(in: .whitespacesAndNewlines)
            }
        case "turn_complete":
            userTurnActive = false
            allenTurnActive = false
        case "avatar_action":
            if let name = json["name"] as? String,
               name == "setExpression",
               let args = json["args"] as? [String: Any],
               let exp = args["expression"] as? String {
                expression = exp
            }
        case "error":
            errorMessage = (json["message"] as? String) ?? "Connection error."
            statusText = "Error"
        case "closed":
            isConnected = false
            statusText = "Offline"
        default:
            break
        }
    }
}

extension AllenLiveManager: AVCaptureVideoDataOutputSampleBufferDelegate {
    nonisolated func captureOutput(
        _ output: AVCaptureOutput,
        didOutput sampleBuffer: CMSampleBuffer,
        from connection: AVCaptureConnection
    ) {
        guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        let ciImage = CIImage(cvPixelBuffer: pixelBuffer)
        let context = CIContext()
        guard let cgImage = context.createCGImage(ciImage, from: ciImage.extent) else { return }
        let uiImage = UIImage(cgImage: cgImage, scale: 1.0, orientation: .right)
        Task { @MainActor in
            self.latestCameraFrame = uiImage
            self.latestCameraImage = uiImage
        }
    }
}
