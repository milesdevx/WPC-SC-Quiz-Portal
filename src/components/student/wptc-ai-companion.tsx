"use client";

import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  expressionForMood,
  FALLBACK_COMPANION_NAME,
  formatCompanionText,
  WPTC_AI_MESSAGES,
  type WptcAiExpression,
  type WptcAiMood,
} from "@/lib/i18n/exam-messages";
import type { Locale } from "@/lib/i18n/messages";
import { cn } from "@/lib/utils";
import {
  chooseNextSafeArea,
  clampPoint,
  detectSafeAreas,
  findLeastOverlapPosition,
  type Point,
  type Rect,
  totalProtectedOverlap,
} from "@/lib/wptc-ai-layout";

const MAX_EYE_X = 3.4;
const MAX_EYE_Y = 2.2;
const MAX_HEAD_X = 2.0;
const MAX_HEAD_Y = 1.4;
const MAX_HEAD_ROT = 2.8;
const LERP = 0.14;

const EDGE_MARGIN = 14;
const HEADER_SAFE_TOP = 76;
const BOTTOM_SAFE = 18;
const WIDGET_WIDTH = 82;
const WIDGET_HEIGHT = 100;
const DEFAULT_SHIFT_INTERVAL_MS = 12_000;
const FIRST_SHIFT_MIN_MS = 5_500;
const FIRST_SHIFT_MAX_MS = 8_500;
const MANUAL_DRAG_RESUME_MS = 20_000;
const AUTONOMOUS_EYE_IDLE_MS = 2_500;

/** Duration (ms) for temporary notification speech bubbles. */
function bubbleDurationForMood(mood: WptcAiMood): number {
  switch (mood) {
    case "tab_switch":
    case "repeated_tab_switch":
    case "offline":
    case "submit_failed":
    case "low_time":
    case "finish_unanswered":
      return 7_500;
    case "reminder":
    case "greeting":
    case "welcome_back":
    case "finish_review":
    case "submitting_exam":
    case "submitted":
    case "auto_submitted":
      return 5_500;
    case "answer_saved":
    case "reconnected":
    case "saving":
    case "answering":
    case "finish_return":
      return 3_200;
    case "focused":
    case "sleeping":
      return 0;
  }
}

function readProtectedRects(): Rect[] {
  if (typeof document === "undefined") return [];
  const rects: Rect[] = [];
  const nodes = document.querySelectorAll<HTMLElement>("[data-wptc-protected]");
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      rects.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
  }
  const active = document.activeElement;
  if (active instanceof HTMLElement && !active.closest("[data-wptc-ai-widget]")) {
    const tag = active.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      const r = active.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        rects.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
    }
  }
  return rects;
}

function transitionDurationForExpression(expression: WptcAiExpression): string {
  switch (expression) {
    case "happy":
    case "very_happy":
      return "950ms cubic-bezier(0.22, 1, 0.36, 1)";
    case "thinking":
      return "1400ms cubic-bezier(0.25, 0.46, 0.45, 0.94)";
    case "sad":
      return "1800ms ease-in-out";
    case "sleeping":
      return "2200ms ease-in-out";
    case "surprised":
      return "700ms cubic-bezier(0.22, 1, 0.36, 1)";
    case "warning":
      return "0ms";
  }
}

export type CompanionVariant = "male" | "female" | "neutral";

/**
 * Derives visual character variant strictly from the server-resolved companion name
 * (which itself comes from the instructor's registered database gender).
 * Never exposes raw gender or infers from names/usernames.
 */
function resolveCompanionVariant(assistantName: string): CompanionVariant {
  const trimmed = assistantName.trim();
  if (trimmed === "ፈታኝ") return "male";
  if (trimmed === "ፈቷኛ") return "female";
  return "neutral";
}

function WptcAiAvatar({
  mood,
  expression,
  assistantName = FALLBACK_COMPANION_NAME,
  travelBias = null,
  isWaving = false,
}: {
  mood: WptcAiMood;
  expression: WptcAiExpression;
  assistantName?: string;
  travelBias?: Point | null;
  isWaving?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const variant = resolveCompanionVariant(assistantName);
  const isHabesha = variant === "male" || variant === "female";

  const svgRef = useRef<SVGSVGElement | null>(null);
  const headGroupRef = useRef<SVGGElement | null>(null);
  const eyesGroupRef = useRef<SVGGElement | null>(null);

  const targetRef = useRef({ x: 0, y: 0 });
  const currentRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  const lastPointerMoveAtRef = useRef<number>(0);

  const isSleeping = expression === "sleeping";
  const isTraveling = travelBias !== null;

  // Glance eyes toward travel direction while gliding between safe areas
  useEffect(() => {
    if (!travelBias || isSleeping) return;
    targetRef.current.x = Math.max(-1, Math.min(1, travelBias.x));
    targetRef.current.y = Math.max(-1, Math.min(1, travelBias.y));
    if (eyesGroupRef.current) {
      const ex = targetRef.current.x * MAX_EYE_X;
      const ey = targetRef.current.y * MAX_EYE_Y;
      eyesGroupRef.current.style.transform = `translate3d(${ex.toFixed(2)}px, ${ey.toFixed(2)}px, 0)`;
    }
    if (headGroupRef.current) {
      const hx = targetRef.current.x * MAX_HEAD_X;
      const hy = targetRef.current.y * MAX_HEAD_Y;
      const rot = targetRef.current.x * MAX_HEAD_ROT;
      headGroupRef.current.style.transform = `translate3d(${hx.toFixed(2)}px, ${hy.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
    }
  }, [travelBias, isSleeping]);

  // Smooth zero-rerender cursor-follow eye & autonomous idle eye-glancing animation
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion || isSleeping) {
      if (eyesGroupRef.current) eyesGroupRef.current.style.transform = "translate3d(0px, 0px, 0)";
      if (headGroupRef.current) {
        headGroupRef.current.style.transform = "translate3d(0px, 0px, 0) rotate(0deg)";
      }
      return;
    }

    const applyTransform = (nx: number, ny: number) => {
      if (eyesGroupRef.current) {
        const ex = nx * MAX_EYE_X;
        const ey = ny * MAX_EYE_Y;
        eyesGroupRef.current.style.transform = `translate3d(${ex.toFixed(2)}px, ${ey.toFixed(2)}px, 0)`;
      }
      if (headGroupRef.current) {
        const hx = nx * MAX_HEAD_X;
        const hy = ny * MAX_HEAD_Y;
        const rot = nx * MAX_HEAD_ROT;
        headGroupRef.current.style.transform = `translate3d(${hx.toFixed(2)}px, ${hy.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
      }
    };

    const tick = () => {
      const curr = currentRef.current;
      const target = targetRef.current;
      const dx = target.x - curr.x;
      const dy = target.y - curr.y;

      if (Math.abs(dx) < 0.005 && Math.abs(dy) < 0.005) {
        curr.x = target.x;
        curr.y = target.y;
        applyTransform(curr.x, curr.y);
        rafRef.current = null;
        return;
      }

      curr.x += dx * LERP;
      curr.y += dy * LERP;
      applyTransform(curr.x, curr.y);
      rafRef.current = window.requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      lastPointerMoveAtRef.current = Date.now();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const rawX = event.clientX - cx;
      const rawY = event.clientY - cy;

      const distance = Math.hypot(rawX, rawY);
      const scale = Math.min(1, distance / 220);
      targetRef.current.x = distance > 0 ? (rawX / distance) * scale : 0;
      targetRef.current.y = distance > 0 ? (rawY / distance) * scale : 0;
      ensureLoop();
    };

    const resetGaze = () => {
      targetRef.current.x = 0;
      targetRef.current.y = 0;
      ensureLoop();
    };

    // Independent eye movement when mouse is untouched or idle (no mouse required)
    const gazeAngles: Point[] = [
      { x: 0.65, y: -0.25 },
      { x: -0.65, y: -0.2 },
      { x: 0, y: 0 },
      { x: 0.5, y: 0.35 },
      { x: -0.5, y: 0.3 },
      { x: 0, y: -0.5 },
    ];
    let gazeTimerId: ReturnType<typeof setTimeout> | null = null;
    let gazeCancelled = false;

    const scheduleAutonomousGlance = () => {
      if (gazeCancelled) return;
      const delay = 2_600 + Math.random() * 2_200;
      gazeTimerId = setTimeout(() => {
        if (gazeCancelled) return;
        const mouseIdle = Date.now() - lastPointerMoveAtRef.current > AUTONOMOUS_EYE_IDLE_MS;
        if (mouseIdle && !isTraveling) {
          const pick = gazeAngles[Math.floor(Math.random() * gazeAngles.length)] ?? { x: 0, y: 0 };
          targetRef.current.x = pick.x;
          targetRef.current.y = pick.y;
          ensureLoop();
        }
        scheduleAutonomousGlance();
      }, delay);
    };

    scheduleAutonomousGlance();

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", resetGaze);
    window.addEventListener("blur", resetGaze);

    return () => {
      gazeCancelled = true;
      if (gazeTimerId) clearTimeout(gazeTimerId);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", resetGaze);
      window.removeEventListener("blur", resetGaze);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isSleeping, isTraveling]);

  const haloFill =
    expression === "warning"
      ? "#fef3c7"
      : expression === "sad"
        ? "#e0e7ff"
        : expression === "surprised"
          ? "#fee2e2"
          : expression === "very_happy"
            ? "#dcfce7"
            : expression === "sleeping"
              ? "#e2e8f0"
              : "#dbeafe";

  const badgeColor =
    expression === "warning"
      ? "#d97706"
      : expression === "sad"
        ? "#6366f1"
        : expression === "surprised"
          ? "#dc2626"
          : expression === "very_happy"
            ? "#16a34a"
            : expression === "sleeping"
              ? "#64748b"
              : "#1b528c";

  const browStroke = isHabesha ? "#231712" : "#1b528c";
  const mouthStroke = isHabesha ? "#5c2c20" : "#0f3a6b";
  const irisColor = isHabesha ? "#2d1a11" : "#1b528c";
  const scleraColor = "#ffffff";
  const skinBase = variant === "female" ? "#b67448" : "#ad6b40";

  const wrapperAnimClass =
    mood === "auto_submitted"
      ? "wpcsc-ai-celebrate"
      : expression === "happy" || expression === "very_happy"
        ? "wpcsc-ai-bounce"
        : expression === "sad"
          ? "wpcsc-ai-sad"
          : mood === "repeated_tab_switch"
            ? "wpcsc-ai-warn-strong"
            : mood === "tab_switch"
              ? "wpcsc-ai-warn"
              : "wpcsc-ai-breathe";

  const skinGradId = `${uid}-skin`;
  const robeGradId = `${uid}-robe`;
  const hairGradId = `${uid}-hair`;
  const robotShellId = `${uid}-shell`;
  const robotFaceId = `${uid}-rface`;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 96 102"
      role="img"
      aria-label={assistantName}
      className="pointer-events-none h-[76px] w-[70px] shrink-0 select-none drop-shadow-md"
    >
      <defs>
        <radialGradient id={skinGradId} cx="42%" cy="32%" r="68%">
          <stop offset="0%" stopColor={variant === "female" ? "#d5966a" : "#cb8b60"} />
          <stop offset="58%" stopColor={skinBase} />
          <stop offset="100%" stopColor="#7f4725" />
        </radialGradient>
        <linearGradient id={robeGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#dbe4f0" />
        </linearGradient>
        <radialGradient id={hairGradId} cx="40%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#3c2d26" />
          <stop offset="100%" stopColor="#17110e" />
        </radialGradient>
        <linearGradient id={robotShellId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#eef4fb" />
          <stop offset="100%" stopColor="#cbdcf0" />
        </linearGradient>
        <radialGradient id={robotFaceId} cx="50%" cy="38%" r="68%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#dbeafe" />
        </radialGradient>
      </defs>

      {/* Soft circular backdrop halo */}
      <circle cx="48" cy="52" r="42" fill={haloFill} opacity="0.92" />
      <circle
        cx="48"
        cy="52"
        r="42"
        fill="none"
        stroke="#1b528c"
        strokeOpacity="0.16"
        strokeWidth="1.5"
      />

      {/* Celebratory confetti dots on submission */}
      {expression === "very_happy" ? (
        <g className="motion-safe:animate-pulse">
          <circle cx="14" cy="20" r="2.8" fill="#16a34a" />
          <circle cx="82" cy="18" r="2.6" fill="#2563eb" />
          <circle cx="11" cy="38" r="2.0" fill="#d4a017" />
          <circle cx="85" cy="36" r="2.0" fill="#a61c1c" />
          <circle cx="24" cy="11" r="1.8" fill="#f59e0b" />
          <circle cx="71" cy="10" r="1.9" fill="#16a34a" />
        </g>
      ) : null}

      {/* Main animated expression wrapper */}
      <g className={wrapperAnimClass} style={{ transformOrigin: "48px 54px" }}>
        {/* Body / Traditional Habesha-Gurage clothing (or neutral AI torso) */}
        {isHabesha ? (
          <g>
            {/* White cotton shemma / kemis shoulders */}
            <path
              d="M22 92 C22 76 32 69 48 69 C64 69 74 76 74 92 Z"
              fill={`url(#${robeGradId})`}
              stroke="#1b528c"
              strokeWidth="1.6"
            />
            {/* Neck */}
            <rect x="41.5" y="61" width="13" height="12" rx="5" fill={`url(#${skinGradId})`} />
            {/* Soft neck shadow */}
            <ellipse cx="48" cy="64.5" rx="6.2" ry="2.2" fill="#5e3016" opacity="0.28" />

            {/* Gurage-inspired traditional woven tibeb collar & vertical center band */}
            <path
              d="M36 70 L48 80 L60 70"
              fill="none"
              stroke="#1b528c"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M37 70 L48 79 L59 70"
              fill="none"
              stroke="#d4a017"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Woven tibeb hem stripes across chest */}
            <rect x="27" y="83" width="42" height="5.5" rx="2" fill="#1b528c" />
            <rect x="27" y="85" width="42" height="1.5" fill="#d4a017" />
            <rect x="27" y="88.5" width="42" height="1.4" fill="#a61c1c" />
            {/* Subtle diamond weave motifs */}
            <polygon points="36,83 38.5,85.75 36,88.5 33.5,85.75" fill="#ffffff" opacity="0.9" />
            <polygon points="48,83 50.5,85.75 48,88.5 45.5,85.75" fill="#ffffff" opacity="0.9" />
            <polygon points="60,83 62.5,85.75 60,88.5 57.5,85.75" fill="#ffffff" opacity="0.9" />

            {/* Diagonal traditional netela drape accent */}
            <path
              d={variant === "female" ? "M25 89 Q40 74 71 78" : "M24 84 Q48 74 72 86"}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.7"
            />

            {/* Small subtle WPTC AI glowing emblem pin */}
            <circle cx="62" cy="76.5" r="3" fill={badgeColor} stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="62" cy="76.5" r="1" fill="#ffffff" opacity="0.9" />
          </g>
        ) : (
          <g>
            {/* Neutral WPTC AI rounded blue-white body */}
            <path
              d="M27 92 C27 77 35 70 48 70 C61 70 69 77 69 92 Z"
              fill={`url(#${robotShellId})`}
              stroke="#1b528c"
              strokeWidth="2.2"
            />
            <rect x="38" y="75" width="20" height="10" rx="5" fill="#1b528c" />
            <circle
              cx="48"
              cy="80"
              r="3"
              fill={
                mood === "saving" ? "#93c5fd" : badgeColor === "#1b528c" ? "#60a5fa" : badgeColor
              }
              className={cn(mood === "saving" && "motion-safe:animate-pulse")}
            />
          </g>
        )}

        {/* Cursor-following head group */}
        <g
          ref={headGroupRef}
          style={{
            transformOrigin: "48px 54px",
            willChange: "transform",
          }}
        >
          {/* Back hairstyle for female Habesha character */}
          {variant === "female" ? (
            <g>
              <ellipse cx="48" cy="40" rx="28" ry="26" fill={`url(#${hairGradId})`} />
              {/* Soft sculpted curly puffs framing both sides */}
              <circle cx="23" cy="46" r="8.5" fill={`url(#${hairGradId})`} />
              <circle cx="73" cy="46" r="8.5" fill={`url(#${hairGradId})`} />
              <circle cx="26" cy="57" r="7" fill={`url(#${hairGradId})`} />
              <circle cx="70" cy="57" r="7" fill={`url(#${hairGradId})`} />
              {/* Subtle top sheruba crown */}
              <ellipse cx="48" cy="18" rx="14" ry="7.5" fill={`url(#${hairGradId})`} />
            </g>
          ) : null}

          {/* Ears */}
          {isHabesha ? (
            <>
              <circle
                cx="24"
                cy="46"
                r="5"
                fill={`url(#${skinGradId})`}
                stroke="#7f4725"
                strokeWidth="1"
              />
              <circle
                cx="72"
                cy="46"
                r="5"
                fill={`url(#${skinGradId})`}
                stroke="#7f4725"
                strokeWidth="1"
              />
              {/* Subtle gold stud earring accent for female character */}
              {variant === "female" ? (
                <>
                  <circle cx="23.5" cy="49.5" r="1.5" fill="#d4a017" />
                  <circle cx="72.5" cy="49.5" r="1.5" fill="#d4a017" />
                </>
              ) : null}
              {/* Subtle blue AI earpiece dot for modern fusion */}
              <circle cx="24" cy="45.5" r="1.6" fill="#2563eb" opacity="0.85" />
            </>
          ) : (
            <>
              {/* Neutral AI antenna & ear pods */}
              <line
                x1="48"
                y1="10"
                x2="48"
                y2="21"
                stroke="#1b528c"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <circle
                cx="48"
                cy="9"
                r="4.2"
                fill={badgeColor}
                className={cn(mood === "saving" && "motion-safe:animate-pulse")}
              />
              <rect x="16" y="37" width="7" height="17" rx="3.5" fill="#1b528c" />
              <rect x="73" y="37" width="7" height="17" rx="3.5" fill="#1b528c" />
            </>
          )}

          {/* Head shape — clearly visible, open, friendly 3D-shaded face */}
          {isHabesha ? (
            <ellipse
              cx="48"
              cy="44"
              rx="23.5"
              ry="24.5"
              fill={`url(#${skinGradId})`}
              stroke="#7f4725"
              strokeWidth="1.2"
            />
          ) : (
            <>
              <rect
                x="22"
                y="21"
                width="52"
                height="46"
                rx="18"
                fill={`url(#${robotShellId})`}
                stroke="#1b528c"
                strokeWidth="2.4"
              />
              {/* Bright open face area (NOT a dark screen or mask!) */}
              <rect
                x="27"
                y="27"
                width="42"
                height="34"
                rx="13"
                fill={`url(#${robotFaceId})`}
                stroke="#93c5fd"
                strokeWidth="1.2"
              />
            </>
          )}

          {/* Soft forehead highlight & warm cheeks */}
          {isHabesha ? (
            <>
              <ellipse cx="43" cy="30" rx="8" ry="3.2" fill="#f3c6a5" opacity="0.24" />
              <ellipse
                cx="33"
                cy="49.5"
                rx="4.2"
                ry="2.4"
                fill="#d95f59"
                opacity={expression === "very_happy" ? "0.42" : "0.22"}
              />
              <ellipse
                cx="63"
                cy="49.5"
                rx="4.2"
                ry="2.4"
                fill="#d95f59"
                opacity={expression === "very_happy" ? "0.42" : "0.22"}
              />
            </>
          ) : (
            <>
              <ellipse
                cx="34"
                cy="50"
                rx="3.8"
                ry="2"
                fill="#60a5fa"
                opacity={expression === "very_happy" ? "0.45" : "0.22"}
              />
              <ellipse
                cx="62"
                cy="50"
                rx="3.8"
                ry="2"
                fill="#60a5fa"
                opacity={expression === "very_happy" ? "0.45" : "0.22"}
              />
            </>
          )}

          {/* Front hairstyles for Male & Female Ethiopian Habesha characters */}
          {variant === "male" ? (
            <g>
              {/* Neat, dignified short curly hair crown */}
              <path
                d="M24 39 C23 22 35 16 48 16 C61 16 73 22 72 39 C68 30 60 25 48 25 C36 25 28 30 24 39 Z"
                fill={`url(#${hairGradId})`}
              />
              {/* Subtle woven Gurage-inspired headband stripe along upper forehead */}
              <path
                d="M29 27 Q48 22.5 67 27"
                fill="none"
                stroke="#1b528c"
                strokeWidth="2.4"
                strokeLinecap="round"
                opacity="0.9"
              />
              <path
                d="M32 26.8 Q48 23.2 64 26.8"
                fill="none"
                stroke="#d4a017"
                strokeWidth="0.9"
                strokeDasharray="2.5 2.5"
                strokeLinecap="round"
              />
            </g>
          ) : variant === "female" ? (
            <g>
              {/* Graceful parted Habesha sheruba braided hairline */}
              <path
                d="M24 41 C24 23 36 18 48 22 C60 18 72 23 72 41 C68 32 59 27 48 29 C37 27 28 32 24 41 Z"
                fill={`url(#${hairGradId})`}
              />
              {/* Delicate traditional tibeb hairband in WPTC blue + gold + crimson */}
              <path
                d="M27 30 Q48 23.5 69 30"
                fill="none"
                stroke="#1b528c"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                d="M29 29.8 Q48 24.1 67 29.8"
                fill="none"
                stroke="#d4a017"
                strokeWidth="1.2"
                strokeDasharray="3 2.5"
                strokeLinecap="round"
              />
              <circle cx="48" cy="26.5" r="2.2" fill="#d4a017" stroke="#a61c1c" strokeWidth="0.8" />
            </g>
          ) : null}

          {/* Subtle cute nose for Habesha characters */}
          {isHabesha ? (
            <path
              d="M46.8 46.2 Q48 48.2 49.2 46.2"
              fill="none"
              stroke="#6c391d"
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity="0.7"
            />
          ) : null}

          {/* Cursor-following + autonomous expressive eyes, eyebrows & mouth */}
          <g ref={eyesGroupRef} style={{ willChange: "transform" }}>
            {/* EYEBROWS — clearly visible for every emotion */}
            {expression === "warning" ? (
              <>
                <line
                  x1="30"
                  y1="34"
                  x2="41.5"
                  y2="37.2"
                  stroke={browStroke}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1="66"
                  y1="34"
                  x2="54.5"
                  y2="37.2"
                  stroke={browStroke}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </>
            ) : expression === "sad" ? (
              <>
                <line
                  x1="30"
                  y1="37"
                  x2="41"
                  y2="34.2"
                  stroke={browStroke}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <line
                  x1="66"
                  y1="37"
                  x2="55"
                  y2="34.2"
                  stroke={browStroke}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
              </>
            ) : expression === "surprised" ? (
              <>
                <path
                  d="M31 34 Q36 30.5 41.5 34"
                  fill="none"
                  stroke={browStroke}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <path
                  d="M54.5 34 Q60 30.5 65 34"
                  fill="none"
                  stroke={browStroke}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
              </>
            ) : expression === "thinking" ? (
              <>
                <path
                  d="M31 35 Q36 33 41.5 35"
                  fill="none"
                  stroke={browStroke}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M54.5 34 Q60 31.5 65 34.5"
                  fill="none"
                  stroke={browStroke}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </>
            ) : expression === "sleeping" ? (
              <>
                <path
                  d="M32 37 Q36.5 35.8 41 37"
                  fill="none"
                  stroke={browStroke}
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  opacity="0.7"
                />
                <path
                  d="M55 37 Q59.5 35.8 64 37"
                  fill="none"
                  stroke={browStroke}
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  opacity="0.7"
                />
              </>
            ) : (
              <>
                <path
                  d="M31 35 Q36 32.5 41.5 35"
                  fill="none"
                  stroke={browStroke}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M54.5 35 Q60 32.5 65 35"
                  fill="none"
                  stroke={browStroke}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </>
            )}

            {/* EYES — large, clear, expressive, natural blinking */}
            {expression === "happy" || expression === "very_happy" ? (
              <>
                <path
                  d="M31.5 43 Q36.5 36.5 41.5 43"
                  fill="none"
                  stroke={irisColor}
                  strokeWidth="3.1"
                  strokeLinecap="round"
                />
                <path
                  d="M54.5 43 Q59.5 36.5 64.5 43"
                  fill="none"
                  stroke={irisColor}
                  strokeWidth="3.1"
                  strokeLinecap="round"
                />
              </>
            ) : expression === "sleeping" ? (
              <>
                <path
                  d="M32 42.5 Q36.5 46 41 42.5"
                  fill="none"
                  stroke={irisColor}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path
                  d="M55 42.5 Q59.5 46 64 42.5"
                  fill="none"
                  stroke={irisColor}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <g className="wpcsc-ai-blink" style={{ transformOrigin: "48px 42px" }}>
                {/* Subtle lash accents for female Habesha character */}
                {variant === "female" ? (
                  <>
                    <line
                      x1="31.5"
                      y1="39.5"
                      x2="29.5"
                      y2="38"
                      stroke="#17110e"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <line
                      x1="64.5"
                      y1="39.5"
                      x2="66.5"
                      y2="38"
                      stroke="#17110e"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                  </>
                ) : null}
                {/* Left eye */}
                <ellipse
                  cx="36.5"
                  cy="42"
                  rx={expression === "surprised" ? 5.6 : 5.1}
                  ry={expression === "surprised" ? 5.8 : 4.8}
                  fill={scleraColor}
                  stroke={irisColor}
                  strokeWidth="1.1"
                />
                <circle
                  cx={mood === "answering" ? 37.8 : 36.5}
                  cy={expression === "sad" ? 42.8 : 42}
                  r={expression === "surprised" ? 2.8 : 3.2}
                  fill={irisColor}
                />
                <circle cx={mood === "answering" ? 39 : 37.7} cy="40.5" r="1.25" fill="#ffffff" />
                {/* Right eye */}
                <ellipse
                  cx="59.5"
                  cy="42"
                  rx={expression === "surprised" ? 5.6 : 5.1}
                  ry={expression === "surprised" ? 5.8 : 4.8}
                  fill={scleraColor}
                  stroke={irisColor}
                  strokeWidth="1.1"
                />
                <circle
                  cx={mood === "answering" ? 60.8 : 59.5}
                  cy={expression === "sad" ? 42.8 : 42}
                  r={expression === "surprised" ? 2.8 : 3.2}
                  fill={irisColor}
                />
                <circle cx={mood === "answering" ? 62 : 60.7} cy="40.5" r="1.25" fill="#ffffff" />
              </g>
            )}

            {/* MOUTH — clear, expressive, readable even at compact size */}
            {expression === "very_happy" ? (
              <>
                <path
                  d="M39 52 Q48 61.5 57 52 Z"
                  fill="#9b2c2c"
                  stroke={mouthStroke}
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <path d="M41.5 52.6 Q48 55 54.5 52.6" fill="#ffffff" />
              </>
            ) : expression === "happy" ? (
              <path
                d="M40.5 52.5 Q48 59 55.5 52.5"
                fill="none"
                stroke={mouthStroke}
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            ) : expression === "sad" ? (
              <path
                d="M41 56 Q48 51 55 56"
                fill="none"
                stroke={mouthStroke}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            ) : expression === "warning" ? (
              <path
                d="M41 55 Q48 52.8 55 55"
                fill="none"
                stroke={mouthStroke}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            ) : expression === "surprised" ? (
              <ellipse
                cx="48"
                cy="54.2"
                rx="3.6"
                ry="4"
                fill="#7f1d1d"
                stroke={mouthStroke}
                strokeWidth="1.4"
              />
            ) : expression === "sleeping" ? (
              <ellipse cx="48" cy="54" rx="2.1" ry="1.6" fill={mouthStroke} opacity="0.7" />
            ) : (
              <path
                d="M42.5 53.5 Q48 55.2 53.5 52.5"
                fill="none"
                stroke={mouthStroke}
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            )}
          </g>
        </g>

        {/* Sleeping Zzz indicator */}
        {expression === "sleeping" ? (
          <text
            x="70"
            y="22"
            fill="#475569"
            fontSize="12"
            fontWeight="700"
            className="wpcsc-ai-zzz"
          >
            Z
          </text>
        ) : null}

        {/* Friendly waving hand */}
        {isWaving && !isSleeping ? (
          <g className="wpcsc-ai-wave">
            <line
              x1="70"
              y1="76"
              x2="81"
              y2="58"
              stroke={isHabesha ? "#f1f5f9" : "#1b528c"}
              strokeWidth="6.5"
              strokeLinecap="round"
            />
            <line
              x1="70"
              y1="76"
              x2="81"
              y2="58"
              stroke={isHabesha ? "#1b528c" : "#60a5fa"}
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.45"
            />
            <circle
              cx="82"
              cy="55.5"
              r="4.5"
              fill={isHabesha ? `url(#${skinGradId})` : "#ffffff"}
              stroke={isHabesha ? "#7f4725" : "#1b528c"}
              strokeWidth="1.4"
            />
          </g>
        ) : null}
      </g>
    </svg>
  );
}

/**
 * Compact, permanently minimized floating WPTC AI robot mascot.
 * Displays only the animated character, tiny "WPTC AI" label, optional warning badge dot,
 * and temporary auto-hiding speech bubbles on important examination events.
 */
export function WptcAiCompanion({
  mood,
  tabSwitchCount,
  locale,
  assistantName = FALLBACK_COMPANION_NAME,
  attemptId,
  enabled = true,
  pauseMovement = false,
  shiftIntervalMs = DEFAULT_SHIFT_INTERVAL_MS,
  className,
}: {
  mood: WptcAiMood;
  tabSwitchCount: number;
  locale: Locale;
  assistantName?: string;
  attemptId?: string;
  enabled?: boolean;
  isInteracting?: boolean;
  pauseMovement?: boolean;
  shiftIntervalMs?: number;
  className?: string;
}) {
  if (!enabled) return null;

  return (
    <WptcAiCompanionInner
      mood={mood}
      tabSwitchCount={tabSwitchCount}
      locale={locale}
      assistantName={assistantName}
      attemptId={attemptId}
      pauseMovement={pauseMovement}
      shiftIntervalMs={shiftIntervalMs}
      className={className}
    />
  );
}

function WptcAiCompanionInner({
  mood,
  tabSwitchCount,
  locale,
  assistantName = FALLBACK_COMPANION_NAME,
  attemptId,
  pauseMovement = false,
  shiftIntervalMs = DEFAULT_SHIFT_INTERVAL_MS,
  className,
}: {
  mood: WptcAiMood;
  tabSwitchCount: number;
  locale: Locale;
  assistantName?: string;
  attemptId?: string;
  pauseMovement?: boolean;
  shiftIntervalMs?: number;
  className?: string;
}) {
  const copy = WPTC_AI_MESSAGES[locale];
  const displayName = assistantName.trim() || FALLBACK_COMPANION_NAME;
  const expression = expressionForMood(mood);

  const [position, setPosition] = useState<Point>({ x: EDGE_MARGIN, y: 420 });
  const [dragging, setDragging] = useState(false);
  const [travelBias, setTravelBias] = useState<Point | null>(null);
  const [travelTilt, setTravelTilt] = useState(0);
  const [arrivedBounce, setArrivedBounce] = useState(false);
  const [friendlyTapBounce, setFriendlyTapBounce] = useState(false);
  const [isWaving, setIsWaving] = useState(false);
  const [bubbleText, setBubbleText] = useState<string | null>(null);

  const manualPauseUntilRef = useRef<number>(0);
  const pointerMovedRef = useRef(false);
  const recentPositionsRef = useRef<Point[]>([]);
  const cursorRef = useRef<Point | null>(null);
  const travelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const landTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStartRef = useRef<{ px: number; py: number; sx: number; sy: number } | null>(null);
  const storageKey = attemptId ? `wptc_ai_pos_${attemptId}` : null;

  const triggerWave = useCallback((durationMs = 2_400) => {
    setIsWaving(true);
    if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
    waveTimerRef.current = setTimeout(() => setIsWaving(false), durationMs);
  }, []);

  // Show temporary speech bubbles only for meaningful events, then auto-hide cleanly
  useEffect(() => {
    const duration = bubbleDurationForMood(mood);
    if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);

    if (duration <= 0) {
      setBubbleText(null);
      return;
    }

    setBubbleText(formatCompanionText(copy.messages[mood], displayName));
    bubbleTimerRef.current = setTimeout(() => {
      setBubbleText(null);
    }, duration);

    return () => {
      if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
    };
  }, [mood, copy.messages, displayName]);

  useEffect(() => {
    return () => {
      if (travelTimerRef.current) clearTimeout(travelTimerRef.current);
      if (landTimerRef.current) clearTimeout(landTimerRef.current);
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
    };
  }, []);

  // Friendly wave on greeting, welcome back, or submission completion
  useEffect(() => {
    if (
      mood === "greeting" ||
      mood === "welcome_back" ||
      mood === "submitted" ||
      mood === "auto_submitted"
    ) {
      triggerWave(2_600);
    }
  }, [mood, triggerWave]);

  // On submission completion, stop random movement and gently settle at a safe corner
  const isCompletedMood = mood === "submitted" || mood === "auto_submitted";
  const isSubmittingMood = mood === "submitting_exam";
  useEffect(() => {
    if (!isCompletedMood || typeof window === "undefined") return;
    const opts = {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      widgetWidth: WIDGET_WIDTH,
      widgetHeight: WIDGET_HEIGHT,
      protectedRects: readProtectedRects(),
      edgeMargin: EDGE_MARGIN,
      headerSafeTop: HEADER_SAFE_TOP,
      bottomSafe: BOTTOM_SAFE,
    };
    const safeTarget = clampPoint(
      {
        x: window.innerWidth - WIDGET_WIDTH - EDGE_MARGIN - 8,
        y: window.innerHeight - WIDGET_HEIGHT - BOTTOM_SAFE - 8,
      },
      opts.viewportWidth,
      opts.viewportHeight,
      WIDGET_WIDTH,
      WIDGET_HEIGHT,
      EDGE_MARGIN,
      HEADER_SAFE_TOP,
      BOTTOM_SAFE,
    );
    setPosition(safeTarget);
    setTravelTilt(0);
    setTravelBias(null);
  }, [isCompletedMood]);

  // Occasional independent waving animation even when mouse is untouched
  useEffect(() => {
    if (pauseMovement || expression === "warning" || expression === "sleeping") return;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const scheduleWave = () => {
      if (cancelled) return;
      const delay = 22_000 + Math.random() * 12_000;
      timerId = setTimeout(() => {
        if (!cancelled) triggerWave(2_300);
        scheduleWave();
      }, delay);
    };

    scheduleWave();
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [pauseMovement, expression, triggerWave]);

  const triggerTravelAnimation = useCallback((from: Point, to: Point, durationMs: number) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 20) return;

    setTravelBias({ x: dx / dist, y: dy / dist });
    setTravelTilt(Math.max(-5, Math.min(5, (dx / dist) * 4.5)));
    setArrivedBounce(false);

    if (travelTimerRef.current) clearTimeout(travelTimerRef.current);
    if (landTimerRef.current) clearTimeout(landTimerRef.current);

    travelTimerRef.current = setTimeout(() => {
      setTravelBias(null);
      setTravelTilt(0);
      setArrivedBounce(true);
      landTimerRef.current = setTimeout(() => setArrivedBounce(false), 520);
    }, durationMs);
  }, []);

  // Track mouse cursor via ref (zero re-renders) for safe-area avoidance
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "touch") {
        cursorRef.current = { x: e.clientX, y: e.clientY };
      }
    };
    const onLeave = () => {
      cursorRef.current = null;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  const relocateToSafeArea = useCallback(
    (forceEscapeOnly: boolean) => {
      if (typeof window === "undefined") return;
      const protectedRects = readProtectedRects();
      const opts = {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        widgetWidth: WIDGET_WIDTH,
        widgetHeight: WIDGET_HEIGHT,
        protectedRects,
        cursor: cursorRef.current,
        edgeMargin: EDGE_MARGIN,
        headerSafeTop: HEADER_SAFE_TOP,
        bottomSafe: BOTTOM_SAFE,
      };
      const safeAreas = detectSafeAreas(opts);

      setPosition((prev) => {
        const clamped = clampPoint(
          prev,
          opts.viewportWidth,
          opts.viewportHeight,
          WIDGET_WIDTH,
          WIDGET_HEIGHT,
          EDGE_MARGIN,
          HEADER_SAFE_TOP,
          BOTTOM_SAFE,
        );
        const currentOverlap = totalProtectedOverlap(
          clamped,
          WIDGET_WIDTH,
          WIDGET_HEIGHT,
          protectedRects,
        );

        if (forceEscapeOnly) {
          if (currentOverlap === 0 || Date.now() < manualPauseUntilRef.current) return clamped;
          const escapeTarget =
            chooseNextSafeArea(safeAreas, clamped, recentPositionsRef.current) ??
            findLeastOverlapPosition(opts);
          recentPositionsRef.current = [clamped, ...recentPositionsRef.current].slice(0, 2);
          triggerTravelAnimation(clamped, escapeTarget, 900);
          return escapeTarget;
        }

        if (safeAreas.length < 2) {
          return currentOverlap > 0 ? findLeastOverlapPosition(opts) : clamped;
        }

        const next = chooseNextSafeArea(safeAreas, clamped, recentPositionsRef.current);
        if (!next) return clamped;
        recentPositionsRef.current = [clamped, ...recentPositionsRef.current].slice(0, 2);
        triggerTravelAnimation(clamped, next, 950);
        return next;
      });
    },
    [triggerTravelAnimation],
  );

  // Restore manually chosen session position or pick initial safe corner
  useEffect(() => {
    if (typeof window === "undefined") return;
    let restored = false;
    if (storageKey) {
      try {
        const raw = window.sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<Point>;
          if (typeof parsed.x === "number" && typeof parsed.y === "number") {
            manualPauseUntilRef.current = Date.now() + MANUAL_DRAG_RESUME_MS;
            setPosition(
              clampPoint(
                { x: parsed.x, y: parsed.y },
                window.innerWidth,
                window.innerHeight,
                WIDGET_WIDTH,
                WIDGET_HEIGHT,
                EDGE_MARGIN,
                HEADER_SAFE_TOP,
                BOTTOM_SAFE,
              ),
            );
            restored = true;
          }
        }
      } catch {
        // ignore storage errors
      }
    }
    if (!restored) {
      const opts = {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        widgetWidth: WIDGET_WIDTH,
        widgetHeight: WIDGET_HEIGHT,
        protectedRects: readProtectedRects(),
        edgeMargin: EDGE_MARGIN,
        headerSafeTop: HEADER_SAFE_TOP,
        bottomSafe: BOTTOM_SAFE,
      };
      const safeAreas = detectSafeAreas(opts);
      setPosition(safeAreas[0] ?? findLeastOverlapPosition(opts));
    }
  }, [storageKey]);

  // Keep inside viewport & escape if exam content expands into current spot
  useEffect(() => {
    if (typeof window === "undefined") return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleEscape = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => relocateToSafeArea(true), 150);
    };

    window.addEventListener("resize", scheduleEscape, { passive: true });
    window.addEventListener("orientationchange", scheduleEscape, { passive: true });
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleEscape) : null;
    if (observer) {
      for (const el of document.querySelectorAll("[data-wptc-protected]")) {
        observer.observe(el);
      }
    }

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener("resize", scheduleEscape);
      window.removeEventListener("orientationchange", scheduleEscape);
      observer?.disconnect();
    };
  }, [relocateToSafeArea]);

  // Independent automatic movement between safe areas:
  // runs continuously even when the mouse is untouched or student is idle/sleeping.
  // Pauses during manual drag, critical dialogs/Finish Attempt, warning alerts, completion, or reduced-motion.
  const movementPaused =
    dragging || pauseMovement || expression === "warning" || isCompletedMood || isSubmittingMood;
  const hasStartedShiftRef = useRef(false);

  useEffect(() => {
    if (movementPaused || typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const scheduleNext = (isInitial: boolean) => {
      if (cancelled) return;
      const delay = isInitial
        ? FIRST_SHIFT_MIN_MS + Math.random() * (FIRST_SHIFT_MAX_MS - FIRST_SHIFT_MIN_MS)
        : Math.max(7_500, shiftIntervalMs + (Math.random() - 0.5) * 6_000);
      timerId = setTimeout(() => {
        if (!cancelled && Date.now() >= manualPauseUntilRef.current) {
          relocateToSafeArea(false);
        }
        scheduleNext(false);
      }, delay);
    };

    const isFirst = !hasStartedShiftRef.current;
    hasStartedShiftRef.current = true;
    scheduleNext(isFirst);
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [movementPaused, shiftIntervalMs, relocateToSafeArea]);

  const persistPosition = useCallback(
    (pos: Point) => {
      if (!storageKey || typeof window === "undefined") return;
      try {
        window.sessionStorage.setItem(storageKey, JSON.stringify(pos));
      } catch {
        // ignore storage errors
      }
    },
    [storageKey],
  );

  const onDragStart = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerMovedRef.current = false;
    setDragging(true);
    dragStartRef.current = {
      px: event.clientX,
      py: event.clientY,
      sx: position.x,
      sy: position.y,
    };
  };

  const onDragMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = event.clientX - dragStartRef.current.px;
    const dy = event.clientY - dragStartRef.current.py;
    if (Math.hypot(dx, dy) > 4) {
      pointerMovedRef.current = true;
      manualPauseUntilRef.current = Date.now() + MANUAL_DRAG_RESUME_MS;
    }
    setPosition(
      clampPoint(
        { x: dragStartRef.current.sx + dx, y: dragStartRef.current.sy + dy },
        window.innerWidth,
        window.innerHeight,
        WIDGET_WIDTH,
        WIDGET_HEIGHT,
        EDGE_MARGIN,
        HEADER_SAFE_TOP,
        BOTTOM_SAFE,
      ),
    );
  };

  const onDragEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore if already released
    }
    setDragging(false);
    dragStartRef.current = null;
    if (pointerMovedRef.current) {
      manualPauseUntilRef.current = Date.now() + MANUAL_DRAG_RESUME_MS;
      persistPosition(position);
    } else {
      // Friendly quick bounce + wave on tap/click — never opens an expanded panel
      setFriendlyTapBounce(true);
      triggerWave(2_000);
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapTimerRef.current = setTimeout(() => setFriendlyTapBounce(false), 520);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = 24;
    let dx = 0;
    let dy = 0;
    if (event.key === "ArrowLeft") dx = -step;
    else if (event.key === "ArrowRight") dx = step;
    else if (event.key === "ArrowUp") dy = -step;
    else if (event.key === "ArrowDown") dy = step;
    else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setFriendlyTapBounce(true);
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapTimerRef.current = setTimeout(() => setFriendlyTapBounce(false), 520);
      return;
    } else return;

    event.preventDefault();
    manualPauseUntilRef.current = Date.now() + MANUAL_DRAG_RESUME_MS;
    setPosition((prev) => {
      const next = clampPoint(
        { x: prev.x + dx, y: prev.y + dy },
        window.innerWidth,
        window.innerHeight,
        WIDGET_WIDTH,
        WIDGET_HEIGHT,
        EDGE_MARGIN,
        HEADER_SAFE_TOP,
        BOTTOM_SAFE,
      );
      persistPosition(next);
      return next;
    });
  };

  // Position temporary speech bubble on whichever horizontal side has more viewport space
  const showBubbleOnLeft = typeof window !== "undefined" && position.x > window.innerWidth / 2;

  return (
    <div
      data-wptc-ai-widget="true"
      style={{
        transform: `translate3d(${Math.round(position.x)}px, ${Math.round(position.y)}px, 0) rotate(${dragging ? 0 : travelTilt.toFixed(2)}deg)`,
        transition: dragging ? "none" : `transform ${transitionDurationForExpression(expression)}`,
        touchAction: "none",
      }}
      className={cn(
        "fixed top-0 left-0 z-20 flex flex-col items-center will-change-transform motion-reduce:transition-none",
        className,
      )}
    >
      {/* Temporary, auto-hiding compact speech bubble */}
      {bubbleText ? (
        <div
          role={expression === "warning" ? "alert" : "status"}
          className={cn(
            "pointer-events-none absolute top-1 z-30 w-52 max-w-[68vw] rounded-[10px] border px-2.5 py-1.5 text-[11px] leading-snug shadow-md backdrop-blur-sm",
            showBubbleOnLeft ? "right-full mr-2" : "left-full ml-2",
            expression === "warning"
              ? "border-[var(--status-warning)]/60 bg-[var(--status-warning-bg)]/95 text-[var(--status-warning)]"
              : expression === "surprised"
                ? "border-[var(--status-danger)]/55 bg-[var(--status-danger-bg)]/95 text-[var(--status-danger)]"
                : expression === "very_happy"
                  ? "border-[var(--status-success)]/50 bg-[var(--status-success-bg)]/95 text-[var(--status-success)]"
                  : expression === "sad"
                    ? "border-indigo-300 bg-indigo-50/95 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/95 dark:text-indigo-200"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-primary)]",
          )}
        >
          {bubbleText}
        </div>
      ) : null}

      {/* Permanently compact draggable robot button — no expanded panel */}
      <button
        type="button"
        title={displayName}
        aria-label={`${displayName} — ${copy.subtitle}${tabSwitchCount > 0 ? `, ${copy.tabSwitchLabel}: ${tabSwitchCount}` : ""}`}
        onPointerDown={onDragStart}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        onKeyDown={onKeyDown}
        className={cn(
          "relative flex cursor-grab flex-col items-center rounded-full p-0.5 active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-2",
          !dragging &&
            !pauseMovement &&
            expression !== "warning" &&
            (travelBias !== null ? "wpcsc-ai-walk" : "wpcsc-ai-float"),
          (arrivedBounce || friendlyTapBounce) && "wpcsc-ai-land",
        )}
      >
        <WptcAiAvatar
          mood={mood}
          expression={expression}
          assistantName={displayName}
          travelBias={travelBias}
          isWaving={isWaving}
        />

        {/* Tiny warning notification badge */}
        {tabSwitchCount > 0 ? (
          <span
            className="absolute top-0 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-warning)] px-1 text-[9px] font-bold tabular-nums text-white shadow-xs ring-2 ring-[var(--bg-surface)]"
            aria-hidden="true"
          >
            {tabSwitchCount}
          </span>
        ) : null}

        <span className="-mt-0.5 rounded-full bg-[var(--bg-surface)]/90 px-2 py-0.5 text-[10px] font-semibold tracking-tight text-[var(--brand-primary)] shadow-2xs ring-1 ring-[var(--border-subtle)]/80 backdrop-blur-xs">
          {displayName}
        </span>
      </button>
    </div>
  );
}
