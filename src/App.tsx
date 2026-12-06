import { ChangeEvent, FormEvent, useRef, useState } from "react";
import {
  FileText,
  Film,
  Image as ImageIcon,
  MessageSquareText,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Paperclip,
  Phone,
  PhoneOff,
  SendHorizontal,
  SlidersHorizontal,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { AllenAvatar } from "./components/AllenAvatar";
import { TranscriptDrawer } from "./components/TranscriptDrawer";
import { VideoPreview } from "./components/VideoPreview";
import { VoicePopover } from "./components/VoicePopover";
import { useAllenLive } from "./hooks/useAllenLive";
import { fileToChatAttachment, formatBytes } from "./lib/fileUtils";
import { ChatAttachment } from "./types/allen";

export default function App() {
  const {
    status,
    errorMessage,
    clearError,
    voiceName,
    changeVoice,
    inputMode,
    switchMode,
    micOn,
    micLevel,
    toggleMic,
    speakerMuted,
    toggleSpeakerMute,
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
    clearScreenPolicyNotice,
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
  } = useAllenLive();

  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [promptInput, setPromptInput] = useState("");
  const [pendingAttachment, setPendingAttachment] =
    useState<ChatAttachment | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isConnected = status === "ready";
  const isConnecting = status === "connecting";

  const stageStatusText =
    status === "connecting"
      ? "Connecting..."
      : isAnalyzingAttachment
        ? "Reading file..."
        : status === "error"
          ? "Error"
          : status === "disconnected"
            ? "Offline"
            : isAllenSpeaking
              ? "Speaking"
              : micOn
                ? "Listening"
                : "Ready";

  const handlePrimaryCallClick = () => {
    if (isConnected || isConnecting) {
      disconnect();
    } else {
      void connect({ withMic: inputMode === "voice" });
    }
  };

  const handlePromptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();
    if ((!trimmed && !pendingAttachment) || isConnecting || isAnalyzingAttachment) {
      return;
    }

    if (pendingAttachment) {
      const chosen = pendingAttachment;
      setPendingAttachment(null);
      setPromptInput("");
      await sendLiveAttachment(chosen, trimmed);
      return;
    }

    setPromptInput("");
    await sendTextPrompt(trimmed);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadError(null);
    clearScreenPolicyNotice();
    try {
      const attachment = await fileToChatAttachment(file);
      if (attachment.kind === "image") {
        // Also immediately display photo preview on stage & feed
        shareSnapshotBlob(file);
      }
      if (pendingAttachment?.previewUrl) {
        URL.revokeObjectURL(pendingAttachment.previewUrl);
      }
      setPendingAttachment(attachment);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Could not attach file."
      );
    }
  };

  const clearPendingAttachment = () => {
    if (pendingAttachment?.previewUrl) {
      URL.revokeObjectURL(pendingAttachment.previewUrl);
    }
    setPendingAttachment(null);
  };

  const hasScreenFeed = screenOn || Boolean(sharedSnapshotUrl);

  return (
    <div className="min-h-[100dvh] bg-[#080c15] text-slate-100 flex flex-col overflow-x-hidden">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2 sm:gap-6 px-3.5 sm:px-7 py-3 border-b border-slate-800/80 bg-[#0a0f1c]">
        <span className="text-base sm:text-lg font-display font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
          Allen Live
        </span>

        <div className="hidden lg:flex items-center gap-2.5 text-xs text-slate-400 whitespace-nowrap">
          <span>Voice Call</span>
          <span aria-hidden="true">·</span>
          <span>Silent Type-to-Voice</span>
          <span aria-hidden="true">·</span>
          <span>Text Chat</span>
          <span aria-hidden="true">·</span>
          <span>Photo, PDF & Video</span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setTranscriptOpen(true)}
            aria-label="Open transcript and text chat"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-slate-700/80 bg-slate-900/70 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquareText className="w-3.5 h-3.5 text-slate-300" />
            <span className="hidden sm:inline">Transcript</span>
          </button>

          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            aria-label="Choose voice"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-slate-700/80 bg-slate-900/70 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-300" />
            <span className="hidden sm:inline">Voice</span>
          </button>

          <button
            type="button"
            onClick={handlePrimaryCallClick}
            disabled={isConnecting}
            className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isConnected
                ? "bg-rose-600 hover:bg-rose-500 text-white"
                : "bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-60"
            }`}
          >
            {isConnected ? (
              <>
                <PhoneOff className="w-3.5 h-3.5" />
                <span>End</span>
                <span className="hidden sm:inline">Live</span>
              </>
            ) : (
              <>
                <Phone className="w-3.5 h-3.5" />
                <span>{isConnecting ? "Connecting..." : "Start Live"}</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 flex flex-col max-w-6xl w-full mx-auto px-3 sm:px-6 py-2.5 sm:py-4 gap-2.5 sm:gap-3.5">
        {(errorMessage || uploadError) && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-rose-500/35 bg-rose-950/40 text-xs sm:text-sm text-rose-100"
          >
            <span>{uploadError || errorMessage}</span>
            <div className="flex items-center gap-2.5 shrink-0">
              {errorMessage && (
                <button
                  type="button"
                  onClick={() => {
                    clearError();
                    void connect({ withMic: inputMode === "voice" });
                  }}
                  className="text-xs font-semibold text-rose-200 hover:text-white underline underline-offset-2 whitespace-nowrap"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  clearError();
                  setUploadError(null);
                }}
                aria-label="Dismiss error"
                className="p-1 text-rose-300 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {screenPolicyNotice && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border border-amber-500/35 bg-amber-950/35 text-xs text-amber-100"
          >
            <span className="flex-1 min-w-[200px]">{screenPolicyNotice}</span>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-xs font-medium text-amber-100 hover:bg-amber-500/30 transition-colors whitespace-nowrap"
              >
                Upload Photo / PDF / Video
              </button>
              <button
                type="button"
                onClick={clearScreenPolicyNotice}
                aria-label="Dismiss screen share notice"
                className="p-1 text-amber-200 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Character Stage */}
        <section
          aria-label="Allen live stage"
          className="relative flex-1 min-h-[340px] sm:min-h-[490px] rounded-2xl border border-slate-800/90 overflow-hidden flex flex-col justify-between"
          style={{
            background:
              "radial-gradient(circle at 50% 42%, #1e4fb8 0%, #102a5c 48%, #091326 100%)",
          }}
        >
          {/* Stage Top Overlay */}
          <div className="relative z-10 flex items-start justify-between px-4 sm:px-5 pt-3.5 sm:pt-4 gap-2">
            <div className="flex flex-col">
              <span className="text-sm font-medium text-slate-100">Allen</span>
              {(cameraOn || hasScreenFeed) && (
                <span className="text-xs text-blue-200/80 mt-0.5">
                  {cameraOn && hasScreenFeed
                    ? "Watching Camera + Screen"
                    : hasScreenFeed
                      ? "Watching Screen"
                      : cameraFacing === "environment"
                        ? "Watching Back Camera"
                        : "Watching Front Camera"}
                </span>
              )}
            </div>

            <div className="flex flex-col items-end gap-2">
              <span className="text-xs font-medium text-slate-200/90">
                {stageStatusText}
              </span>

              {(screenStream || sharedSnapshotUrl || cameraStream) && (
                <div className="flex flex-col sm:flex-row items-end gap-2">
                  <VideoPreview
                    stream={screenStream}
                    label="Screen Live"
                    shape="vertical"
                    onStop={toggleScreenShare}
                  />
                  {!screenStream && sharedSnapshotUrl && (
                    <div className="relative overflow-hidden rounded-xl border border-white/15 bg-slate-950/90 shadow-lg w-24 sm:w-28 aspect-[9/16]">
                      <img
                        src={sharedSnapshotUrl}
                        alt="Shared photo preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain bg-black"
                      />
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between px-2 py-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
                        <span className="text-[10px] font-medium text-slate-100 whitespace-nowrap">
                          Screen/Photo
                        </span>
                        <button
                          type="button"
                          onClick={clearSharedSnapshot}
                          className="text-[10px] font-medium text-rose-300 hover:text-rose-200 transition-colors whitespace-nowrap"
                        >
                          Stop
                        </button>
                      </div>
                    </div>
                  )}
                  <VideoPreview
                    stream={cameraStream}
                    label={cameraFacing === "environment" ? "Back Cam" : "Front Cam"}
                    mirrored={cameraFacing === "user"}
                    shape="square"
                    zoomMode={cameraZoomMode}
                    onToggleZoom={() => void toggleCameraZoomMode()}
                    onStop={toggleCamera}
                    onFlip={() => void switchCameraFacing()}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Center Animated Character */}
          <div className="relative z-0 flex-1 flex items-center justify-center px-4">
            <AllenAvatar
              expression={expression}
              gesture={gesture}
              speechLevel={speechLevel}
              isSpeaking={isAllenSpeaking}
              cameraOn={cameraOn}
              screenOn={hasScreenFeed}
            />
          </div>

          {/* Bottom Stage Subtitles + Media Controls */}
          <div className="relative z-10 px-3.5 sm:px-5 pb-3.5 sm:pb-4 pt-8 bg-gradient-to-t from-[#060a14]/90 via-[#060a14]/45 to-transparent flex flex-col gap-2.5 sm:gap-3">
            {(liveUserSubtitle || liveAllenSubtitle) && (
              <div className="max-w-2xl mx-auto text-center space-y-1 px-3.5 py-2 rounded-xl bg-black/40 backdrop-blur-xs">
                {liveUserSubtitle && (
                  <p className="text-xs sm:text-sm text-slate-200 font-medium">
                    You: {liveUserSubtitle}
                  </p>
                )}
                {liveAllenSubtitle && (
                  <p className="text-sm sm:text-base font-semibold text-white leading-snug">
                    {liveAllenSubtitle}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Media Controls Dock */}
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => void toggleMic()}
                  aria-label={micOn ? "Mute microphone" : "Turn on microphone"}
                  title={micOn ? "Mic On (click to mute)" : "Mic Off (click to speak)"}
                  style={
                    micOn && micLevel > 0.04
                      ? {
                          boxShadow: `0 0 0 ${Math.round(micLevel * 5)}px rgba(96, 165, 250, 0.45)`,
                        }
                      : undefined
                  }
                  className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-xl border transition-all duration-100 ${
                    micOn
                      ? "bg-blue-600 border-blue-400/60 text-white"
                      : "bg-slate-900/75 border-white/15 text-slate-300 hover:bg-slate-800/90 hover:text-white"
                  }`}
                >
                  {micOn ? (
                    <Mic className="w-4 h-4" />
                  ) : (
                    <MicOff className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void toggleCamera()}
                  aria-label={cameraOn ? "Turn off camera" : "Turn on camera"}
                  title={cameraOn ? "Camera On" : "Start Live Camera"}
                  className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-xl border transition-colors ${
                    cameraOn
                      ? "bg-blue-600 border-blue-400/60 text-white"
                      : "bg-slate-900/75 border-white/15 text-slate-300 hover:bg-slate-800/90 hover:text-white"
                  }`}
                >
                  {cameraOn ? (
                    <Video className="w-4 h-4" />
                  ) : (
                    <VideoOff className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void switchCameraFacing()}
                  aria-label="Switch front and back camera"
                  title={
                    cameraFacing === "user"
                      ? "Switch to Back Camera"
                      : "Switch to Front Camera"
                  }
                  className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-xl border transition-colors ${
                    cameraOn && cameraFacing === "environment"
                      ? "bg-blue-600 border-blue-400/60 text-white"
                      : "bg-slate-900/75 border-white/15 text-slate-300 hover:bg-slate-800/90 hover:text-white"
                  }`}
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void toggleScreenShare()}
                  aria-label={
                    screenOn ? "Stop screen share" : "Start live screen share"
                  }
                  title={
                    screenOn
                      ? "Screen Share On"
                      : "Share Screen (works with Camera)"
                  }
                  className={`inline-flex items-center gap-2 h-10 sm:h-11 px-3 sm:px-3.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                    screenOn
                      ? "bg-blue-600 border-blue-400/60 text-white"
                      : "bg-slate-900/75 border-white/15 text-slate-300 hover:bg-slate-800/90 hover:text-white"
                  }`}
                >
                  {screenOn ? (
                    <Monitor className="w-4 h-4" />
                  ) : (
                    <MonitorOff className="w-4 h-4" />
                  )}
                  <span className="hidden sm:inline">
                    {screenOn ? "Sharing Screen" : "Share Screen"}
                  </span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf,video/*"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Upload photo, PDF, or video"
                  title="Upload Photo, PDF, or Video"
                  className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-xl border transition-colors ${
                    pendingAttachment || sharedSnapshotUrl
                      ? "bg-blue-600 border-blue-400/60 text-white"
                      : "bg-slate-900/75 border-white/15 text-slate-300 hover:bg-slate-800/90 hover:text-white"
                  }`}
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={toggleSpeakerMute}
                  aria-label={
                    speakerMuted ? "Unmute Allen audio" : "Mute Allen audio"
                  }
                  title={speakerMuted ? "Allen Voice Muted" : "Allen Voice On"}
                  className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-xl border transition-colors ${
                    speakerMuted
                      ? "bg-rose-950/70 border-rose-500/40 text-rose-300"
                      : "bg-slate-900/75 border-white/15 text-slate-300 hover:bg-slate-800/90 hover:text-white"
                  }`}
                >
                  {speakerMuted ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
              </div>

              {/* Input Mode Switch (Voice vs Hostel Silent Type-to-Voice) */}
              <div
                role="tablist"
                aria-label="Conversation mode"
                className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-white/10"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "voice"}
                  onClick={() => void switchMode("voice")}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    inputMode === "voice"
                      ? "bg-blue-600 text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  Voice Call
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "silent_type"}
                  onClick={() => void switchMode("silent_type")}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    inputMode === "silent_type"
                      ? "bg-blue-600 text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  Silent Type-to-Voice
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Pending Attachment Bar (Photo / PDF / Video for Live Call) */}
        {pendingAttachment && (
          <div className="flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl border border-blue-500/35 bg-blue-950/30 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {pendingAttachment.kind === "pdf" ? (
                <FileText className="w-4 h-4 text-blue-300 shrink-0" />
              ) : pendingAttachment.kind === "video" ? (
                <Film className="w-4 h-4 text-blue-300 shrink-0" />
              ) : (
                <ImageIcon className="w-4 h-4 text-blue-300 shrink-0" />
              )}
              <span className="truncate text-slate-100 font-medium">
                {pendingAttachment.name}
              </span>
              <span className="text-slate-400 font-mono shrink-0">
                {formatBytes(pendingAttachment.sizeBytes)}
              </span>
            </div>
            <button
              type="button"
              onClick={clearPendingAttachment}
              aria-label="Remove attached file"
              className="p-1 text-slate-300 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Live Silent Type-to-Voice Prompt Bar */}
        <form
          onSubmit={(e) => void handlePromptSubmit(e)}
          className="flex items-center gap-2 p-1.5 sm:p-2 rounded-2xl border border-slate-800 bg-[#0d1424]"
        >
          <input
            type="text"
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            placeholder={
              pendingAttachment
                ? `Ask Allen about "${pendingAttachment.name}" or tap Send...`
                : inputMode === "silent_type"
                  ? "Silent mode: type prompt and Allen will speak live..."
                  : "Type a prompt or attach Photo / PDF / Video..."
            }
            className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={
              (!promptInput.trim() && !pendingAttachment) ||
              isConnecting ||
              isAnalyzingAttachment
            }
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:hover:bg-blue-600 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <SendHorizontal className="w-4 h-4" />
            <span>
              {isAnalyzingAttachment ? "Reading..." : "Send"}
            </span>
          </button>
        </form>
      </main>

      <TranscriptDrawer
        open={transcriptOpen}
        onClose={() => setTranscriptOpen(false)}
        entries={transcripts}
        isSending={isNormalChatLoading}
        onSendChat={sendNormalTextChat}
        onDeleteEntry={deleteTranscriptEntry}
        onClearAll={clearTranscripts}
      />

      <VoicePopover
        open={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        selectedVoice={voiceName}
        onSelectVoice={(v) => void changeVoice(v)}
      />
    </div>
  );
}
