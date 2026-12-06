import { Check, X } from "lucide-react";
import { VoiceName } from "../types/allen";

interface VoicePopoverProps {
  open: boolean;
  onClose: () => void;
  selectedVoice: VoiceName;
  onSelectVoice: (voice: VoiceName) => void;
}

const VOICES: { name: VoiceName; note: string }[] = [
  { name: "Puck", note: "Energetic, witty friend vibe" },
  { name: "Fenrir", note: "Deep, grounded casual tone" },
  { name: "Charon", note: "Calm, dry-humor delivery" },
  { name: "Zephyr", note: "Warm, upbeat conversational" },
  { name: "Kore", note: "Bright, expressive tone" },
];

export function VoicePopover({
  open,
  onClose,
  selectedVoice,
  onSelectVoice,
}: VoicePopoverProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#0d1424] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Allen Voice
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Pick how Allen sounds during live calls
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice settings"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          {VOICES.map((voice) => {
            const active = selectedVoice === voice.name;
            return (
              <button
                key={voice.name}
                type="button"
                onClick={() => {
                  onSelectVoice(voice.name);
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition-colors ${
                  active
                    ? "bg-blue-600/15 border-blue-500/50 text-slate-100"
                    : "bg-slate-900/60 border-slate-800 text-slate-300 hover:bg-slate-800/70"
                }`}
              >
                <div>
                  <div className="text-sm font-medium">{voice.name}</div>
                  <div className="text-xs text-slate-400">{voice.note}</div>
                </div>
                {active && <Check className="w-4 h-4 text-blue-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
