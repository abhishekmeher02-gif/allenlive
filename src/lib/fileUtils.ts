import { AttachmentKind, ChatAttachment } from "../types/allen";

const MAX_FILE_BYTES = 18 * 1024 * 1024; // 18 MB raw -> ~24 MB base64

export function detectAttachmentKind(file: File): AttachmentKind | null {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();

  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (mime.startsWith("video/") || /\.(mp4|mov|webm|m4v|avi)$/i.test(name)) {
    return "video";
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function fileToChatAttachment(
  file: File
): Promise<ChatAttachment> {
  const kind = detectAttachmentKind(file);
  if (!kind) {
    throw new Error(
      "Unsupported file type. Please choose a Photo, PDF, or Video file."
    );
  }

  if (file.size > MAX_FILE_BYTES) {
    throw new Error(
      `File is too large (${formatBytes(file.size)}). Please upload a file under 18 MB.`
    );
  }

  const mimeType =
    file.type ||
    (kind === "pdf"
      ? "application/pdf"
      : kind === "video"
        ? "video/mp4"
        : "image/jpeg");

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });

  const base64Data = dataUrl.split(",")[1] ?? "";
  if (!base64Data) {
    throw new Error("Could not encode file contents.");
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    mimeType,
    kind,
    sizeBytes: file.size,
    base64Data,
    previewUrl: kind === "image" ? URL.createObjectURL(file) : undefined,
  };
}
