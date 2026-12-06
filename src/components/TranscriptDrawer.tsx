import {
  FileText,
  Film,
  Image as ImageIcon,
  Paperclip,
  SendHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { fileToChatAttachment, formatBytes } from "../lib/fileUtils";
import { ChatAttachment, TranscriptEntry } from "../types/allen";

interface TranscriptDrawerProps {
  open: boolean;
  onClose: () => void;
  entries: TranscriptEntry[];
  isSending: boolean;
  onSendChat: (text: string, attachment?: ChatAttachment | null) => Promise<void>;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
}

export function TranscriptDrawer({
  open,
  onClose,
  entries,
  isSending,
  onSendChat,
  onDeleteEntry,
  onClearAll,
}: TranscriptDrawerProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [chatText, setChatText] = useState("");
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [entries, open, isSending]);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
    }
  }, [open]);

  if (!open) return null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setFileError(null);
    try {
      const encoded = await fileToChatAttachment(file);
      if (attachment?.previewUrl) {
        URL.revokeObjectURL(attachment.previewUrl);
      }
      setAttachment(encoded);
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : "Could not attach file."
      );
    }
  };

  const clearAttachment = () => {
    if (attachment?.previewUrl) {
      URL.revokeObjectURL(attachment.previewUrl);
    }
    setAttachment(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if ((!trimmed && !attachment) || isSending) return;

    const chosenAttachment = attachment;
    setChatText("");
    setAttachment(null);
    setFileError(null);
    await onSendChat(trimmed, chosenAttachment);
  };

  return (
    <aside
      aria-label="Transcript and text chat"
      className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-[#0c1220] border-l border-slate-800 flex flex-col shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Transcript & Text Chat
          </h2>
          <p className="text-xs text-slate-400">
            Saved history · Chat without voice · Photo, PDF & Video
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {entries.length > 0 &&
            (confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-[11px] font-semibold text-white transition-colors whitespace-nowrap"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2 py-1.5 rounded-lg border border-slate-700 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-rose-300 hover:border-rose-500/40 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            ))}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close transcript"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Saved Messages List */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
        {entries.length === 0 ? (
          <div className="py-12 text-center space-y-1.5">
            <p className="text-sm text-slate-300">No saved messages yet.</p>
            <p className="text-xs text-slate-400">
              Start a live voice call or type silently below (supports Photo,
              PDF & Video).
            </p>
          </div>
        ) : (
          entries.map((entry) => (
            <div
              key={entry.id}
              className={`group flex flex-col gap-1 ${
                entry.speaker === "you" ? "items-end" : "items-start"
              }`}
            >
              <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
                <span>
                  {entry.speaker === "you"
                    ? entry.via === "chat"
                      ? "You (Chat)"
                      : entry.via === "text"
                        ? "You (Typed)"
                        : "You"
                    : "Allen"}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {new Date(entry.timestamp).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteEntry(entry.id)}
                  aria-label="Delete message"
                  title="Delete this message"
                  className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>

              <div
                className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                  entry.speaker === "you"
                    ? "bg-blue-600/20 border border-blue-500/30 text-slate-100"
                    : "bg-slate-800/80 border border-slate-700/70 text-slate-100"
                }`}
              >
                {entry.attachment && (
                  <div className="flex items-center gap-1.5 text-xs text-blue-200/90 mb-1.5 pb-1.5 border-b border-white/10">
                    {entry.attachment.kind === "pdf" ? (
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                    ) : entry.attachment.kind === "video" ? (
                      <Film className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">{entry.attachment.name}</span>
                  </div>
                )}
                {entry.text}
              </div>
            </div>
          ))
        )}

        {isSending && (
          <div className="flex flex-col items-start gap-1">
            <span className="text-[11px] text-slate-400 font-mono">Allen</span>
            <div className="rounded-xl px-3.5 py-2.5 text-xs text-slate-300 bg-slate-800/70 border border-slate-700/70">
              Thinking...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Silent Normal Text Chat Composer (No Voice) */}
      <div className="border-t border-slate-800 bg-[#0a0f1c] p-3 space-y-2">
        {fileError && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-rose-950/50 border border-rose-500/30 text-xs text-rose-200">
            <span>{fileError}</span>
            <button
              type="button"
              onClick={() => setFileError(null)}
              className="text-rose-300 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {attachment && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {attachment.kind === "pdf" ? (
                <FileText className="w-4 h-4 text-blue-300 shrink-0" />
              ) : attachment.kind === "video" ? (
                <Film className="w-4 h-4 text-blue-300 shrink-0" />
              ) : (
                <ImageIcon className="w-4 h-4 text-blue-300 shrink-0" />
              )}
              <span className="truncate text-slate-200">{attachment.name}</span>
              <span className="text-slate-400 font-mono shrink-0">
                {formatBytes(attachment.sizeBytes)}
              </span>
            </div>
            <button
              type="button"
              onClick={clearAttachment}
              aria-label="Remove attachment"
              className="p-1 text-slate-400 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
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
            aria-label="Attach photo, PDF, or video"
            title="Upload Photo, PDF, or Video"
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-700/80 bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            placeholder="Normal chat (no voice)... Photo / PDF / Video"
            className="flex-1 min-w-0 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/60"
          />

          <button
            type="submit"
            disabled={(!chatText.trim() && !attachment) || isSending}
            aria-label="Send message"
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white transition-colors shrink-0"
          >
            <SendHorizontal className="w-4 h-4" />
          </button>
        </form>
      </div>
    </aside>
  );
}
