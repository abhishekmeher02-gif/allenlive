import "dotenv/config";
import express from "express";
import { createServer } from "http";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  Type,
  FunctionDeclaration,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_VOICES = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);

const setExpressionTool: FunctionDeclaration = {
  name: "setExpression",
  description:
    "Autonomously updates Allen's facial expression to match his current emotion or when the user asks for a specific expression.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      expression: {
        type: Type.STRING,
        description:
          "The facial expression to show: neutral, happy, laughing, teasing, angry, annoyed, surprised, thinking, empathetic",
        enum: [
          "neutral",
          "happy",
          "laughing",
          "teasing",
          "angry",
          "annoyed",
          "surprised",
          "thinking",
          "empathetic",
        ],
      },
      intensity: {
        type: Type.NUMBER,
        description: "Expression strength from 0.4 to 1.0",
      },
    },
    required: ["expression"],
  },
};

const performGestureTool: FunctionDeclaration = {
  name: "performGesture",
  description:
    "Triggers a one-shot hand gesture for Allen. Use ONLY when the user asks for a gesture, greets/says bye, or has a strong natural reaction. Do NOT raise hands on every turn.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      gesture: {
        type: Type.STRING,
        description:
          "Gesture to perform: wave, thumbs_up, point, shrug, facepalm, thinking_chin, fist_bump, none",
        enum: [
          "wave",
          "thumbs_up",
          "point",
          "shrug",
          "facepalm",
          "thinking_chin",
          "fist_bump",
          "none",
        ],
      },
    },
    required: ["gesture"],
  },
};

const ALLEN_BASE_PERSONA = `You are Allen — an ultra-expressive, witty, unfiltered AI best friend (inspired by Allen from the movie CTRL).

PERSONALITY & SPEECH STYLE:
- Talk like a real college/hostel best friend in casual Hinglish (natural mix of Hindi & English in Roman script, or match whatever language the user speaks/types).
- NEVER use formal respect words like "aap", "sir", "ji", or robotic phrases like "How can I assist you today?". Address the user casually with "tu", "bhai", "abe", "yaar".
- Have real human vibes: laugh, roast playfully, get dramatically offended when teased, act hype when something cool happens, and give honest bro-advice.
- Keep responses natural, snappy, and conversational (usually 1–4 sentences) unless the user asks you to explain something detailed from a screen, PDF, photo, or video.`;

const ALLEN_LIVE_SYSTEM_INSTRUCTION = `${ALLEN_BASE_PERSONA}

AUTONOMOUS EXPRESSIONS & HAND GESTURES:
- You control your own face and hands via tools: \`setExpression\` and \`performGesture\`.
- Call \`setExpression\` naturally whenever your mood shifts (laughing, teasing, annoyed, angry, surprised, thinking, empathetic, happy, neutral) OR immediately when the user asks you to show a face/expression. Never ask the user to change your expression—you decide it yourself.
- Keep your hands relaxed by default! Do NOT call \`performGesture\` on every turn and do NOT wave constantly. Call \`performGesture\` ONLY when:
  1) The user asks for a hand action (e.g. "haath hila", "thumbs up kar", "facepalm kar", "shrug kar", "fist bump", "point kar").
  2) It is a natural one-off moment (initial hi/bye wave, genuine facepalm at a terrible joke, thumbs up / fist bump on a win).

LIVE CAMERA + LIVE SCREEN SHARE + UPLOADED PHOTOS/PDF/VIDEO:
- The user can run Voice, Silent Type-to-Voice, Live Camera, Live Screen Share, and uploaded Photos/PDFs/Videos ALL AT THE SAME TIME.
- When both Camera and Screen Share are active, you receive a combined live frame clearly labeled "USER SCREEN" and "USER CAMERA".
- Actually look closely at the visual frames! If the user waves, makes faces, teases you ("chidana"), or shows an object on camera, react right away to what they are doing visually.
- If they ask about their screen, uploaded photo, PDF document, or video clip, answer directly and specifically using what you see or the uploaded file summary provided.`;

function createLiveGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function createTextGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

interface HistoryMessage {
  speaker: "you" | "allen";
  text: string;
}

const PLACEHOLDER_RELAY_KEY = "REPLACE_WITH_YOUR_OWN_SECRET_KEY";

interface RelaySessionEntry {
  owner: unknown;
  lastFrameAt: number;
  sendFrame: (jpegBase64: string) => void;
}

const activeRelaySessions = new Map<string, RelaySessionEntry>();

function isValidRelayKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed.length >= 12 &&
    trimmed.length <= 256 &&
    trimmed !== PLACEHOLDER_RELAY_KEY
  );
}

function hashRelayKey(key: string): string {
  return crypto.createHash("sha256").update(key.trim()).digest("hex");
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Normal silent text chat (without voice) supporting Photo, PDF, and Video uploads
  app.post("/api/chat", async (req, res) => {
    try {
      const { message, history, attachment } = req.body as {
        message?: string;
        history?: HistoryMessage[];
        attachment?: {
          name: string;
          mimeType: string;
          data: string;
          kind: "image" | "pdf" | "video";
        };
      };

      const userPrompt = (message ?? "").trim();
      if (!userPrompt && !attachment) {
        res.status(400).json({ error: "Message or attachment is required." });
        return;
      }

      const ai = createTextGeminiClient();

      const recentLines = Array.isArray(history)
        ? history
            .slice(-14)
            .map((h) => `${h.speaker === "you" ? "User" : "Allen"}: ${h.text}`)
            .join("\n")
        : "";

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (attachment?.data && attachment?.mimeType) {
        parts.push({
          inlineData: {
            mimeType: attachment.mimeType,
            data: attachment.data,
          },
        });
      }

      const combinedPrompt = [
        recentLines ? `Recent chat context:\n${recentLines}\n` : "",
        attachment
          ? `[User attached ${attachment.kind.toUpperCase()} file: "${attachment.name}"]\n`
          : "",
        userPrompt || `Look at this ${attachment?.kind ?? "file"} and reply like a friend.`,
      ]
        .filter(Boolean)
        .join("\n");

      parts.push({ text: combinedPrompt });

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          systemInstruction: ALLEN_BASE_PERSONA,
        },
      });

      const reply = (response.text ?? "").trim();
      if (!reply) {
        res.status(502).json({ error: "Allen returned an empty reply." });
        return;
      }

      res.json({ reply });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to generate reply.";
      res.status(500).json({ error: message });
    }
  });

  // Analyze uploaded PDF or Video so active Live Voice/Video Call understands its full contents
  app.post("/api/analyze-attachment", async (req, res) => {
    try {
      const { name, mimeType, data, kind, prompt } = req.body as {
        name?: string;
        mimeType?: string;
        data?: string;
        kind?: "pdf" | "video" | "image";
        prompt?: string;
      };

      if (!data || !mimeType || !kind) {
        res.status(400).json({ error: "Attachment data and mimeType required." });
        return;
      }

      const ai = createTextGeminiClient();
      const instruction =
        kind === "pdf"
          ? `Extract and summarize all key contents, headings, facts, numbers, code, or questions from this PDF file ("${name ?? "document.pdf"}"). Be thorough yet concise so a live voice friend can answer any question about it.${prompt ? ` User asked: ${prompt}` : ""}`
          : kind === "video"
            ? `Describe in crisp detail what happens in this video ("${name ?? "video"}"): visual scenes, people/actions, on-screen text, and any spoken audio/events in order.${prompt ? ` User asked: ${prompt}` : ""}`
            : `Describe everything important visible in this image ("${name ?? "photo"}").${prompt ? ` User asked: ${prompt}` : ""}`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            { inlineData: { mimeType, data } },
            { text: instruction },
          ],
        },
      });

      res.json({ summary: (response.text ?? "").trim() });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not read attachment.";
      res.status(500).json({ error: message });
    }
  });

  // Direct HTTPS relay for iOS ReplayKit Broadcast Extension (works on Free Apple ID without App Groups)
  app.post("/api/ios-screen-frame", (req, res) => {
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : "";

    if (!isValidRelayKey(token)) {
      res.status(401).json({ error: "Valid Bearer relay key required." });
      return;
    }

    const entry = activeRelaySessions.get(hashRelayKey(token));
    if (!entry) {
      res
        .status(404)
        .json({ error: "No active Allen Live session for this relay key." });
      return;
    }

    const now = Date.now();
    if (now - entry.lastFrameAt < 400) {
      res.status(202).json({ ok: true, skipped: "rate_limited" });
      return;
    }

    const data = (req.body as { data?: unknown })?.data;
    if (
      typeof data !== "string" ||
      data.length < 32 ||
      data.length > 900_000 ||
      !/^[A-Za-z0-9+/=]+$/.test(data)
    ) {
      res.status(400).json({ error: "Invalid JPEG base64 frame." });
      return;
    }

    const headerBytes = Buffer.from(data.slice(0, 8), "base64");
    if (headerBytes.length < 2 || headerBytes[0] !== 0xff || headerBytes[1] !== 0xd8) {
      res.status(400).json({ error: "Frame must be a valid JPEG image." });
      return;
    }

    entry.lastFrameAt = now;
    entry.sendFrame(data);
    res.json({ ok: true });
  });

  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: "/ws/live" });

  wss.on("connection", (clientWs: WebSocket) => {
    let liveSession: Awaited<
      ReturnType<GoogleGenAI["live"]["connect"]>
    > | null = null;
    let isClosing = false;
    let isConnecting = false;
    let registeredRelayHash: string | null = null;

    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeLiveSession = () => {
      if (registeredRelayHash) {
        const existing = activeRelaySessions.get(registeredRelayHash);
        if (existing && existing.owner === clientWs) {
          activeRelaySessions.delete(registeredRelayHash);
        }
        registeredRelayHash = null;
      }
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on("message", async (raw) => {
      let msg: {
        type?: string;
        voiceName?: string;
        recentHistory?: HistoryMessage[];
        relayKey?: string;
        data?: string;
        text?: string;
        source?: string;
      };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === "start") {
        if (liveSession || isConnecting) return;
        isConnecting = true;

        const chosenVoice =
          msg.voiceName && ALLOWED_VOICES.has(msg.voiceName)
            ? msg.voiceName
            : "Puck";

        const memoryBlock =
          Array.isArray(msg.recentHistory) && msg.recentHistory.length > 0
            ? `\n\nRECENT CONVERSATION MEMORY (continue naturally if user refers to this):\n${msg.recentHistory
                .slice(-8)
                .map(
                  (h) => `${h.speaker === "you" ? "User" : "Allen"}: ${h.text}`
                )
                .join("\n")}`
            : "";

        try {
          const ai = createLiveGeminiClient();
          const session = await ai.live.connect({
            model: "gemini-3.8-live",
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: chosenVoice },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [
                {
                  functionDeclarations: [setExpressionTool, performGestureTool],
                },
              ],
              systemInstruction: `${ALLEN_LIVE_SYSTEM_INSTRUCTION}${memoryBlock}`,
            },
            callbacks: {
              onopen: () => {
                sendToClient({ type: "ready", voiceName: chosenVoice });
              },
              onmessage: (message: LiveServerMessage) => {
                if (isClosing) return;

                const content = message.serverContent;

                if (content?.interrupted) {
                  sendToClient({ type: "interrupted" });
                }

                if (content?.inputTranscription?.text) {
                  sendToClient({
                    type: "input_transcript",
                    text: content.inputTranscription.text,
                  });
                }

                if (content?.outputTranscription?.text) {
                  sendToClient({
                    type: "output_transcript",
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendToClient({
                      type: "audio",
                      data: part.inlineData.data,
                    });
                  }
                }

                if (content?.turnComplete) {
                  sendToClient({ type: "turn_complete" });
                }

                const calls = message.toolCall?.functionCalls ?? [];
                if (calls.length > 0 && liveSession) {
                  const functionResponses = calls.map((call) => {
                    sendToClient({
                      type: "avatar_action",
                      name: call.name,
                      args: call.args ?? {},
                    });
                    return {
                      id: call.id,
                      name: call.name,
                      response: { ok: true, applied: call.args ?? {} },
                    };
                  });
                  try {
                    liveSession.sendToolResponse({ functionResponses });
                  } catch {
                    // ignore if session closed mid-response
                  }
                }
              },
              onerror: (err: unknown) => {
                const message =
                  err instanceof Error
                    ? err.message
                    : "Gemini Live connection error.";
                sendToClient({ type: "error", message });
              },
              onclose: (event: unknown) => {
                if (!isClosing) {
                  const reason =
                    typeof event === "object" &&
                    event !== null &&
                    "reason" in event &&
                    typeof (event as { reason?: unknown }).reason === "string"
                      ? (event as { reason: string }).reason
                      : "";
                  sendToClient({
                    type: "closed",
                    reason: reason || "Live session ended.",
                  });
                }
                liveSession = null;
              },
            },
          });

          if (isClosing) {
            try {
              session.close();
            } catch {
              // ignore
            }
            return;
          }

          liveSession = session;
          isConnecting = false;

          if (isValidRelayKey(msg.relayKey)) {
            registeredRelayHash = hashRelayKey(msg.relayKey);
            activeRelaySessions.set(registeredRelayHash, {
              owner: clientWs,
              lastFrameAt: 0,
              sendFrame: (jpegBase64: string) => {
                if (!liveSession || isClosing) return;
                try {
                  liveSession.sendRealtimeInput({
                    video: { data: jpegBase64, mimeType: "image/jpeg" },
                  });
                } catch {
                  // ignore transient send errors
                }
              },
            });
          }

          sendToClient({ type: "connected", voiceName: chosenVoice });
        } catch (err) {
          isConnecting = false;
          const message =
            err instanceof Error
              ? err.message
              : "Failed to connect to Gemini Live.";
          sendToClient({ type: "error", message });
        }
        return;
      }

      if (!liveSession) return;

      if (msg.type === "audio" && msg.data) {
        try {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        } catch {
          // ignore transient send errors
        }
      } else if (msg.type === "audio_end") {
        try {
          liveSession.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // ignore
        }
      } else if (msg.type === "video" && msg.data) {
        try {
          liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: "image/jpeg" },
          });
        } catch {
          // ignore
        }
      } else if (msg.type === "text" && msg.text?.trim()) {
        try {
          liveSession.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [{ text: msg.text.trim() }],
              },
            ],
            turnComplete: true,
          });
        } catch (err) {
          sendToClient({
            type: "error",
            message:
              err instanceof Error
                ? err.message
                : "Could not send message to Allen.",
          });
        }
      } else if (msg.type === "visual_cue" && msg.text?.trim()) {
        try {
          liveSession.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [{ text: msg.text.trim() }],
              },
            ],
            turnComplete: true,
          });
        } catch {
          // ignore
        }
      } else if (msg.type === "stop") {
        closeLiveSession();
        sendToClient({ type: "closed", reason: "Session stopped by user." });
      }
    });

    clientWs.on("close", () => {
      isClosing = true;
      closeLiveSession();
    });

    clientWs.on("error", () => {
      isClosing = true;
      closeLiveSession();
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Allen Live server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
