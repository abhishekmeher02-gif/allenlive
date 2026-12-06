import { TranscriptEntry } from "../types/allen";

const STORAGE_KEY = "allen_live_transcripts_v1";
const MAX_SAVED_ENTRIES = 200;

export function loadSavedTranscripts(): TranscriptEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TranscriptEntry =>
        typeof item === "object" &&
        item !== null &&
        typeof item.id === "string" &&
        (item.speaker === "you" || item.speaker === "allen") &&
        typeof item.text === "string" &&
        typeof item.timestamp === "number"
    );
  } catch {
    return [];
  }
}

export function saveTranscripts(entries: TranscriptEntry[]): void {
  try {
    const trimmed = entries.slice(-MAX_SAVED_ENTRIES);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function isMeaningfulTranscript(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  // Drop pure punctuation / ellipsis like "..." or "।"
  if (/^[.\s,!?…।-]+$/.test(trimmed)) return false;
  // Drop accidental single CJK/non-Hindi/non-Latin noise bursts from ASR
  const hasLatinOrDevanagari = /[a-zA-Z0-9\u0900-\u097F]/.test(trimmed);
  return hasLatinOrDevanagari;
}
