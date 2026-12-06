import { useCallback, useEffect, useRef, useState } from "react";
import {
  downsampleTo16k,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
} from "../lib/audioUtils";
import { toHinglish } from "../lib/hinglish";
import {
  isMeaningfulTranscript,
  loadSavedTranscripts,
  saveTranscripts,
} from "../lib/storage";
import {
  AllenExpression,
  AllenGesture,
  ChatAttachment,
  InputMode,
  SessionStatus,
  TranscriptEntry,
  VoiceName,
} from "../types/allen";

interface NativeIosBridge {
  postMessage: (payload: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    webkit?: {
      messageHandlers?: {
        allenNative?: NativeIosBridge;
      };
    };
    __allenNativeEvent?: (msg: {
      type?: string;
      status?: SessionStatus;
      level?: number;
      speaking?: boolean;
      micOn?: boolean;
      text?: string;
      message?: string;
      reason?: string;
      name?: string;
      args?: Record<string, unknown>;
      active?: boolean;
    }) => void;
  }
}

function getNativeIosBridge(): NativeIosBridge | null {
  if (typeof window === "undefined") return null;
  return window.webkit?.messageHandlers?.allenNative ?? null;
}

const ALLOWED_EXPRESSIONS = new Set<AllenExpression>([
  "neutral",
  "happy",
  "laughing",
  "teasing",
  "angry",
  "annoyed",
  "surprised",
  "thinking",
  "empathetic",
]);

const ALLOWED_GESTURES = new Set<AllenGesture>([
  "none",
  "wave",
  "thumbs_up",
  "point",
  "shrug",
  "facepalm",
  "thinking_chin",
  "fist_bump",
]);

const WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(2048);
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this._buffer[this._offset++] = channel[i];
      if (this._offset >= this._buffer.length) {
        this.port.postMessage(this._buffer.slice(0));
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
`;

function inferFallbackExpression(text: string): AllenExpression | null {
  const lower = text.toLowerCase();
  if (/\b(haha|hehe|lol|lmao|rofl)\b|😂|🤣/.test(lower)) return "laughing";
  if (/\b(abe|pagal|chup|bakwas|dimag|nautanki|chidha)\b/.test(lower))
    return "teasing";
  if (/\b(kya\?!|what\?!|sach mein|bhai kya|seriously\?!|arre baap)\b/.test(lower))
    return "surprised";
  if (/\b(soch|dekhte hain|let me check|hmm|ek second)\b/.test(lower))
    return "thinking";
  return null;
}

function attachDomHiddenVideo(): HTMLVideoElement {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.style.position = "fixed";
  video.style.width = "1px";
  video.style.height = "1px";
  video.style.opacity = "0";
  video.style.pointerEvents = "none";
  video.style.left = "-9999px";
  document.body.appendChild(video);
  return video;
}

export function useAllenLive() {
  const [status, setStatus] = useState<SessionStatus>("disconnected");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [voiceName, setVoiceName] = useState<VoiceName>("Puck");
  const [inputMode, setInputMode] = useState<InputMode>("voice");

  const [micOn, setMicOn] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("user");
  const [cameraZoomMode, setCameraZoomMode] = useState<"0.5x" | "1x">("0.5x");
  const [screenOn, setScreenOn] = useState(false);
  const [screenPolicyNotice, setScreenPolicyNotice] = useState<string | null>(null);
  const [sharedSnapshotUrl, setSharedSnapshotUrl] = useState<string | null>(null);

  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);

  const [expression, setExpression] = useState<AllenExpression>("neutral");
  const [gesture, setGesture] = useState<AllenGesture>("none");
  const [speechLevel, setSpeechLevel] = useState(0);
  const [isAllenSpeaking, setIsAllenSpeaking] = useState(false);

  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>(() =>
    loadSavedTranscripts()
  );
  const [liveUserSubtitle, setLiveUserSubtitle] = useState("");
  const [liveAllenSubtitle, setLiveAllenSubtitle] = useState("");
  const [isNormalChatLoading, setIsNormalChatLoading] = useState(false);
  const [isAnalyzingAttachment, setIsAnalyzingAttachment] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const statusRef = useRef<SessionStatus>("disconnected");
  const voiceNameRef = useRef<VoiceName>("Puck");

  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const micWorkletRef = useRef<AudioWorkletNode | null>(null);
  const micMuteGainRef = useRef<GainNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micStartingPromiseRef = useRef<Promise<boolean> | null>(null);
  const micOnRef = useRef(false);

  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const speakerMutedRef = useRef(false);
  const speechRafRef = useRef<number | null>(null);
  const isAllenSpeakingRef = useRef(false);

  const cameraStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraOnRef = useRef(false);
  const cameraFacingRef = useRef<"user" | "environment">("user");
  const cameraZoomModeRef = useRef<"0.5x" | "1x">("0.5x");
  const screenOnRef = useRef(false);
  const hiddenCamVideoRef = useRef<HTMLVideoElement | null>(null);
  const hiddenScreenVideoRef = useRef<HTMLVideoElement | null>(null);
  const snapshotImageRef = useRef<HTMLImageElement | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const motionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevMotionFrameRef = useRef<Uint8ClampedArray | null>(null);
  const lastVisualCueTimeRef = useRef(0);
  const videoIntervalRef = useRef<number | null>(null);

  const gestureTimeoutRef = useRef<number | null>(null);
  const expressionResetTimeoutRef = useRef<number | null>(null);
  const lastExpressionToolTimeRef = useRef(0);

  const currentUserLineRef = useRef("");
  const currentAllenLineRef = useRef("");
  const userTurnActiveRef = useRef(false);
  const allenTurnActiveRef = useRef(false);

  const transcriptsRef = useRef<TranscriptEntry[]>(transcripts);

  useEffect(() => {
    transcriptsRef.current = transcripts;
    saveTranscripts(transcripts);
  }, [transcripts]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    voiceNameRef.current = voiceName;
  }, [voiceName]);

  useEffect(() => {
    micOnRef.current = micOn;
  }, [micOn]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
    const bridge = getNativeIosBridge();
    if (bridge) {
      bridge.postMessage({ action: "set_speaker_muted", muted: speakerMuted });
    }
    if (outputGainRef.current && outputAudioCtxRef.current) {
      outputGainRef.current.gain.setTargetAtTime(
        speakerMuted ? 0 : 1,
        outputAudioCtxRef.current.currentTime,
        0.02
      );
    }
  }, [speakerMuted]);

  useEffect(() => {
    cameraOnRef.current = cameraOn;
  }, [cameraOn]);

  useEffect(() => {
    screenOnRef.current = screenOn;
  }, [screenOn]);

  const stopOutputPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    isAllenSpeakingRef.current = false;
    setIsAllenSpeaking(false);
    setSpeechLevel(0);
  }, []);

  const ensureOutputAudioContext = useCallback(async () => {
    let ctx = outputAudioCtxRef.current;
    if (!ctx) {
      try {
        ctx = new AudioContext({ sampleRate: 24000 });
      } catch {
        ctx = new AudioContext();
      }
      const gain = ctx.createGain();
      gain.gain.value = speakerMutedRef.current ? 0 : 1;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.45;

      gain.connect(analyser);
      analyser.connect(ctx.destination);

      outputAudioCtxRef.current = ctx;
      outputGainRef.current = gain;
      analyserRef.current = analyser;
    }

    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx;
  }, []);

  const startSpeechMonitor = useCallback(() => {
    if (speechRafRef.current !== null) return;
    const data = new Uint8Array(128);

    const tick = () => {
      const analyser = analyserRef.current;
      const ctx = outputAudioCtxRef.current;
      const hasScheduledAudio =
        ctx !== null &&
        (activeSourcesRef.current.size > 0 ||
          nextStartTimeRef.current > ctx.currentTime + 0.02);

      if (analyser && hasScheduledAudio) {
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / data.length);
        const level = Math.min(1, rms * 3.8);
        setSpeechLevel(level);
        if (!isAllenSpeakingRef.current) {
          isAllenSpeakingRef.current = true;
          setIsAllenSpeaking(true);
        }
      } else {
        setSpeechLevel(0);
        if (isAllenSpeakingRef.current && activeSourcesRef.current.size === 0) {
          isAllenSpeakingRef.current = false;
          setIsAllenSpeaking(false);
        }
      }

      speechRafRef.current = requestAnimationFrame(tick);
    };

    speechRafRef.current = requestAnimationFrame(tick);
  }, []);

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    const ctx = outputAudioCtxRef.current;
    const gain = outputGainRef.current;
    if (!ctx || !gain) return;

    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const float32 = pcm16Base64ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(gain);

    const now = ctx.currentTime;
    if (nextStartTimeRef.current < now) {
      nextStartTimeRef.current = now + 0.02;
    }

    const startAt = nextStartTimeRef.current;
    nextStartTimeRef.current += audioBuffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        isAllenSpeakingRef.current = false;
        setIsAllenSpeaking(false);
      }
    };

    source.start(startAt);
    isAllenSpeakingRef.current = true;
    setIsAllenSpeaking(true);
  }, []);

  const commitTurnTranscripts = useCallback(() => {
    const rawUser = toHinglish(currentUserLineRef.current).trim();
    const rawAllen = toHinglish(currentAllenLineRef.current).trim();
    const userText = isMeaningfulTranscript(rawUser) ? rawUser : "";
    const allenText = isMeaningfulTranscript(rawAllen) ? rawAllen : "";

    if (userText || allenText) {
      setTranscripts((prev) => {
        const next = [...prev];
        if (userText) {
          next.push({
            id: `${Date.now()}-you`,
            speaker: "you",
            text: userText,
            timestamp: Date.now(),
            via: "voice",
          });
        }
        if (allenText) {
          next.push({
            id: `${Date.now()}-allen`,
            speaker: "allen",
            text: allenText,
            timestamp: Date.now(),
          });
        }
        return next.slice(-200);
      });
    }

    currentUserLineRef.current = "";
    currentAllenLineRef.current = "";
    userTurnActiveRef.current = false;
    allenTurnActiveRef.current = false;

    if (expressionResetTimeoutRef.current) {
      window.clearTimeout(expressionResetTimeoutRef.current);
    }
    expressionResetTimeoutRef.current = window.setTimeout(() => {
      setExpression((curr) =>
        curr === "laughing" || curr === "angry" || curr === "surprised"
          ? "happy"
          : "neutral"
      );
    }, 5500);
  }, []);

  const triggerGesture = useCallback((nextGesture: AllenGesture) => {
    if (gestureTimeoutRef.current) {
      window.clearTimeout(gestureTimeoutRef.current);
    }
    setGesture(nextGesture);
    if (nextGesture !== "none") {
      gestureTimeoutRef.current = window.setTimeout(() => {
        setGesture("none");
      }, 2100);
    }
  }, []);

  const stopMicCapture = useCallback(() => {
    if (micWorkletRef.current) {
      try {
        micWorkletRef.current.port.onmessage = null;
        micWorkletRef.current.disconnect();
      } catch {
        // ignore
      }
      micWorkletRef.current = null;
    }
    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      micProcessorRef.current.onaudioprocess = null;
      micProcessorRef.current = null;
    }
    if (micMuteGainRef.current) {
      try {
        micMuteGainRef.current.disconnect();
      } catch {
        // ignore
      }
      micMuteGainRef.current = null;
    }
    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    micStartingPromiseRef.current = null;
    setMicOn(false);
    setMicLevel(0);
    micOnRef.current = false;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "audio_end" }));
    }
  }, []);

  const startMicCapture = useCallback(async (): Promise<boolean> => {
    if (micStreamRef.current && inputAudioCtxRef.current) {
      if (inputAudioCtxRef.current.state === "suspended") {
        await inputAudioCtxRef.current.resume().catch(() => {});
      }
      setMicOn(true);
      micOnRef.current = true;
      return true;
    }
    if (micStartingPromiseRef.current) {
      return micStartingPromiseRef.current;
    }

    const startPromise = (async () => {
      try {
        let ctx: AudioContext;
        try {
          ctx = new AudioContext({ sampleRate: 16000 });
        } catch {
          ctx = new AudioContext();
        }
        if (ctx.state === "suspended") {
          await ctx.resume();
        }
        inputAudioCtxRef.current = ctx;

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        micStreamRef.current = stream;

        if (ctx.state === "suspended") {
          await ctx.resume();
        }

        const source = ctx.createMediaStreamSource(stream);
        const muteGain = ctx.createGain();
        muteGain.gain.value = 0;

        micSourceRef.current = source;
        micMuteGainRef.current = muteGain;

        const handleAudioSamples = (rawInput: Float32Array) => {
          if (!micOnRef.current) return;

          // Compute RMS level for visual mic meter
          let sumSq = 0;
          for (let i = 0; i < rawInput.length; i++) {
            sumSq += rawInput[i] * rawInput[i];
          }
          const rms = Math.sqrt(sumSq / rawInput.length);
          setMicLevel(Math.min(1, rms * 5));

          const ws = wsRef.current;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;
          if (statusRef.current !== "ready") return;

          const pcm16k = downsampleTo16k(rawInput, ctx.sampleRate);
          const base64 = float32ToPcm16Base64(pcm16k);
          ws.send(JSON.stringify({ type: "audio", data: base64 }));
        };

        let usedWorklet = false;
        if (ctx.audioWorklet) {
          try {
            const blob = new Blob([WORKLET_CODE], {
              type: "application/javascript",
            });
            const workletUrl = URL.createObjectURL(blob);
            await ctx.audioWorklet.addModule(workletUrl);
            URL.revokeObjectURL(workletUrl);

            const workletNode = new AudioWorkletNode(
              ctx,
              "pcm-capture-processor"
            );
            workletNode.port.onmessage = (event) => {
              if (event.data instanceof Float32Array) {
                handleAudioSamples(event.data);
              }
            };
            source.connect(workletNode);
            workletNode.connect(muteGain);
            muteGain.connect(ctx.destination);
            micWorkletRef.current = workletNode;
            usedWorklet = true;
          } catch {
            usedWorklet = false;
          }
        }

        if (!usedWorklet) {
          const processor = ctx.createScriptProcessor(4096, 1, 1);
          processor.onaudioprocess = (event) => {
            handleAudioSamples(event.inputBuffer.getChannelData(0));
          };
          source.connect(processor);
          processor.connect(muteGain);
          muteGain.connect(ctx.destination);
          micProcessorRef.current = processor;
        }

        setMicOn(true);
        micOnRef.current = true;
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Microphone access denied. Check browser permissions.";
        setErrorMessage(
          `${msg} — You can still use Silent Type-to-Voice below.`
        );
        setMicOn(false);
        micOnRef.current = false;
        return false;
      } finally {
        micStartingPromiseRef.current = null;
      }
    })();

    micStartingPromiseRef.current = startPromise;
    return startPromise;
  }, []);

  const stopCamera = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    if (hiddenCamVideoRef.current) {
      hiddenCamVideoRef.current.srcObject = null;
    }
    prevMotionFrameRef.current = null;
    setCameraStream(null);
    setCameraOn(false);
    cameraOnRef.current = false;
  }, []);

  const startCamera = useCallback(
    async (
      facingOverride?: "user" | "environment",
      zoomOverride?: "0.5x" | "1x"
    ) => {
      const targetFacing = facingOverride ?? cameraFacingRef.current;
      const targetZoom = zoomOverride ?? cameraZoomModeRef.current;

      if (cameraStreamRef.current && !facingOverride && !zoomOverride) {
        setCameraOn(true);
        cameraOnRef.current = true;
        return true;
      }

      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }

      try {
        // Prefer ultra-wide lens if device exposes one and 0.5x is selected
        let preferredDeviceId: string | undefined;
        if (targetZoom === "0.5x" && navigator.mediaDevices?.enumerateDevices) {
          try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = devices.filter((d) => d.kind === "videoinput");
            const wideMatch = videoInputs.find((d) => {
              const label = d.label.toLowerCase();
              const matchesSide =
                targetFacing === "user"
                  ? label.includes("front") || label.includes("user")
                  : label.includes("back") || label.includes("rear") || label.includes("environment");
              const isUltraWide =
                label.includes("ultra") ||
                label.includes("wide") ||
                label.includes("0.5");
              return isUltraWide && (matchesSide || videoInputs.length <= 3);
            });
            if (wideMatch?.deviceId) {
              preferredDeviceId = wideMatch.deviceId;
            }
          } catch {
            // ignore enumerateDevices errors
          }
        }

        let stream: MediaStream;
        const baseConstraints: MediaTrackConstraints = {
          width: { ideal: 960 },
          height: { ideal: 720 },
          ...(preferredDeviceId
            ? { deviceId: { exact: preferredDeviceId } }
            : { facingMode: { exact: targetFacing } }),
        };

        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: baseConstraints,
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: targetFacing,
              width: { ideal: 960 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        }

        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack) {
          // Set hardware optical zoom to widest supported (e.g. 0.5x or 1x)
          try {
            const caps = videoTrack.getCapabilities?.() as
              | (MediaTrackCapabilities & {
                  zoom?: { min?: number; max?: number };
                })
              | undefined;
            if (caps?.zoom && typeof caps.zoom.min === "number") {
              const targetHwZoom =
                targetZoom === "0.5x"
                  ? caps.zoom.min
                  : Math.min(caps.zoom.max ?? 1, Math.max(caps.zoom.min, 1));
              await videoTrack.applyConstraints({
                advanced: [{ zoom: targetHwZoom } as MediaTrackConstraintSet],
              });
            }
          } catch {
            // zoom constraint unsupported on this device/browser
          }

          videoTrack.onended = () => {
            stopCamera();
          };
        }

        cameraStreamRef.current = stream;
        if (!hiddenCamVideoRef.current) {
          hiddenCamVideoRef.current = attachDomHiddenVideo();
        }
        hiddenCamVideoRef.current.srcObject = stream;
        await hiddenCamVideoRef.current.play().catch(() => {});

        prevMotionFrameRef.current = null;
        cameraFacingRef.current = targetFacing;
        cameraZoomModeRef.current = targetZoom;
        setCameraFacing(targetFacing);
        setCameraZoomMode(targetZoom);
        setCameraStream(stream);
        setCameraOn(true);
        cameraOnRef.current = true;
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Camera could not start. Please allow camera permission.";
        setErrorMessage(msg);
        setCameraOn(false);
        cameraOnRef.current = false;
        return false;
      }
    },
    [stopCamera]
  );

  const switchCameraFacing = useCallback(async () => {
    const nextFacing =
      cameraFacingRef.current === "user" ? "environment" : "user";
    cameraFacingRef.current = nextFacing;
    setCameraFacing(nextFacing);
    await startCamera(nextFacing, cameraZoomModeRef.current);
  }, [startCamera]);

  const toggleCameraZoomMode = useCallback(async () => {
    const nextZoom = cameraZoomModeRef.current === "0.5x" ? "1x" : "0.5x";
    cameraZoomModeRef.current = nextZoom;
    setCameraZoomMode(nextZoom);
    if (cameraOnRef.current) {
      await startCamera(cameraFacingRef.current, nextZoom);
    }
  }, [startCamera]);

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (hiddenScreenVideoRef.current) {
      hiddenScreenVideoRef.current.srcObject = null;
    }
    setScreenStream(null);
    setScreenOn(false);
    screenOnRef.current = false;
  }, []);

  const clearSharedSnapshot = useCallback(() => {
    if (sharedSnapshotUrl) {
      URL.revokeObjectURL(sharedSnapshotUrl);
    }
    snapshotImageRef.current = null;
    setSharedSnapshotUrl(null);
  }, [sharedSnapshotUrl]);

  const shareSnapshotBlob = useCallback(
    (blob: Blob) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        if (sharedSnapshotUrl) {
          URL.revokeObjectURL(sharedSnapshotUrl);
        }
        snapshotImageRef.current = img;
        setSharedSnapshotUrl(url);
        setErrorMessage(null);
      };
      img.src = url;
    },
    [sharedSnapshotUrl]
  );

  const startScreenShare = useCallback(async () => {
    setScreenPolicyNotice(null);
    const nativeBridge = getNativeIosBridge();
    if (nativeBridge) {
      nativeBridge.postMessage({ action: "start_screen_share" });
      return true;
    }
    if (screenStreamRef.current) {
      setScreenOn(true);
      screenOnRef.current = true;
      return true;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setScreenPolicyNotice(
        "Live screen sharing isn't supported in this mobile/embedded browser. Upload a screenshot with the Paperclip button so Allen can see your screen."
      );
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });

      screenStreamRef.current = stream;
      if (!hiddenScreenVideoRef.current) {
        hiddenScreenVideoRef.current = attachDomHiddenVideo();
      }
      hiddenScreenVideoRef.current.srcObject = stream;
      await hiddenScreenVideoRef.current.play().catch(() => {});

      const [track] = stream.getVideoTracks();
      if (track) {
        track.onended = () => {
          stopScreenShare();
        };
      }

      clearSharedSnapshot();
      setScreenStream(stream);
      setScreenOn(true);
      screenOnRef.current = true;
      return true;
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "";
      const errName = err instanceof DOMException ? err.name : "";
      const lower = rawMsg.toLowerCase();

      if (
        lower.includes("permissions policy") ||
        lower.includes("disallowed") ||
        errName === "NotAllowedError"
      ) {
        setScreenPolicyNotice(
          "Live screen sharing is blocked inside this embedded preview frame. Open the standalone app tab (ais-dev / Shared App URL) for live screen share, or upload a screenshot right here."
        );
      } else if (errName !== "AbortError" && !lower.includes("cancel")) {
        setErrorMessage(rawMsg || "Could not start screen sharing.");
      }

      setScreenOn(false);
      screenOnRef.current = false;
      return false;
    }
  }, [clearSharedSnapshot, stopScreenShare]);

  // Unified 1 FPS vision compositor (Camera + Screen Share + uploaded Photo simultaneously)
  useEffect(() => {
    if (videoIntervalRef.current !== null) {
      window.clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }

    if (!cameraOn && !screenOn && !sharedSnapshotUrl) return;

    if (!frameCanvasRef.current) {
      frameCanvasRef.current = document.createElement("canvas");
    }
    if (!motionCanvasRef.current) {
      const mc = document.createElement("canvas");
      mc.width = 24;
      mc.height = 18;
      motionCanvasRef.current = mc;
    }

    const sendFrameTick = () => {
      const nativeBridge = getNativeIosBridge();
      const ws = wsRef.current;
      if (!nativeBridge && (!ws || ws.readyState !== WebSocket.OPEN)) return;
      if (statusRef.current !== "ready") return;

      const camActive =
        cameraOnRef.current &&
        hiddenCamVideoRef.current &&
        hiddenCamVideoRef.current.readyState >= 2;
      const scrVideoActive =
        screenOnRef.current &&
        hiddenScreenVideoRef.current &&
        hiddenScreenVideoRef.current.readyState >= 2;
      const snapActive = !scrVideoActive && snapshotImageRef.current !== null;
      const scrActive = scrVideoActive || snapActive;

      if (!camActive && !scrActive) return;

      const canvas = frameCanvasRef.current!;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const screenSource: CanvasImageSource | null = scrVideoActive
        ? hiddenScreenVideoRef.current
        : snapshotImageRef.current;

      const drawMediaFit = (
        media: CanvasImageSource,
        srcW: number,
        srcH: number,
        boxX: number,
        boxY: number,
        boxW: number,
        boxH: number,
        contain: boolean
      ) => {
        const vw = srcW || boxW;
        const vh = srcH || boxH;
        const scale = contain
          ? Math.min(boxW / vw, boxH / vh)
          : Math.max(boxW / vw, boxH / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        const dx = boxX + (boxW - dw) / 2;
        const dy = boxY + (boxH - dh) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.rect(boxX, boxY, boxW, boxH);
        ctx.clip();
        ctx.drawImage(media, dx, dy, dw, dh);
        ctx.restore();
      };

      const getSourceDims = (src: CanvasImageSource) => {
        if (src instanceof HTMLVideoElement) {
          return { w: src.videoWidth || 540, h: src.videoHeight || 960 };
        }
        if (src instanceof HTMLImageElement) {
          return { w: src.naturalWidth || 540, h: src.naturalHeight || 960 };
        }
        return { w: 540, h: 960 };
      };

      const isWideContain = cameraZoomModeRef.current === "0.5x";

      if (camActive && scrActive && screenSource && hiddenCamVideoRef.current) {
        const scrDims = getSourceDims(screenSource);
        // Vertical rectangle screen on left (405x720) + square camera on right (280x280)
        canvas.width = 720;
        canvas.height = 720;
        ctx.fillStyle = "#090d16";
        ctx.fillRect(0, 0, 720, 720);

        drawMediaFit(
          screenSource,
          scrDims.w,
          scrDims.h,
          12,
          12,
          392,
          696,
          true
        );
        drawMediaFit(
          hiddenCamVideoRef.current,
          hiddenCamVideoRef.current.videoWidth || 640,
          hiddenCamVideoRef.current.videoHeight || 480,
          422,
          220,
          284,
          284,
          isWideContain
        );

        ctx.fillStyle = "rgba(9, 13, 22, 0.78)";
        ctx.fillRect(18, 18, 128, 26);
        ctx.fillRect(430, 228, 128, 26);

        ctx.fillStyle = "#f8fafc";
        ctx.font = "600 13px sans-serif";
        ctx.fillText("USER SCREEN", 26, 36);
        ctx.fillText("USER CAMERA", 438, 246);
      } else if (scrActive && screenSource) {
        // Send vertical rectangle 540x960 frame for screen share
        const scrDims = getSourceDims(screenSource);
        canvas.width = 540;
        canvas.height = 960;
        ctx.fillStyle = "#090d16";
        ctx.fillRect(0, 0, 540, 960);
        drawMediaFit(screenSource, scrDims.w, scrDims.h, 0, 0, 540, 960, true);
      } else if (camActive && hiddenCamVideoRef.current) {
        canvas.width = 640;
        canvas.height = 640;
        ctx.fillStyle = "#090d16";
        ctx.fillRect(0, 0, 640, 640);
        drawMediaFit(
          hiddenCamVideoRef.current,
          hiddenCamVideoRef.current.videoWidth || 640,
          hiddenCamVideoRef.current.videoHeight || 480,
          0,
          0,
          640,
          640,
          isWideContain
        );
      }

      const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
      const base64 = dataUrl.split(",")[1];
      if (!base64) return;

      const frameSource =
        camActive && scrActive ? "both" : scrActive ? "screen" : "camera";

      if (nativeBridge) {
        nativeBridge.postMessage({
          action: "video_frame",
          data: base64,
          source: frameSource,
        });
      } else if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "video",
            data: base64,
            source: frameSource,
          })
        );
      }

      // Visual motion/teasing detection on camera when Allen is idle
      if (camActive && hiddenCamVideoRef.current) {
        const mc = motionCanvasRef.current!;
        const mctx = mc.getContext("2d", { willReadFrequently: true });
        if (mctx) {
          mctx.drawImage(hiddenCamVideoRef.current, 0, 0, 24, 18);
          const pixels = mctx.getImageData(0, 0, 24, 18).data;
          if (prevMotionFrameRef.current) {
            let changedCells = 0;
            const totalCells = 24 * 18;
            for (let i = 0; i < pixels.length; i += 4) {
              const lumaCurr =
                0.299 * pixels[i] +
                0.587 * pixels[i + 1] +
                0.114 * pixels[i + 2];
              const lumaPrev =
                0.299 * prevMotionFrameRef.current[i] +
                0.587 * prevMotionFrameRef.current[i + 1] +
                0.114 * prevMotionFrameRef.current[i + 2];
              if (Math.abs(lumaCurr - lumaPrev) > 28) {
                changedCells++;
              }
            }
            const motionRatio = changedCells / totalCells;
            const now = Date.now();
            if (
              motionRatio > 0.24 &&
              !isAllenSpeakingRef.current &&
              now - lastVisualCueTimeRef.current > 12000
            ) {
              lastVisualCueTimeRef.current = now;
              const cueText =
                "[Live camera notice: User just made a noticeable gesture, face, or movement on camera. Look at the latest camera frame—if they are teasing you, waving, or showing something, react right away like a close friend!]";
              if (nativeBridge) {
                nativeBridge.postMessage({
                  action: "visual_cue",
                  text: cueText,
                });
              } else if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: "visual_cue",
                    text: cueText,
                  })
                );
              }
            }
          }
          prevMotionFrameRef.current = new Uint8ClampedArray(pixels);
        }
      }
    };

    sendFrameTick();
    videoIntervalRef.current = window.setInterval(sendFrameTick, 1000);
    return () => {
      if (videoIntervalRef.current !== null) {
        window.clearInterval(videoIntervalRef.current);
        videoIntervalRef.current = null;
      }
    };
  }, [cameraOn, screenOn, sharedSnapshotUrl]);

  const disconnect = useCallback(() => {
    const nativeBridge = getNativeIosBridge();
    if (nativeBridge) {
      nativeBridge.postMessage({ action: "stop" });
      setMicOn(false);
      micOnRef.current = false;
      setMicLevel(0);
      isAllenSpeakingRef.current = false;
      setIsAllenSpeaking(false);
      setSpeechLevel(0);
      statusRef.current = "disconnected";
      setStatus("disconnected");
      setLiveUserSubtitle("");
      setLiveAllenSubtitle("");
      setExpression("neutral");
      setGesture("none");
      return;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "stop" }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    stopMicCapture();
    stopOutputPlayback();
    statusRef.current = "disconnected";
    setStatus("disconnected");
    setLiveUserSubtitle("");
    setLiveAllenSubtitle("");
    setExpression("neutral");
    setGesture("none");
  }, [stopMicCapture, stopOutputPlayback]);

  const connect = useCallback(
    async (options?: {
      withMic?: boolean;
      overrideVoice?: VoiceName;
      initialPrompt?: string;
    }) => {
      const chosenVoice = options?.overrideVoice ?? voiceNameRef.current;
      const shouldEnableMic = options?.withMic ?? inputMode === "voice";

      setErrorMessage(null);
      statusRef.current = "connecting";
      setStatus("connecting");

      const nativeBridge = getNativeIosBridge();
      if (nativeBridge) {
        const recentHistory = transcriptsRef.current.slice(-10).map((t) => ({
          speaker: t.speaker,
          text: t.text,
        }));
        if (options?.initialPrompt?.trim()) {
          const promptText = options.initialPrompt.trim();
          setLiveUserSubtitle(toHinglish(promptText));
          setTranscripts((prev) => [
            ...prev.slice(-199),
            {
              id: `${Date.now()}-you`,
              speaker: "you",
              text: toHinglish(promptText),
              timestamp: Date.now(),
              via: "text",
            },
          ]);
        }
        setMicOn(shouldEnableMic);
        micOnRef.current = shouldEnableMic;
        nativeBridge.postMessage({
          action: "start",
          voiceName: chosenVoice,
          withMic: shouldEnableMic,
          recentHistory,
          initialPrompt: options?.initialPrompt?.trim() || "",
        });
        return true;
      }

      // MUST initialize audio contexts directly inside the click gesture
      try {
        await ensureOutputAudioContext();
        startSpeechMonitor();
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Audio output could not initialize."
        );
      }

      if (shouldEnableMic) {
        void startMicCapture();
      }

      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }

      return new Promise<boolean>((resolve) => {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const wsUrl = `${protocol}//${window.location.host}/ws/live`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        let settled = false;

        ws.onopen = () => {
          const recentHistory = transcriptsRef.current.slice(-10).map((t) => ({
            speaker: t.speaker,
            text: t.text,
          }));
          ws.send(
            JSON.stringify({
              type: "start",
              voiceName: chosenVoice,
              recentHistory,
            })
          );
        };

        ws.onmessage = async (event) => {
          let msg: {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
            reason?: string;
            name?: string;
            args?: Record<string, unknown>;
          };
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }

          if (msg.type === "connected" || msg.type === "ready") {
            statusRef.current = "ready";
            setStatus("ready");
            setErrorMessage(null);

            if (!settled) {
              settled = true;
              resolve(true);
            }

            if (msg.type === "connected" && options?.initialPrompt?.trim()) {
              const promptText = options.initialPrompt.trim();
              setLiveUserSubtitle(toHinglish(promptText));
              setTranscripts((prev) => [
                ...prev.slice(-79),
                {
                  id: `${Date.now()}-you`,
                  speaker: "you",
                  text: toHinglish(promptText),
                  timestamp: Date.now(),
                  via: "text",
                },
              ]);
              ws.send(JSON.stringify({ type: "text", text: promptText }));
            }
          } else if (msg.type === "audio" && msg.data) {
            scheduleAudioChunk(msg.data);
          } else if (msg.type === "interrupted") {
            stopOutputPlayback();
            commitTurnTranscripts();
          } else if (msg.type === "input_transcript" && msg.text) {
            if (!userTurnActiveRef.current) {
              currentUserLineRef.current = msg.text;
              userTurnActiveRef.current = true;
            } else {
              currentUserLineRef.current += msg.text;
            }
            const cleanUser = toHinglish(currentUserLineRef.current).trim();
            if (isMeaningfulTranscript(cleanUser)) {
              setLiveUserSubtitle(cleanUser);
            }
          } else if (msg.type === "output_transcript" && msg.text) {
            if (!allenTurnActiveRef.current) {
              currentAllenLineRef.current = msg.text;
              allenTurnActiveRef.current = true;
            } else {
              currentAllenLineRef.current += msg.text;
            }
            const cleanText = toHinglish(currentAllenLineRef.current).trim();
            if (isMeaningfulTranscript(cleanText)) {
              setLiveAllenSubtitle(cleanText);
            }

            if (Date.now() - lastExpressionToolTimeRef.current > 2800) {
              const inferred = inferFallbackExpression(cleanText);
              if (inferred) {
                setExpression(inferred);
              }
            }
          } else if (msg.type === "turn_complete") {
            commitTurnTranscripts();
          } else if (msg.type === "avatar_action") {
            if (msg.name === "setExpression") {
              const exp = String(msg.args?.expression ?? "") as AllenExpression;
              if (ALLOWED_EXPRESSIONS.has(exp)) {
                lastExpressionToolTimeRef.current = Date.now();
                setExpression(exp);
              }
            } else if (msg.name === "performGesture") {
              const gest = String(msg.args?.gesture ?? "") as AllenGesture;
              if (ALLOWED_GESTURES.has(gest)) {
                triggerGesture(gest);
              }
            }
          } else if (msg.type === "error") {
            statusRef.current = "error";
            setStatus("error");
            setErrorMessage(msg.message || "WebSocket connection error.");
            stopMicCapture();
            stopOutputPlayback();
            if (!settled) {
              settled = true;
              resolve(false);
            }
          } else if (msg.type === "closed") {
            statusRef.current = "disconnected";
            setStatus("disconnected");
            stopMicCapture();
            if (!settled) {
              settled = true;
              resolve(false);
            }
          }
        };

        ws.onerror = () => {
          statusRef.current = "error";
          setStatus("error");
          setErrorMessage(
            "Live WebSocket connection error. Check your network or API key and try again."
          );
          stopMicCapture();
          stopOutputPlayback();
          if (!settled) {
            settled = true;
            resolve(false);
          }
        };

        ws.onclose = () => {
          if (statusRef.current === "connecting") {
            statusRef.current = "error";
            setStatus("error");
            setErrorMessage(
              "Could not establish live session. Please try again."
            );
          } else if (statusRef.current === "ready") {
            statusRef.current = "disconnected";
            setStatus("disconnected");
          }
          stopMicCapture();
          if (!settled) {
            settled = true;
            resolve(false);
          }
        };
      });
    },
    [
      commitTurnTranscripts,
      ensureOutputAudioContext,
      inputMode,
      scheduleAudioChunk,
      startMicCapture,
      startSpeechMonitor,
      stopMicCapture,
      stopOutputPlayback,
      triggerGesture,
    ]
  );

  const sendTextPrompt = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      const nativeBridge = getNativeIosBridge();
      if (nativeBridge) {
        if (statusRef.current !== "ready") {
          await connect({
            withMic: inputMode === "voice" && micOnRef.current,
            initialPrompt: text,
          });
          return;
        }
        currentUserLineRef.current = "";
        currentAllenLineRef.current = "";
        userTurnActiveRef.current = false;
        allenTurnActiveRef.current = false;
        const displayText = toHinglish(text);
        setLiveUserSubtitle(displayText);
        setTranscripts((prev) => [
          ...prev.slice(-199),
          {
            id: `${Date.now()}-you`,
            speaker: "you",
            text: displayText,
            timestamp: Date.now(),
            via: "text",
          },
        ]);
        nativeBridge.postMessage({ action: "send_text", text });
        return;
      }

      await ensureOutputAudioContext();
      startSpeechMonitor();

      if (
        statusRef.current !== "ready" ||
        wsRef.current?.readyState !== WebSocket.OPEN
      ) {
        await connect({
          withMic: inputMode === "voice" && micOnRef.current,
          initialPrompt: text,
        });
        return;
      }

      stopOutputPlayback();
      currentUserLineRef.current = "";
      currentAllenLineRef.current = "";
      userTurnActiveRef.current = false;
      allenTurnActiveRef.current = false;
      const displayText = toHinglish(text);
      setLiveUserSubtitle(displayText);

      setTranscripts((prev) => [
        ...prev.slice(-79),
        {
          id: `${Date.now()}-you`,
          speaker: "you",
          text: displayText,
          timestamp: Date.now(),
          via: "text",
        },
      ]);

      wsRef.current.send(JSON.stringify({ type: "text", text }));
    },
    [
      connect,
      ensureOutputAudioContext,
      inputMode,
      startSpeechMonitor,
      stopOutputPlayback,
    ]
  );

  const deleteTranscriptEntry = useCallback((id: string) => {
    setTranscripts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearTranscripts = useCallback(() => {
    setTranscripts([]);
    setLiveUserSubtitle("");
    setLiveAllenSubtitle("");
  }, []);

  const sendNormalTextChat = useCallback(
    async (rawText: string, attachment?: ChatAttachment | null) => {
      const text = rawText.trim();
      if (!text && !attachment) return;

      const userDisplay = text
        ? toHinglish(text)
        : `Sent ${attachment?.kind ?? "file"}: ${attachment?.name ?? ""}`;

      const userEntry: TranscriptEntry = {
        id: `${Date.now()}-you`,
        speaker: "you",
        text: userDisplay,
        timestamp: Date.now(),
        via: "chat",
        attachment: attachment
          ? {
              name: attachment.name,
              kind: attachment.kind,
              mimeType: attachment.mimeType,
            }
          : undefined,
      };

      const historySnapshot = transcriptsRef.current.slice(-14).map((t) => ({
        speaker: t.speaker,
        text: t.text,
      }));

      setTranscripts((prev) => [...prev.slice(-199), userEntry]);
      setIsNormalChatLoading(true);
      setErrorMessage(null);

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: historySnapshot,
            attachment: attachment
              ? {
                  name: attachment.name,
                  mimeType: attachment.mimeType,
                  data: attachment.base64Data,
                  kind: attachment.kind,
                }
              : undefined,
          }),
        });

        const payload = (await res.json()) as {
          reply?: string;
          error?: string;
        };

        if (!res.ok || !payload.reply) {
          throw new Error(payload.error || "Could not get reply from Allen.");
        }

        const allenEntry: TranscriptEntry = {
          id: `${Date.now()}-allen`,
          speaker: "allen",
          text: toHinglish(payload.reply),
          timestamp: Date.now(),
          via: "chat",
        };
        setTranscripts((prev) => [...prev.slice(-199), allenEntry]);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to send message."
        );
      } finally {
        setIsNormalChatLoading(false);
      }
    },
    []
  );

  const sendLiveAttachment = useCallback(
    async (attachment: ChatAttachment, promptText?: string) => {
      const trimmedPrompt = (promptText ?? "").trim();

      if (attachment.kind === "image") {
        // Show photo in live screen/media preview & stream to Gemini Live
        const byteChars = atob(attachment.base64Data);
        const bytes = new Uint8Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) {
          bytes[i] = byteChars.charCodeAt(i);
        }
        shareSnapshotBlob(new Blob([bytes], { type: attachment.mimeType }));
        await sendTextPrompt(
          trimmedPrompt ||
            `Maine ek photo bheja hai ("${attachment.name}"). Dekh ke bata kaisa hai aur respond kar!`
        );
        return;
      }

      // PDF or Video: analyze with Gemini 4 Hydrogen on server and feed context to Live session
      setIsAnalyzingAttachment(true);
      setErrorMessage(null);
      try {
        const res = await fetch("/api/analyze-attachment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: attachment.name,
            mimeType: attachment.mimeType,
            data: attachment.base64Data,
            kind: attachment.kind,
            prompt: trimmedPrompt,
          }),
        });
        const data = (await res.json()) as {
          summary?: string;
          error?: string;
        };
        if (!res.ok || !data.summary) {
          throw new Error(
            data.error || `Could not process ${attachment.kind} file.`
          );
        }

        const userLabel =
          trimmedPrompt ||
          `Uploaded ${attachment.kind.toUpperCase()}: ${attachment.name}`;
        const promptForLive = `[User uploaded ${attachment.kind.toUpperCase()} "${attachment.name}"${trimmedPrompt ? ` and asked: "${trimmedPrompt}"` : ""}]. File contents:\n${data.summary}\n\nRespond directly as Allen in casual Hinglish about this ${attachment.kind}!`;

        setTranscripts((prev) => [
          ...prev.slice(-199),
          {
            id: `${Date.now()}-you`,
            speaker: "you",
            text: toHinglish(userLabel),
            timestamp: Date.now(),
            via: "text",
            attachment: {
              name: attachment.name,
              kind: attachment.kind,
              mimeType: attachment.mimeType,
            },
          },
        ]);

        await ensureOutputAudioContext();
        startSpeechMonitor();
        if (
          statusRef.current !== "ready" ||
          wsRef.current?.readyState !== WebSocket.OPEN
        ) {
          await connect({
            withMic: inputMode === "voice" && micOnRef.current,
            initialPrompt: promptForLive,
          });
        } else {
          stopOutputPlayback();
          currentUserLineRef.current = "";
          currentAllenLineRef.current = "";
          userTurnActiveRef.current = false;
          allenTurnActiveRef.current = false;
          setLiveUserSubtitle(toHinglish(userLabel));
          wsRef.current.send(
            JSON.stringify({ type: "text", text: promptForLive })
          );
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Attachment upload failed."
        );
      } finally {
        setIsAnalyzingAttachment(false);
      }
    },
    [
      connect,
      ensureOutputAudioContext,
      inputMode,
      sendTextPrompt,
      shareSnapshotBlob,
      startSpeechMonitor,
      stopOutputPlayback,
    ]
  );

  const toggleMic = useCallback(async () => {
    const nativeBridge = getNativeIosBridge();
    if (nativeBridge) {
      if (micOnRef.current) {
        setMicOn(false);
        micOnRef.current = false;
        setMicLevel(0);
        nativeBridge.postMessage({ action: "set_mic", enabled: false });
        return;
      }
      if (statusRef.current !== "ready") {
        setInputMode("voice");
        await connect({ withMic: true });
        return;
      }
      setMicOn(true);
      micOnRef.current = true;
      nativeBridge.postMessage({ action: "set_mic", enabled: true });
      return;
    }

    await ensureOutputAudioContext();
    if (micOnRef.current) {
      stopMicCapture();
      return;
    }
    if (statusRef.current !== "ready") {
      setInputMode("voice");
      await connect({ withMic: true });
      return;
    }
    await startMicCapture();
  }, [connect, ensureOutputAudioContext, startMicCapture, stopMicCapture]);

  const toggleCamera = useCallback(async () => {
    if (cameraOnRef.current) {
      stopCamera();
      return;
    }
    await startCamera();
  }, [startCamera, stopCamera]);

  const toggleScreenShare = useCallback(async () => {
    const nativeBridge = getNativeIosBridge();
    if (nativeBridge) {
      nativeBridge.postMessage({ action: "start_screen_share" });
      return;
    }
    if (screenOnRef.current) {
      stopScreenShare();
      return;
    }
    await startScreenShare();
  }, [startScreenShare, stopScreenShare]);

  const switchMode = useCallback(
    async (mode: InputMode) => {
      setInputMode(mode);
      const nativeBridge = getNativeIosBridge();
      if (nativeBridge) {
        if (mode === "silent_type") {
          setMicOn(false);
          micOnRef.current = false;
          setMicLevel(0);
          nativeBridge.postMessage({ action: "set_mic", enabled: false });
          if (statusRef.current === "disconnected") {
            await connect({ withMic: false });
          }
        } else {
          if (statusRef.current === "disconnected") {
            await connect({ withMic: true });
          } else if (!micOnRef.current) {
            setMicOn(true);
            micOnRef.current = true;
            nativeBridge.postMessage({ action: "set_mic", enabled: true });
          }
        }
        return;
      }

      if (mode === "silent_type") {
        if (micOnRef.current) {
          stopMicCapture();
        }
        if (statusRef.current === "disconnected") {
          await connect({ withMic: false });
        }
      } else {
        await ensureOutputAudioContext();
        if (statusRef.current === "disconnected") {
          await connect({ withMic: true });
        } else if (!micOnRef.current) {
          await startMicCapture();
        }
      }
    },
    [connect, ensureOutputAudioContext, startMicCapture, stopMicCapture]
  );

  const changeVoice = useCallback(
    async (nextVoice: VoiceName) => {
      setVoiceName(nextVoice);
      voiceNameRef.current = nextVoice;
      if (statusRef.current === "ready") {
        const keepMic = micOnRef.current;
        disconnect();
        await connect({ withMic: keepMic, overrideVoice: nextVoice });
      }
    },
    [connect, disconnect]
  );

  // Listen to native iOS events when running inside the AllenLive WKWebView wrapper
  useEffect(() => {
    window.__allenNativeEvent = (msg) => {
      if (!msg?.type) return;
      if (msg.type === "connected" || msg.type === "ready") {
        statusRef.current = "ready";
        setStatus("ready");
        setErrorMessage(null);
      } else if (msg.type === "status" && msg.status) {
        statusRef.current = msg.status;
        setStatus(msg.status);
        if (typeof msg.micOn === "boolean") {
          setMicOn(msg.micOn);
          micOnRef.current = msg.micOn;
        }
      } else if (msg.type === "mic_level") {
        setMicLevel(typeof msg.level === "number" ? msg.level : 0);
      } else if (msg.type === "speech_level") {
        const lvl = typeof msg.level === "number" ? msg.level : 0;
        const speaking = Boolean(msg.speaking);
        setSpeechLevel(lvl);
        setIsAllenSpeaking(speaking);
        isAllenSpeakingRef.current = speaking;
      } else if (msg.type === "input_transcript" && msg.text) {
        if (!userTurnActiveRef.current) {
          currentUserLineRef.current = msg.text;
          userTurnActiveRef.current = true;
        } else {
          currentUserLineRef.current += msg.text;
        }
        const cleanUser = toHinglish(currentUserLineRef.current).trim();
        if (isMeaningfulTranscript(cleanUser)) {
          setLiveUserSubtitle(cleanUser);
        }
      } else if (msg.type === "output_transcript" && msg.text) {
        if (!allenTurnActiveRef.current) {
          currentAllenLineRef.current = msg.text;
          allenTurnActiveRef.current = true;
        } else {
          currentAllenLineRef.current += msg.text;
        }
        const cleanText = toHinglish(currentAllenLineRef.current).trim();
        if (isMeaningfulTranscript(cleanText)) {
          setLiveAllenSubtitle(cleanText);
        }
        if (Date.now() - lastExpressionToolTimeRef.current > 2800) {
          const inferred = inferFallbackExpression(cleanText);
          if (inferred) {
            setExpression(inferred);
          }
        }
      } else if (msg.type === "turn_complete") {
        commitTurnTranscripts();
      } else if (msg.type === "interrupted") {
        setIsAllenSpeaking(false);
        isAllenSpeakingRef.current = false;
        setSpeechLevel(0);
        commitTurnTranscripts();
      } else if (msg.type === "avatar_action") {
        if (msg.name === "setExpression") {
          const exp = String(msg.args?.expression ?? "") as AllenExpression;
          if (ALLOWED_EXPRESSIONS.has(exp)) {
            lastExpressionToolTimeRef.current = Date.now();
            setExpression(exp);
          }
        } else if (msg.name === "performGesture") {
          const gest = String(msg.args?.gesture ?? "") as AllenGesture;
          if (ALLOWED_GESTURES.has(gest)) {
            triggerGesture(gest);
          }
        }
      } else if (msg.type === "screen_broadcast") {
        setScreenOn(Boolean(msg.active));
        screenOnRef.current = Boolean(msg.active);
      } else if (msg.type === "error") {
        statusRef.current = "error";
        setStatus("error");
        setErrorMessage(msg.message || "Live connection error.");
        setMicOn(false);
        micOnRef.current = false;
      } else if (msg.type === "closed") {
        statusRef.current = "disconnected";
        setStatus("disconnected");
        setMicOn(false);
        micOnRef.current = false;
      }
    };
    return () => {
      delete window.__allenNativeEvent;
    };
  }, [commitTurnTranscripts, triggerGesture]);

  // Keep AudioContexts resumed when user switches tabs/windows
  useEffect(() => {
    const onVisibility = () => {
      if (statusRef.current === "ready") {
        if (outputAudioCtxRef.current?.state === "suspended") {
          void outputAudioCtxRef.current.resume().catch(() => {});
        }
        if (inputAudioCtxRef.current?.state === "suspended") {
          void inputAudioCtxRef.current.resume().catch(() => {});
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    return () => {
      if (speechRafRef.current !== null) {
        cancelAnimationFrame(speechRafRef.current);
      }
      if (gestureTimeoutRef.current) {
        clearTimeout(gestureTimeoutRef.current);
      }
      if (expressionResetTimeoutRef.current) {
        clearTimeout(expressionResetTimeoutRef.current);
      }
      if (videoIntervalRef.current !== null) {
        clearInterval(videoIntervalRef.current);
      }
      hiddenCamVideoRef.current?.remove();
      hiddenScreenVideoRef.current?.remove();
      stopCamera();
      stopScreenShare();
      disconnect();
    };
  }, [disconnect, stopCamera, stopScreenShare]);

  return {
    status,
    errorMessage,
    clearError: () => setErrorMessage(null),
    voiceName,
    changeVoice,
    inputMode,
    switchMode,
    micOn,
    micLevel,
    toggleMic,
    speakerMuted,
    toggleSpeakerMute: () => setSpeakerMuted((v) => !v),
    cameraOn,
    cameraFacing,
    cameraZoomMode,
    cameraStream,
    toggleCamera,
    switchCameraFacing,
    toggleCameraZoomMode,
    screenOn,
    screenStream,
    screenPolicyNotice,
    clearScreenPolicyNotice: () => setScreenPolicyNotice(null),
    toggleScreenShare,
    sharedSnapshotUrl,
    shareSnapshotBlob,
    clearSharedSnapshot,
    expression,
    gesture,
    speechLevel,
    isAllenSpeaking,
    transcripts,
    liveUserSubtitle,
    liveAllenSubtitle,
    isNormalChatLoading,
    isAnalyzingAttachment,
    deleteTranscriptEntry,
    clearTranscripts,
    sendNormalTextChat,
    sendLiveAttachment,
    connect,
    disconnect,
    sendTextPrompt,
  };
}
