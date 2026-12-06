import { RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";

interface VideoPreviewProps {
  stream: MediaStream | null;
  label: string;
  mirrored?: boolean;
  shape?: "square" | "vertical" | "landscape";
  zoomMode?: "0.5x" | "1x";
  onToggleZoom?: () => void;
  onStop: () => void;
  onFlip?: () => void;
}

export function VideoPreview({
  stream,
  label,
  mirrored = false,
  shape = "landscape",
  zoomMode = "1x",
  onToggleZoom,
  onStop,
  onFlip,
}: VideoPreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) {
      void el.play().catch(() => {});
    }
    return () => {
      el.srcObject = null;
    };
  }, [stream]);

  if (!stream) return null;

  const containerClass =
    shape === "square"
      ? "w-32 sm:w-40 aspect-square"
      : shape === "vertical"
        ? "w-24 sm:w-28 aspect-[9/16]"
        : "w-36 sm:w-52 aspect-video";

  const fitClass =
    shape === "vertical" || (shape === "square" && zoomMode === "0.5x")
      ? "object-contain bg-black"
      : "object-cover";

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-white/15 bg-slate-950/95 shadow-lg ${containerClass}`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full ${fitClass} ${mirrored ? "-scale-x-100" : ""}`}
      />
      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-2 py-1.5 bg-gradient-to-b from-black/75 via-black/30 to-transparent">
        <span className="text-[10px] font-medium text-slate-200 whitespace-nowrap truncate">
          {label}
        </span>
        {onToggleZoom && (
          <button
            type="button"
            onClick={onToggleZoom}
            aria-label="Toggle wide camera zoom"
            title="Switch between 0.5x Wide and 1x Standard"
            className="px-1.5 py-0.5 rounded bg-black/60 border border-white/20 text-[10px] font-mono font-medium text-blue-200 hover:text-white transition-colors whitespace-nowrap"
          >
            {zoomMode}
          </button>
        )}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 px-2 py-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
        {onFlip ? (
          <button
            type="button"
            onClick={onFlip}
            aria-label="Switch front and back camera"
            title="Switch Front / Back Camera"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-200 hover:text-white transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Flip</span>
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={onStop}
          className="text-[11px] font-medium text-rose-300 hover:text-rose-200 transition-colors whitespace-nowrap"
        >
          Stop
        </button>
      </div>
    </div>
  );
}
