import AVFoundation
import Foundation
import ReplayKit
import UIKit
import WebKit

/// Native iOS Background Audio + WebSocket + WKWebView Bridge + ReplayKit trigger for Allen Live.
final class AllenLiveClient: NSObject, ObservableObject, URLSessionWebSocketDelegate, WKScriptMessageHandler {
    weak var webView: WKWebView?
    weak var broadcastPicker: RPSystemBroadcastPickerView?

    private var webSocketTask: URLSessionWebSocketTask?
    private let audioEngine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
    private let outputFormat = AVAudioFormat(
        commonFormat: .pcmFormatFloat32,
        sampleRate: 24000,
        channels: 1,
        interleaved: false
    )!

    private var isConnected = false
    private var isConnecting = false
    private var isMicEnabled = true
    private var isSpeakerMuted = false
    private var audioTapInstalled = false
    private var pendingInitialPrompt = ""
    private let playbackLock = NSLock()
    private var activeBufferCount = 0
    private var playbackGeneration = 0
    private var lastPlaybackEndedAt: CFTimeInterval = 0
    private var lastMicMeterSentAt: CFTimeInterval = 0

    override init() {
        super.init()
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleAudioInterruption(_:)),
            name: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance()
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleRouteChange(_:)),
            name: AVAudioSession.routeChangeNotification,
            object: AVAudioSession.sharedInstance()
        )
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    // MARK: - WKScriptMessageHandler (Web UI -> Native Swift)

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "allenNative",
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }

        switch action {
        case "start":
            let voice = (body["voiceName"] as? String) ?? "Puck"
            let withMic = (body["withMic"] as? Bool) ?? true
            let history = (body["recentHistory"] as? [[String: Any]]) ?? []
            let initialPrompt = (body["initialPrompt"] as? String) ?? ""
            startLive(voiceName: voice, withMic: withMic, recentHistory: history, initialPrompt: initialPrompt)
        case "stop":
            stopLive()
        case "set_mic":
            isMicEnabled = (body["enabled"] as? Bool) ?? true
            if !isMicEnabled {
                sendJSON(["type": "audio_end"])
                emitToWeb(["type": "mic_level", "level": 0])
            }
        case "set_speaker_muted":
            isSpeakerMuted = (body["muted"] as? Bool) ?? false
            playerNode.volume = isSpeakerMuted ? 0.0 : 1.0
        case "send_text":
            if let text = body["text"] as? String, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                sendText(text)
            }
        case "visual_cue":
            if let text = body["text"] as? String, isConnected {
                sendJSON(["type": "visual_cue", "text": text])
            }
        case "video_frame":
            if let data = body["data"] as? String, isConnected {
                let source = (body["source"] as? String) ?? "camera"
                sendJSON(["type": "video", "data": data, "source": source])
            }
        case "start_screen_share":
            triggerBroadcastPicker()
        default:
            break
        }
    }

    // MARK: - Live Session Control

    func startLive(
        voiceName: String = "Puck",
        withMic: Bool = true,
        recentHistory: [[String: Any]] = [],
        initialPrompt: String = ""
    ) {
        if isConnected || isConnecting { return }
        if AllenConfig.relayKey == "REPLACE_WITH_YOUR_OWN_SECRET_KEY" || AllenConfig.relayKey.count < 12 {
            emitToWeb(["type": "error", "message": "Relay key missing in build config."])
            return
        }

        isConnecting = true
        isMicEnabled = withMic
        pendingInitialPrompt = initialPrompt.trimmingCharacters(in: .whitespacesAndNewlines)

        configureBackgroundAudioSession()
        startAudioEngine()

        let session = URLSession(configuration: .default, delegate: self, delegateQueue: .main)
        let task = session.webSocketTask(with: AllenConfig.wsLiveURL)
        self.webSocketTask = task
        task.resume()

        sendJSON([
            "type": "start",
            "voiceName": voiceName,
            "recentHistory": recentHistory,
            "relayKey": AllenConfig.relayKey,
        ])
        receiveLoop()
    }

    func stopLive() {
        isConnected = false
        isConnecting = false
        pendingInitialPrompt = ""
        playbackLock.lock()
        playbackGeneration += 1
        activeBufferCount = 0
        lastPlaybackEndedAt = 0
        playbackLock.unlock()

        sendJSON(["type": "stop"])
        webSocketTask?.cancel(with: .normalClosure, reason: nil)
        webSocketTask = nil

        if audioTapInstalled {
            audioEngine.inputNode.removeTap(onBus: 0)
            audioTapInstalled = false
        }
        playerNode.stop()
        audioEngine.stop()

        emitToWeb(["type": "speech_level", "level": 0, "speaking": false])
        emitToWeb(["type": "mic_level", "level": 0])
        emitToWeb(["type": "status", "status": "disconnected", "micOn": false])
    }

    func sendText(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard isConnected, !trimmed.isEmpty else { return }
        stopPlaybackOnly()
        sendJSON(["type": "text", "text": trimmed])
    }

    private func triggerBroadcastPicker() {
        DispatchQueue.main.async { [weak self] in
            guard let picker = self?.broadcastPicker else { return }
            for subview in picker.subviews {
                if let button = subview as? UIButton {
                    button.sendActions(for: .touchUpInside)
                    return
                }
            }
        }
    }

    // MARK: - Background Audio Session & Engine (Hardware AEC + Clean Routing)

    private func configureBackgroundAudioSession() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(
            .playAndRecord,
            mode: .voiceChat,
            options: [.defaultToSpeaker, .allowBluetooth, .mixWithOthers]
        )
        try? session.setPreferredIOBufferDuration(0.02)
        try? session.setActive(true)
        ensureSpeakerRouteIfNoHeadphones(session)
    }

    private func ensureSpeakerRouteIfNoHeadphones(_ session: AVAudioSession) {
        let externalPorts: Set<AVAudioSession.Port> = [
            .headphones,
            .bluetoothA2DP,
            .bluetoothHFP,
            .bluetoothLE,
            .usbAudio,
            .carAudio,
            .lineOut,
        ]
        let hasExternalAudio = session.currentRoute.outputs.contains { externalPorts.contains($0.portType) }
        if !hasExternalAudio {
            try? session.overrideOutputAudioPort(.speaker)
        }
    }

    @objc private func handleRouteChange(_ notification: Notification) {
        guard isConnected || isConnecting else { return }
        ensureSpeakerRouteIfNoHeadphones(AVAudioSession.sharedInstance())
    }

    @objc private func handleAudioInterruption(_ notification: Notification) {
        guard let info = notification.userInfo,
              let typeValue = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: typeValue) else { return }

        if type == .ended, isConnected {
            configureBackgroundAudioSession()
            if !audioEngine.isRunning {
                try? audioEngine.start()
            }
            if !playerNode.isPlaying {
                playerNode.play()
            }
        }
    }

    private func startAudioEngine() {
        if audioEngine.isRunning {
            audioEngine.stop()
        }

        let inputNode = audioEngine.inputNode
        if audioTapInstalled {
            inputNode.removeTap(onBus: 0)
            audioTapInstalled = false
        }

        // Enable Apple's hardware VoiceProcessingIO (AEC + noise suppression + AGC) BEFORE querying formats.
        do {
            try inputNode.setVoiceProcessingEnabled(true)
            inputNode.isVoiceProcessingBypassed = false
            inputNode.isVoiceProcessingAGCEnabled = true
        } catch {
            // Continue gracefully if unavailable on the active route.
        }

        if !audioEngine.attachedNodes.contains(playerNode) {
            audioEngine.attach(playerNode)
        }
        audioEngine.disconnectNodeOutput(playerNode)
        audioEngine.connect(playerNode, to: audioEngine.mainMixerNode, format: outputFormat)
        audioEngine.connect(audioEngine.mainMixerNode, to: audioEngine.outputNode, format: nil)
        playerNode.volume = isSpeakerMuted ? 0.0 : 1.0

        let inputFormat = inputNode.outputFormat(forBus: 0)
        guard inputFormat.sampleRate > 0,
              inputFormat.channelCount > 0,
              let targetFormat = AVAudioFormat(
                  commonFormat: .pcmFormatInt16,
                  sampleRate: 16000,
                  channels: 1,
                  interleaved: true
              ),
              let converter = AVAudioConverter(from: inputFormat, to: targetFormat) else { return }

        inputNode.installTap(onBus: 0, bufferSize: 1024, format: inputFormat) { [weak self] buffer, _ in
            guard let self, self.isConnected, self.isMicEnabled else { return }

            let now = CACurrentMediaTime()
            var rms: Float = 0
            if let floatCh = buffer.floatChannelData?[0], buffer.frameLength > 0 {
                let count = Int(buffer.frameLength)
                var sumSq: Float = 0
                for i in stride(from: 0, to: count, by: 2) {
                    let s = floatCh[i]
                    sumSq += s * s
                }
                rms = sqrt(sumSq / Float(max(1, (count + 1) / 2)))
            }

            // While Allen is speaking on loudspeaker (and 250ms after), gate tiny residual room echo
            // so Gemini does not cut Allen off mid-sentence. Real speech passes right through for barge-in.
            self.playbackLock.lock()
            let speakerActiveRecently = self.activeBufferCount > 0 || (now - self.lastPlaybackEndedAt) < 0.25
            self.playbackLock.unlock()
            let isResidualEchoOnly = speakerActiveRecently && !self.isSpeakerMuted && rms < 0.010

            if now - self.lastMicMeterSentAt >= 0.12 {
                self.lastMicMeterSentAt = now
                let level = isResidualEchoOnly ? 0.0 : min(1.0, Double(rms * 5.5))
                self.emitToWeb(["type": "mic_level", "level": level])
            }

            if isResidualEchoOnly {
                return
            }

            let frameCapacity = AVAudioFrameCount(
                ceil(Double(buffer.frameLength) * (16000.0 / inputFormat.sampleRate))
            ) + 64
            guard let pcmBuffer = AVAudioPCMBuffer(pcmFormat: targetFormat, frameCapacity: frameCapacity) else { return }

            var error: NSError?
            var consumed = false
            let status = converter.convert(to: pcmBuffer, error: &error) { _, outStatus in
                if consumed {
                    outStatus.pointee = .noDataNow
                    return nil
                }
                consumed = true
                outStatus.pointee = .haveData
                return buffer
            }

            if status == .error {
                converter.reset()
                return
            }

            if error == nil, let dataPtr = pcmBuffer.int16ChannelData?[0], pcmBuffer.frameLength > 0 {
                let byteCount = Int(pcmBuffer.frameLength) * 2
                let data = Data(bytes: dataPtr, count: byteCount)
                self.sendJSON(["type": "audio", "data": data.base64EncodedString()])
            }
        }
        audioTapInstalled = true

        audioEngine.prepare()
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
                        self.isConnected = false
                        self.isConnecting = false
                        self.emitToWeb(["type": "error", "message": err.localizedDescription])
                    }
                }
            }
        }
    }

    private func handleServerMessage(type: String, json: [String: Any]) {
        switch type {
        case "ready", "connected":
            isConnected = true
            isConnecting = false
            emitToWeb(["type": type])
            if type == "connected" && !pendingInitialPrompt.isEmpty {
                let prompt = pendingInitialPrompt
                pendingInitialPrompt = ""
                sendJSON(["type": "text", "text": prompt])
            }
        case "audio":
            if let b64 = json["data"] as? String, let pcmData = Data(base64Encoded: b64) {
                playPCM24k(pcmData)
            }
        case "input_transcript", "output_transcript", "turn_complete":
            emitToWeb(json)
        case "avatar_action":
            emitToWeb(json)
        case "interrupted":
            stopPlaybackOnly()
            emitToWeb(["type": "interrupted"])
        case "error":
            isConnected = false
            isConnecting = false
            emitToWeb(["type": "error", "message": (json["message"] as? String) ?? "Live error."])
        case "closed":
            isConnected = false
            isConnecting = false
            emitToWeb(["type": "closed"])
        default:
            break
        }
    }

    private func stopPlaybackOnly() {
        playbackLock.lock()
        playbackGeneration += 1
        activeBufferCount = 0
        lastPlaybackEndedAt = CACurrentMediaTime()
        playbackLock.unlock()
        playerNode.stop()
        playerNode.play()
        emitToWeb(["type": "speech_level", "level": 0, "speaking": false])
    }

    private func playPCM24k(_ data: Data) {
        let sampleCount = data.count / 2
        guard sampleCount > 0,
              let buffer = AVAudioPCMBuffer(pcmFormat: outputFormat, frameCapacity: AVAudioFrameCount(sampleCount)),
              let floatPtr = buffer.floatChannelData?[0] else { return }

        if !audioEngine.isRunning {
            try? audioEngine.start()
        }
        if !playerNode.isPlaying {
            playerNode.play()
        }

        buffer.frameLength = AVAudioFrameCount(sampleCount)
        var sumSq: Float = 0
        data.withUnsafeBytes { raw in
            let int16Ptr = raw.bindMemory(to: Int16.self)
            for i in 0..<sampleCount {
                let sample = Float(int16Ptr[i]) / 32768.0
                floatPtr[i] = sample
                sumSq += sample * sample
            }
        }

        let rms = sqrt(sumSq / Float(sampleCount))
        let level = min(1.0, Double(rms * 3.8))
        playbackLock.lock()
        let generation = playbackGeneration
        activeBufferCount += 1
        playbackLock.unlock()
        emitToWeb(["type": "speech_level", "level": level, "speaking": true])

        playerNode.scheduleBuffer(buffer) { [weak self] in
            DispatchQueue.main.async {
                guard let self else { return }
                self.playbackLock.lock()
                guard self.playbackGeneration == generation else {
                    self.playbackLock.unlock()
                    return
                }
                self.activeBufferCount = max(0, self.activeBufferCount - 1)
                let finished = self.activeBufferCount == 0
                if finished {
                    self.lastPlaybackEndedAt = CACurrentMediaTime()
                }
                self.playbackLock.unlock()
                if finished {
                    self.emitToWeb(["type": "speech_level", "level": 0, "speaking": false])
                }
            }
        }
    }

    private func sendJSON(_ dict: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: dict),
              let str = String(data: data, encoding: .utf8) else { return }
        webSocketTask?.send(.string(str)) { _ in }
    }

    private func emitToWeb(_ dict: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: dict),
              let jsonStr = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("window.__allenNativeEvent && window.__allenNativeEvent(\(jsonStr));")
        }
    }
}
