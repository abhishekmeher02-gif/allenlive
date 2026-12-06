import { useEffect, useState } from "react";
import { AllenExpression, AllenGesture } from "../types/allen";

interface AllenAvatarProps {
  expression: AllenExpression;
  gesture: AllenGesture;
  speechLevel: number;
  isSpeaking: boolean;
  cameraOn: boolean;
  screenOn: boolean;
}

export function AllenAvatar({
  expression,
  gesture,
  speechLevel,
  isSpeaking,
  cameraOn,
  screenOn,
}: AllenAvatarProps) {
  const [isBlinking, setIsBlinking] = useState(false);
  const [gazeOffset, setGazeOffset] = useState({ x: 0, y: 0 });
  const [laughBounce, setLaughBounce] = useState(0);

  // Organic blinking timer
  useEffect(() => {
    let timeoutId: number;
    const scheduleBlink = () => {
      const delay = 2400 + Math.random() * 2600;
      timeoutId = window.setTimeout(() => {
        setIsBlinking(true);
        window.setTimeout(() => {
          setIsBlinking(false);
          scheduleBlink();
        }, 145);
      }, delay);
    };
    scheduleBlink();
    return () => window.clearTimeout(timeoutId);
  }, []);

  // Organic eye gaze & glance shifts
  useEffect(() => {
    if (expression === "thinking") {
      setGazeOffset({ x: 3.2, y: -2.4 });
      return;
    }
    if (screenOn && isSpeaking) {
      setGazeOffset({ x: -1.6, y: 1.2 });
      return;
    }

    const interval = window.setInterval(() => {
      const rand = Math.random();
      if (rand < 0.55) {
        setGazeOffset({ x: 0, y: 0 });
      } else {
        setGazeOffset({
          x: (Math.random() - 0.5) * 3.2,
          y: (Math.random() - 0.5) * 2.0,
        });
      }
    }, 2600);
    return () => window.clearInterval(interval);
  }, [expression, screenOn, isSpeaking]);

  // Subtle laugh shoulder/head bounce
  useEffect(() => {
    if (expression !== "laughing") {
      setLaughBounce(0);
      return;
    }
    let frame = 0;
    const id = window.setInterval(() => {
      frame += 1;
      setLaughBounce(frame % 2 === 0 ? -3 : 2);
    }, 150);
    return () => window.clearInterval(id);
  }, [expression]);

  const effectiveOpen = isSpeaking ? Math.min(1, Math.max(0.08, speechLevel * 1.15)) : 0;
  const jawDrop = effectiveOpen * 9.5 + (expression === "surprised" ? 6 : 0) + (expression === "laughing" ? 5 : 0);

  // Head tilt & transform per expression
  const getHeadTransform = () => {
    switch (expression) {
      case "teasing":
        return `translateY(${laughBounce}px) rotate(-4deg)`;
      case "thinking":
        return "translateY(-2px) rotate(4.5deg)";
      case "angry":
        return "translateY(2px) rotate(-1.5deg) scale(1.02)";
      case "annoyed":
        return "translateY(1px) rotate(2.5deg)";
      case "surprised":
        return "translateY(-5px) scale(1.03)";
      case "laughing":
        return `translateY(${laughBounce - 2}px) rotate(-2deg)`;
      case "empathetic":
        return "translateY(2px) rotate(3deg)";
      case "happy":
        return "translateY(-2px) rotate(-1deg)";
      default:
        return cameraOn ? "translateY(-1px) rotate(0deg)" : "translateY(0px) rotate(0deg)";
    }
  };

  // Eyebrow offsets
  const getBrowPaths = () => {
    switch (expression) {
      case "angry":
        return {
          left: "M 164 176 Q 178 182 192 187",
          right: "M 248 176 Q 234 182 220 187",
        };
      case "annoyed":
        return {
          left: "M 164 178 Q 178 177 192 181",
          right: "M 248 174 Q 234 180 220 182",
        };
      case "surprised":
        return {
          left: "M 162 167 Q 178 156 193 167",
          right: "M 249 167 Q 234 156 219 167",
        };
      case "teasing":
        return {
          left: "M 163 177 Q 178 174 192 178",
          right: "M 249 168 Q 234 160 219 172",
        };
      case "thinking":
        return {
          left: "M 163 178 Q 178 176 192 179",
          right: "M 249 170 Q 234 162 219 172",
        };
      case "empathetic":
        return {
          left: "M 163 180 Q 178 171 192 174",
          right: "M 249 180 Q 234 171 220 174",
        };
      case "laughing":
      case "happy":
        return {
          left: "M 163 173 Q 178 164 192 172",
          right: "M 249 173 Q 234 164 220 172",
        };
      default:
        return {
          left: "M 164 176 Q 178 170 192 176",
          right: "M 248 176 Q 234 170 220 176",
        };
    }
  };

  const brows = getBrowPaths();

  // Eye vertical scale for blinking or laughing squint
  const eyeScaleY = isBlinking
    ? 0.08
    : expression === "laughing"
      ? 0.35
      : expression === "annoyed"
        ? 0.68
        : expression === "angry"
          ? 0.78
          : expression === "surprised"
            ? 1.15
            : 1;

  // Mouth curve + opening
  const renderMouth = () => {
    const centerY = 250;
    const openH = Math.min(20, jawDrop * 1.45);

    if (!isSpeaking && openH < 1.5) {
      switch (expression) {
        case "happy":
          return (
            <path
              d="M 186 248 Q 206 261 226 248"
              fill="none"
              stroke="#4a2521"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          );
        case "laughing":
          return (
            <g>
              <path
                d="M 183 245 Q 206 270 229 245 Z"
                fill="#591c1c"
                stroke="#3f1717"
                strokeWidth="2"
              />
              <path d="M 188 247 Q 206 251 224 247 L 222 253 Q 206 256 190 253 Z" fill="#f8fafc" />
            </g>
          );
        case "teasing":
          return (
            <path
              d="M 188 251 Q 207 254 227 244"
              fill="none"
              stroke="#4a2521"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          );
        case "angry":
          return (
            <path
              d="M 189 255 Q 206 245 223 255"
              fill="none"
              stroke="#4a2521"
              strokeWidth="3.3"
              strokeLinecap="round"
            />
          );
        case "annoyed":
          return (
            <path
              d="M 190 252 Q 206 249 222 253"
              fill="none"
              stroke="#4a2521"
              strokeWidth="3"
              strokeLinecap="round"
            />
          );
        case "surprised":
          return (
            <ellipse
              cx="206"
              cy="253"
              rx="8.5"
              ry="11"
              fill="#591c1c"
              stroke="#4a2521"
              strokeWidth="2.2"
            />
          );
        case "thinking":
          return (
            <path
              d="M 192 251 Q 205 250 218 248"
              fill="none"
              stroke="#4a2521"
              strokeWidth="2.9"
              strokeLinecap="round"
            />
          );
        case "empathetic":
          return (
            <path
              d="M 190 250 Q 206 254 222 250"
              fill="none"
              stroke="#4a2521"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          );
        default:
          return (
            <path
              d="M 189 250 Q 206 253.5 223 250"
              fill="none"
              stroke="#5c2f2a"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          );
      }
    }

    // Active audio-driven lip-sync mouth shape
    const smileLift =
      expression === "happy" || expression === "laughing" ? -3 : expression === "angry" ? 3 : 0;
    const width = 18 + effectiveOpen * 5;
    const topY = centerY - 2 + smileLift * 0.4;
    const bottomY = centerY + 4 + openH;

    return (
      <g>
        <path
          d={`M ${206 - width} ${topY} Q 206 ${topY - 2} ${206 + width} ${topY} Q 206 ${bottomY + 4} ${206 - width} ${topY} Z`}
          fill="#4f1b1b"
          stroke="#3b1414"
          strokeWidth="1.8"
        />
        {openH > 4 && (
          <path
            d={`M ${206 - width + 4} ${topY + 1.5} Q 206 ${topY + 3.5} ${206 + width - 4} ${topY + 1.5} L ${206 + width - 6} ${topY + 5} Q 206 ${topY + 6.5} ${206 - width + 6} ${topY + 5} Z`}
            fill="#f1f5f9"
            opacity="0.92"
          />
        )}
        {openH > 7 && (
          <ellipse
            cx="206"
            cy={bottomY - 2}
            rx={width * 0.55}
            ry={Math.min(5, openH * 0.35)}
            fill="#b94a54"
          />
        )}
      </g>
    );
  };

  return (
    <div className="relative flex items-center justify-center w-full h-full select-none pointer-events-none">
      {/* Subtle reactive aura behind Allen when speaking */}
      <div
        className="absolute rounded-full transition-transform duration-150"
        style={{
          width: "340px",
          height: "340px",
          background:
            expression === "angry"
              ? "radial-gradient(circle, rgba(239,68,68,0.16) 0%, rgba(15,23,42,0) 70%)"
              : expression === "laughing" || expression === "happy"
                ? "radial-gradient(circle, rgba(56,189,248,0.18) 0%, rgba(15,23,42,0) 70%)"
                : "radial-gradient(circle, rgba(59,130,246,0.16) 0%, rgba(15,23,42,0) 70%)",
          transform: `scale(${1 + speechLevel * 0.14})`,
          opacity: isSpeaking ? 0.95 : 0.45,
        }}
      />

      <svg
        viewBox="0 0 412 430"
        className="w-full max-w-[260px] sm:max-w-[380px] lg:max-w-[420px] h-auto max-h-[34dvh] sm:max-h-[58dvh] drop-shadow-[0_24px_45px_rgba(2,6,23,0.65)]"
        aria-label="Allen AI character"
      >
        <defs>
          <linearGradient id="skinTone" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#e6bca3" />
            <stop offset="100%" stopColor="#d49e80" />
          </linearGradient>
          <linearGradient id="neckShadow" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ba8266" />
            <stop offset="100%" stopColor="#d7a386" />
          </linearGradient>
          <linearGradient id="hairGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#262933" />
            <stop offset="55%" stopColor="#14171f" />
            <stop offset="100%" stopColor="#0b0d12" />
          </linearGradient>
          <linearGradient id="shirtGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#2d3444" />
            <stop offset="100%" stopColor="#171b24" />
          </linearGradient>
          <linearGradient id="beardGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#2c2422" stopOpacity="0.68" />
            <stop offset="100%" stopColor="#1c1716" stopOpacity="0.88" />
          </linearGradient>
        </defs>

        {/* Torso & Shoulders (subtle breathing + shrug lift) */}
        <g
          className="animate-breathe origin-[206px_380px]"
          style={{
            transform:
              gesture === "shrug"
                ? "translateY(-10px)"
                : `translateY(${laughBounce * 0.6}px)`,
            transition: "transform 260ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          {/* Left resting arm (relaxed by default unless shrug) */}
          <g
            style={{
              transform:
                gesture === "shrug"
                  ? "translate(-6px, -24px) rotate(-18deg)"
                  : "translate(0px, 0px) rotate(0deg)",
              transformOrigin: "120px 330px",
              transition: "transform 320ms cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          >
            <path
              d="M 120 330 Q 86 358 84 426 L 122 426 Q 124 378 138 345 Z"
              fill="url(#shirtGrad)"
            />
            {gesture === "shrug" && (
              <g transform="translate(68, 308)">
                <ellipse cx="14" cy="14" rx="13" ry="11" fill="#dba688" />
                <path d="M 4 10 Q 14 -2 24 10" stroke="#c08769" strokeWidth="2" fill="none" />
              </g>
            )}
          </g>

          {/* Right resting arm */}
          <g
            style={{
              transform:
                gesture === "shrug"
                  ? "translate(6px, -24px) rotate(18deg)"
                  : "translate(0px, 0px) rotate(0deg)",
              transformOrigin: "292px 330px",
              transition: "transform 320ms cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          >
            <path
              d="M 292 330 Q 326 358 328 426 L 290 426 Q 288 378 274 345 Z"
              fill="url(#shirtGrad)"
            />
            {gesture === "shrug" && (
              <g transform="translate(316, 308)">
                <ellipse cx="14" cy="14" rx="13" ry="11" fill="#dba688" />
                <path d="M 4 10 Q 14 -2 24 10" stroke="#c08769" strokeWidth="2" fill="none" />
              </g>
            )}
          </g>

          {/* Crew-neck T-shirt torso */}
          <path
            d="M 102 428 Q 108 338 148 318 L 176 308 L 236 308 L 264 318 Q 304 338 310 428 Z"
            fill="url(#shirtGrad)"
          />
          <path
            d="M 173 310 Q 206 340 239 310"
            fill="none"
            stroke="#3a4357"
            strokeWidth="5"
            strokeLinecap="round"
          />

          {/* Neck */}
          <path
            d="M 183 266 L 183 314 Q 206 330 229 314 L 229 266 Z"
            fill="url(#neckShadow)"
          />
        </g>

        {/* Head Group with Autonomous Expression Tilt */}
        <g
          className="animate-head-idle"
          style={{
            transform: getHeadTransform(),
            transformOrigin: "206px 245px",
            transition: "transform 280ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          {/* Back hair silhouette */}
          <path
            d="M 132 184 Q 124 126 154 94 Q 206 62 258 94 Q 288 126 280 184 Z"
            fill="url(#hairGrad)"
          />

          {/* Ears */}
          <g>
            <ellipse cx="137" cy="204" rx="11" ry="18" fill="#d9a487" />
            <path d="M 134 196 Q 139 204 135 213" stroke="#b98265" strokeWidth="2" fill="none" />
            <ellipse cx="275" cy="204" rx="11" ry="18" fill="#d9a487" />
            <path d="M 278 196 Q 273 204 277 213" stroke="#b98265" strokeWidth="2" fill="none" />
          </g>

          {/* Head / Jawline (shifts slightly downward with jawDrop) */}
          <path
            d={`M 142 162 Q 142 106 206 106 Q 270 106 270 162 L 267 220 Q 264 268 206 ${280 + jawDrop * 0.38} Q 148 268 145 220 Z`}
            fill="url(#skinTone)"
          />

          {/* Subtle cheek blush when laughing or happy */}
          {(expression === "laughing" || expression === "happy") && (
            <g opacity="0.22">
              <ellipse cx="168" cy="218" rx="13" ry="7" fill="#ef4444" />
              <ellipse cx="244" cy="218" rx="13" ry="7" fill="#ef4444" />
            </g>
          )}

          {/* Angry forehead tension */}
          {expression === "angry" && (
            <g stroke="#9a5c44" strokeWidth="1.8" opacity="0.65" fill="none">
              <path d="M 199 170 L 201 180" />
              <path d="M 213 170 L 211 180" />
            </g>
          )}

          {/* Neatly trimmed beard */}
          <path
            d={`M 145 204 Q 147 265 206 ${281 + jawDrop * 0.42} Q 265 265 267 204 L 260 208 Q 254 242 228 242 L 222 238 Q 206 235 190 238 L 184 242 Q 158 242 152 208 Z`}
            fill="url(#beardGrad)"
          />
          {/* Mustache & chin soul patch */}
          <path
            d="M 184 241 Q 206 234 228 241 Q 222 246 206 243 Q 190 246 184 241 Z"
            fill="#241c1a"
            opacity="0.82"
          />
          <ellipse cx="206" cy={264 + jawDrop * 0.3} rx="6" ry="4.5" fill="#241c1a" opacity="0.72" />

          {/* Eyes */}
          <g>
            {/* Left Eye */}
            <g
              transform={`translate(178, 194) scale(1, ${eyeScaleY})`}
              style={{ transition: "transform 95ms ease-out" }}
            >
              <ellipse cx="0" cy="0" rx="14" ry="9.5" fill="#ffffff" />
              <circle
                cx={gazeOffset.x}
                cy={gazeOffset.y}
                r="6.2"
                fill="#332622"
                style={{ transition: "cx 220ms ease-out, cy 220ms ease-out" }}
              />
              <circle
                cx={gazeOffset.x}
                cy={gazeOffset.y}
                r="3.1"
                fill="#0b0d12"
                style={{ transition: "cx 220ms ease-out, cy 220ms ease-out" }}
              />
              <circle cx={gazeOffset.x - 2} cy={gazeOffset.y - 2} r="1.5" fill="#ffffff" />
              <path
                d="M -14.5 -1 Q 0 -11 14.5 -1"
                fill="none"
                stroke="#291d19"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </g>

            {/* Right Eye */}
            <g
              transform={`translate(234, 194) scale(1, ${eyeScaleY})`}
              style={{ transition: "transform 95ms ease-out" }}
            >
              <ellipse cx="0" cy="0" rx="14" ry="9.5" fill="#ffffff" />
              <circle
                cx={gazeOffset.x}
                cy={gazeOffset.y}
                r="6.2"
                fill="#332622"
                style={{ transition: "cx 220ms ease-out, cy 220ms ease-out" }}
              />
              <circle
                cx={gazeOffset.x}
                cy={gazeOffset.y}
                r="3.1"
                fill="#0b0d12"
                style={{ transition: "cx 220ms ease-out, cy 220ms ease-out" }}
              />
              <circle cx={gazeOffset.x - 2} cy={gazeOffset.y - 2} r="1.5" fill="#ffffff" />
              <path
                d="M -14.5 -1 Q 0 -11 14.5 -1"
                fill="none"
                stroke="#291d19"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </g>
          </g>

          {/* Expressive Eyebrows */}
          <path
            d={brows.left}
            fill="none"
            stroke="#1b1817"
            strokeWidth="4.4"
            strokeLinecap="round"
            style={{ transition: "d 180ms ease-out" }}
          />
          <path
            d={brows.right}
            fill="none"
            stroke="#1b1817"
            strokeWidth="4.4"
            strokeLinecap="round"
            style={{ transition: "d 180ms ease-out" }}
          />

          {/* Nose */}
          <path
            d="M 206 195 L 203 222 Q 206 227 212 223"
            fill="none"
            stroke="#b57d62"
            strokeWidth="2.3"
            strokeLinecap="round"
          />

          {/* Lip-Synced Mouth */}
          {renderMouth()}

          {/* Front Hair & Side Sweeps */}
          <path
            d="M 136 175 Q 134 114 174 88 Q 208 72 246 92 Q 278 112 276 175 Q 269 144 252 135 Q 226 126 196 138 Q 162 132 146 154 Z"
            fill="url(#hairGrad)"
          />
          <path
            d="M 164 118 Q 200 100 240 120"
            fill="none"
            stroke="#363c4a"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.45"
          />
        </g>

        {/* On-Demand Hand Gestures (ONLY visible/raised when Allen triggers a gesture!) */}
        {gesture === "wave" && (
          <g
            transform="translate(292, 224)"
            style={{
              transformOrigin: "20px 100px",
              animation: "gesture-wave 1.1s ease-in-out infinite",
            }}
          >
            <path d="M 0 118 Q 16 74 26 40" stroke="#1e2430" strokeWidth="26" strokeLinecap="round" fill="none" />
            <path d="M 26 40 L 30 22" stroke="#dba688" strokeWidth="19" strokeLinecap="round" />
            <g transform="translate(12, -8)">
              <rect x="4" y="8" width="28" height="28" rx="12" fill="#e1ae91" />
              <rect x="4" y="-8" width="5.5" height="20" rx="2.7" fill="#e1ae91" />
              <rect x="11" y="-12" width="5.5" height="24" rx="2.7" fill="#e1ae91" />
              <rect x="18" y="-10" width="5.5" height="22" rx="2.7" fill="#e1ae91" />
              <rect x="25" y="-5" width="5.5" height="17" rx="2.7" fill="#e1ae91" />
              <rect x="-3" y="14" width="12" height="6" rx="3" fill="#dba688" transform="rotate(-25)" />
            </g>
          </g>
        )}

        {gesture === "thumbs_up" && (
          <g transform="translate(288, 250)">
            <path d="M 0 100 Q 16 70 24 38" stroke="#1e2430" strokeWidth="24" strokeLinecap="round" fill="none" />
            <g transform="translate(10, 4)">
              <rect x="2" y="12" width="28" height="24" rx="8" fill="#e1ae91" />
              <rect x="10" y="-10" width="8" height="24" rx="4" fill="#e1ae91" />
              <line x1="6" y1="18" x2="26" y2="18" stroke="#c38b6e" strokeWidth="1.6" />
              <line x1="6" y1="24" x2="26" y2="24" stroke="#c38b6e" strokeWidth="1.6" />
              <line x1="6" y1="30" x2="26" y2="30" stroke="#c38b6e" strokeWidth="1.6" />
            </g>
          </g>
        )}

        {gesture === "point" && (
          <g transform="translate(284, 260)">
            <path d="M 0 92 Q 16 62 24 32" stroke="#1e2430" strokeWidth="24" strokeLinecap="round" fill="none" />
            <g transform="translate(8, 2)">
              <rect x="4" y="12" width="26" height="22" rx="9" fill="#e1ae91" />
              <rect x="12" y="-14" width="7" height="28" rx="3.5" fill="#e1ae91" />
            </g>
          </g>
        )}

        {gesture === "thinking_chin" && (
          <g transform="translate(174, 268)">
            <path d="M -32 135 Q -12 85 18 32" stroke="#1e2430" strokeWidth="24" strokeLinecap="round" fill="none" />
            <ellipse cx="26" cy="20" rx="13" ry="11" fill="#e1ae91" />
            <rect x="22" y="-2" width="6.5" height="22" rx="3.2" fill="#e1ae91" transform="rotate(-10)" />
            <rect x="12" y="10" width="14" height="6" rx="3" fill="#dba688" />
          </g>
        )}

        {gesture === "facepalm" && (
          <g transform="translate(176, 148)">
            <path d="M -38 220 Q -18 140 16 42" stroke="#1e2430" strokeWidth="24" strokeLinecap="round" fill="none" />
            <rect x="6" y="4" width="32" height="38" rx="12" fill="#e1ae91" transform="rotate(-8)" />
            <line x1="14" y1="8" x2="13" y2="26" stroke="#c38b6e" strokeWidth="1.5" />
            <line x1="22" y1="6" x2="21" y2="26" stroke="#c38b6e" strokeWidth="1.5" />
            <line x1="30" y1="8" x2="29" y2="26" stroke="#c38b6e" strokeWidth="1.5" />
          </g>
        )}

        {gesture === "fist_bump" && (
          <g transform="translate(184, 276)">
            <ellipse cx="24" cy="22" rx="22" ry="18" fill="#e1ae91" stroke="#b98265" strokeWidth="2" />
            <path d="M 10 20 Q 16 14 22 20 Q 28 14 34 20 Q 38 14 42 20" stroke="#b98265" strokeWidth="2" fill="none" />
          </g>
        )}
      </svg>
    </div>
  );
}
