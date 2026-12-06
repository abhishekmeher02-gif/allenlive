export type AllenExpression =
  | "neutral"
  | "happy"
  | "laughing"
  | "teasing"
  | "angry"
  | "annoyed"
  | "surprised"
  | "thinking"
  | "empathetic";

export type AllenGesture =
  | "none"
  | "wave"
  | "thumbs_up"
  | "point"
  | "shrug"
  | "facepalm"
  | "thinking_chin"
  | "fist_bump";

export type VoiceName = "Puck" | "Fenrir" | "Charon" | "Zephyr" | "Kore";

export type SessionStatus = "disconnected" | "connecting" | "ready" | "error";

export type InputMode = "voice" | "silent_type";

export type AttachmentKind = "image" | "pdf" | "video";

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: AttachmentKind;
  sizeBytes: number;
  base64Data: string;
  previewUrl?: string;
}

export interface TranscriptEntry {
  id: string;
  speaker: "you" | "allen";
  text: string;
  timestamp: number;
  via?: "voice" | "text" | "chat";
  attachment?: {
    name: string;
    kind: AttachmentKind;
    mimeType: string;
  };
}
