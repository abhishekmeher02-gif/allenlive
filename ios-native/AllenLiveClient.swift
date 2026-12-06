import AVFoundation
import Combine
import CoreImage
import Foundation
import UIKit

/// Native iOS WebSocket + Background Audio + Foreground Square Camera client for Allen Live (`/ws/live`).
final class AllenLiveClient: NSObject, ObservableObject, URLSessionWebSocketDelegate, AVCaptureVideoDataOutputSampleBufferDelegate {
    @Published var isConnected = false
    @Published var isConnecting = false
    @Published var isCameraOn = false
    @Published var isBackCamera = false
    @Published var isWideCamera = false
    @Published var liveUserSubtitle = ""
    @Published var liveAllenSubtitle = ""
    @Published var errorMessage: String?

    let captureSession = AVCaptureSession()

    private var webSocketTask: URLSessionWebSocketTask?
    private let audioEngine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
    private let outputFormat = AVAudioFormat(
        commonFormat: .pcmFormatFloat32,
        sampleRate: 24000,
        channels: 1,
        interleaved: false
    )!

    private let cameraQueue = DispatchQueue(label: "allen.camera.queue")
    private let videoOutput = AVCaptureVideoDataOutput()
    private var lastCameraFrameSentAt: CFTimeInterval = 0
    private var userTurnActive = false
    private var allenTurnActive = false

    func startLive(voiceName: String = "Puck") {
        guard !isConnected, !isConnecting else { return }
        errorMessage = nil

        if AllenConfig.relayKey == "REPLACE_WITH_YOUR_OWN_SECRET_KEY" || AllenConfig.relayKey.count < 12 {
            errorMessage = "Set a 12+ character relayKey in AllenConfig.swift first."
            return
        }

        isConnecting = true
        configureBackgroundAudioSession()
        startAudioEngine()

        let session = URLSession(configuration: .default, delegate: self, delegateQueue: .main)
        let task = session.webSocketTask(with: AllenConfig.wsLiveURL)
        self.webSocketTask = task
        task.resume()

        sendJSON([
            "type": "start",
            "voiceName": voiceName,
            "relayKey": AllenConfig.relayKey,
        ])
        receiveLoop()
    }

    func stopLive() {
        stopCamera()
        sendJSON(["type": "stop"])
        webSocketTask?.cancel(with: .normalClosure, reason: nil)
        webSocketTask = nil
        audioEngine.inputNode.removeTap(onBus: 0)
        audioEngine.stop()
        playerNode.stop()
        isConnected = false
        isConnecting = false
    }

    func sendText(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard isConnected, !trimmed.isEmpty else { return }
        liveUserSubtitle = trimmed
        allenTurnActive = false
        sendJSON(["type": "text", "text": trimmed])
    }

    // MARK: - Foreground Square Camera (1:1, Front/Back Flip, 0.5x Ultra-Wide when supported)

    func toggleCamera() {
        if isCameraOn {
            stopCamera()
        } else {
            startCamera()
        }
    }

    func flipCamera() {
        isBackCamera.toggle()
        if isCameraOn {
            stopCamera()
            startCamera()
        }
    }

    func toggleWideCamera() {
        isWideCamera.toggle()
        if isCameraOn {
            stopCamera()
            startCamera()
        }
    }

    private func startCamera() {
        cameraQueue.async { [weak self] in
            guard let self else { return }
            self.captureSession.beginConfiguration()
            self.captureSession.sessionPreset = .vga640x480

            for input in self.captureSession.inputs {
                self.captureSession.removeInput(input)
            }
            for output in self.captureSession.outputs {
                self.captureSession.removeOutput(output)
            }

            let position: AVCaptureDevice.Position = self.isBackCamera ? .back : .front
            let deviceTypes: [AVCaptureDevice.DeviceType] = self.isBackCamera && self.isWideCamera
                ? [.builtInUltraWideCamera, .builtInWideAngleCamera]
                : [.builtInWideAngleCamera]

            let discovery = AVCaptureDevice.DiscoverySession(
                deviceTypes: deviceTypes,
                mediaType: .video,
                position: position
            )

            guard let device = discovery.devices.first,
                  let input = try? AVCaptureDeviceInput(device: device),
                  self.captureSession.canAddInput(input) else {
                self.captureSession.commitConfiguration()
                DispatchQueue.main.async { self.errorMessage = "Could not open iPhone camera." }
                return
            }

            self.captureSession.addInput(input)
            self.videoOutput.setSampleBufferDelegate(self, queue: self.cameraQueue)
            self.videoOutput.alwaysDiscardsLateVideoFrames = true
            if self.captureSession.canAddOutput(self.videoOutput) {
                self.captureSession.addOutput(self.videoOutput)
            }

            if let conn = self.videoOutput.connection(with: .video), conn.isVideoOrientationSupported {
                conn.videoOrientation = .portrait
            }

            self.captureSession.commitConfiguration()
            self.captureSession.startRunning()
            DispatchQueue.main.async { self.isCameraOn = true }
        }
    }

    private func stopCamera() {
        cameraQueue.async { [weak self] in
            guard let self else { return }
            if self.captureSession.isRunning {
                self.captureSession.stopRunning()
            }
            DispatchQueue.main.async { self.isCameraOn = false }
        }
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard isConnected else { return }
        let now = CACurrentMediaTime()
        guard now - lastCameraFrameSentAt >= 1.0 else { return }
        lastCameraFrameSentAt = now

        guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        let ciImage = CIImage(cvPixelBuffer: pixelBuffer)
        let context = CIContext()
        guard let cgImage = context.createCGImage(ciImage, from: ciImage.extent) else { return }

        // Render square 640x640 JPEG (0.5x shows uncropped fit; 1x fills square)
        let targetSize = CGSize(width: 640, height: 640)
        let renderer = UIGraphicsImageRenderer(size: targetSize)
        let jpeg = renderer.jpegData(withCompressionQuality: 0.68) { ctx in
            UIColor.black.setFill()
            ctx.fill(CGRect(origin: .zero, size: targetSize))
            let image = UIImage(cgImage: cgImage)
            let scale = isWideCamera
                ? min(targetSize.width / image.size.width, targetSize.height / image.size.height)
                : max(targetSize.width / image.size.width, targetSize.height / image.size.height)
            let drawW = image.size.width * scale
            let drawH = image.size.height * scale
            image.draw(in: CGRect(
                x: (targetSize.width - drawW) / 2,
                y: (targetSize.height - drawH) / 2,
                width: drawW,
                height: drawH
            ))
        }

        sendJSON([
            "type": "video",
            "data": jpeg.base64EncodedString(),
            "source": "camera",
        ])
    }

    // MARK: - Background Audio Session & Engine

    private func configureBackgroundAudioSession() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(
            .playAndRecord,
            mode: .voiceChat,
            options: [.defaultToSpeaker, .allowBluetooth, .mixWithOthers]
        )
        try? session.setActive(true)
    }

    private func startAudioEngine() {
        if !audioEngine.attachedNodes.contains(playerNode) {
            audioEngine.attach(playerNode)
            audioEngine.connect(playerNode, to: audioEngine.mainMixerNode, format: outputFormat)
        }

        let inputNode = audioEngine.inputNode
        inputNode.removeTap(onBus: 0)
        let inputFormat = inputNode.outputFormat(forBus: 0)
        guard let targetFormat = AVAudioFormat(
            commonFormat: .pcmFormatInt16,
            sampleRate: 16000,
            channels: 1,
            interleaved: true
        ),
        let converter = AVAudioConverter(from: inputFormat, to: targetFormat) else { return }

        inputNode.installTap(onBus: 0, bufferSize: 4096, format: inputFormat) { [weak self] buffer, _ in
            guard let self, self.isConnected else { return }
            let frameCapacity = AVAudioFrameCount(
                Double(buffer.frameLength) * (16000.0 / inputFormat.sampleRate)
            )
            guard let pcmBuffer = AVAudioPCMBuffer(pcmFormat: targetFormat, frameCapacity: frameCapacity) else { return }

            var error: NSError?
            var consumed = false
            converter.convert(to: pcmBuffer, error: &error) { _, outStatus in
                if consumed {
                    outStatus.pointee = .noDataNow
                    return nil
                }
                consumed = true
                outStatus.pointee = .haveData
                return buffer
            }

            if let dataPtr = pcmBuffer.int16ChannelData?[0], pcmBuffer.frameLength > 0 {
                let byteCount = Int(pcmBuffer.frameLength) * 2
                let data = Data(bytes: dataPtr, count: byteCount)
                self.sendJSON(["type": "audio", "data": data.base64EncodedString()])
            }
        }

        try? audioEngine.start()
        playerNode.play()
    }

    // MARK: - WebSocket Receive Loop

    private func receiveLoop() {
        webSocketTask?.receive { [weak self] result in
            guard let self else { return }
            switch result {
            case .success(.string(let text)):
                if let data = text.data(using: .utf8),
                   let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                   let type = json["type"] as? String {
                    DispatchQueue.main.async {
                        self.handleServerMessage(type: type, json: json)
                    }
                }
                self.receiveLoop()
            case .success:
                self.receiveLoop()
            case .failure(let err):
                DispatchQueue.main.async {
                    if self.isConnected || self.isConnecting {
                        self.errorMessage = err.localizedDescription
                        self.isConnected = false
                        self.isConnecting = false
                    }
                }
            }
        }
    }

    private func handleServerMessage(type: String, json: [String: Any]) {
        switch type {
        case "connected", "ready":
            isConnected = true
            isConnecting = false
        case "audio":
            if let b64 = json["data"] as? String, let pcmData = Data(base64Encoded: b64) {
                playPCM24k(pcmData)
            }
        case "input_transcript":
            if let t = json["text"] as? String {
                if !userTurnActive {
                    liveUserSubtitle = t
                    userTurnActive = true
                } else {
                    liveUserSubtitle += t
                }
            }
        case "output_transcript":
            if let t = json["text"] as? String {
                userTurnActive = false
                if !allenTurnActive {
                    liveAllenSubtitle = t
                    allenTurnActive = true
                } else {
                    liveAllenSubtitle += t
                }
            }
        case "turn_complete":
            userTurnActive = false
            allenTurnActive = false
        case "interrupted":
            allenTurnActive = false
            playerNode.stop()
            playerNode.play()
        case "error":
            errorMessage = json["message"] as? String ?? "Connection error."
            isConnected = false
            isConnecting = false
        case "closed":
            isConnected = false
            isConnecting = false
        default:
            break
        }
    }

    private func playPCM24k(_ data: Data) {
        let sampleCount = data.count / 2
        guard sampleCount > 0,
              let buffer = AVAudioPCMBuffer(pcmFormat: outputFormat, frameCapacity: AVAudioFrameCount(sampleCount)),
              let floatPtr = buffer.floatChannelData?[0] else { return }

        buffer.frameLength = AVAudioFrameCount(sampleCount)
        data.withUnsafeBytes { raw in
            let int16Ptr = raw.bindMemory(to: Int16.self)
            for i in 0..<sampleCount {
                floatPtr[i] = Float(int16Ptr[i]) / 32768.0
            }
        }
        playerNode.scheduleBuffer(buffer)
    }

    private func sendJSON(_ dict: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: dict),
              let str = String(data: data, encoding: .utf8) else { return }
        webSocketTask?.send(.string(str)) { _ in }
    }
}
