"use client";

import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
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
const WIDGET_WIDTH = 72;
const WIDGET_HEIGHT = 82;
const DEFAULT_SHIFT_INTERVAL_MS = 18_000;

/** Duration (ms) for temporary notification speech bubbles. */
function bubbleDurationForMood(mood: WptcAiMood): number {
  switch (mood) {
    case "tab_switch":
    case "offline":
    case "low_time":
    case "finish_unanswered":
      return 7_500;
    case "reminder":
    case "greeting":
    case "welcome_back":
    case "finish_review":
    case "submitted":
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
      return "850ms cubic-bezier(0.22, 1, 0.36, 1)";
    case "thinking":
      return "1400ms cubic-bezier(0.25, 0.46, 0.45, 0.94)";
    case "sad":
      return "1800ms ease-in-out";
    case "surprised":
      return "650ms cubic-bezier(0.22, 1, 0.36, 1)";
    case "warning":
    case "sleeping":
      return "0ms";
  }
}

function WptcAiAvatar({
  mood,
  expression,
  assistantName = FALLBACK_COMPANION_NAME,
  travelBias = null,
}: {
  mood: WptcAiMood;
  expression: WptcAiExpression;
  assistantName?: string;
  travelBias?: Point | null;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const headGroupRef = useRef<SVGGElement | null>(null);
  const eyesGroupRef = useRef<SVGGElement | null>(null);

  const targetRef = useRef({ x: 0, y: 0 });
  const currentRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  const isSleeping = expression === "sleeping";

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

  // Smooth zero-rerender cursor-follow eye & subtle head-tilt animation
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

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", resetGaze);
    window.addEventListener("blur", resetGaze);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", resetGaze);
      window.removeEventListener("blur", resetGaze);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isSleeping]);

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

  const antennaColor =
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
              : "#2563eb";

  const eyeColor =
    expression === "warning"
      ? "#fbbf24"
      : expression === "sad"
        ? "#a5b4fc"
        : expression === "surprised"
          ? "#fca5a5"
          : expression === "very_happy"
            ? "#4ade80"
            : expression === "sleeping"
              ? "#94a3b8"
              : expression === "thinking"
                ? "#93c5fd"
                : "#60a5fa";

  const wrapperAnimClass =
    expression === "happy" || expression === "very_happy"
      ? "wpcsc-ai-bounce"
      : expression === "sad"
        ? "wpcsc-ai-sad"
        : mood === "tab_switch"
          ? "wpcsc-ai-warn"
          : "wpcsc-ai-breathe";

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 80 80"
      role="img"
      aria-label={assistantName}
      className="pointer-events-none h-14 w-14 shrink-0 select-none drop-shadow-md"
    >
      {/* Subtle circular halo */}
      <circle cx="40" cy="42" r="34" fill={haloFill} opacity="0.92" />

      {/* Celebratory confetti dots on exam submission */}
      {expression === "very_happy" ? (
        <g className="motion-safe:animate-pulse">
          <circle cx="14" cy="18" r="2.2" fill="#16a34a" />
          <circle cx="67" cy="17" r="2.2" fill="#2563eb" />
          <circle cx="11" cy="31" r="1.6" fill="#f59e0b" />
          <circle cx="69" cy="32" r="1.6" fill="#fb7185" />
        </g>
      ) : null}

      {/* Expression wrapper */}
      <g className={wrapperAnimClass} style={{ transformOrigin: "40px 44px" }}>
        {/* Cursor-following head group */}
        <g
          ref={headGroupRef}
          style={{
            transformOrigin: "40px 48px",
            willChange: "transform",
          }}
        >
          {/* Antenna */}
          <line
            x1="40"
            y1="12"
            x2="40"
            y2="21"
            stroke="#1b528c"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle
            cx="40"
            cy="10"
            r="4"
            fill={antennaColor}
            className={cn(mood === "saving" && "motion-safe:animate-pulse")}
          />

          {/* Side ears */}
          <rect x="11" y="34" width="6" height="16" rx="3" fill="#1b528c" />
          <rect x="63" y="34" width="6" height="16" rx="3" fill="#1b528c" />

          {/* Outer robot head */}
          <rect
            x="16"
            y="20"
            width="48"
            height="42"
            rx="14"
            fill="#ffffff"
            stroke="#1b528c"
            strokeWidth="2.8"
          />

          {/* Screen visor */}
          <rect x="22" y="27" width="36" height="24" rx="9" fill="#0f294a" />

          {/* Cursor-following eyes group */}
          <g ref={eyesGroupRef} style={{ willChange: "transform" }}>
            {expression === "happy" || expression === "very_happy" ? (
              <>
                <path
                  d="M27.5 39 Q32 32 36.5 39"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <path
                  d="M43.5 39 Q48 32 52.5 39"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                {expression === "very_happy" ? (
                  <>
                    <circle cx="26" cy="43" r="1.8" fill="#fb7185" opacity="0.65" />
                    <circle cx="54" cy="43" r="1.8" fill="#fb7185" opacity="0.65" />
                  </>
                ) : null}
              </>
            ) : expression === "sad" ? (
              <>
                <line
                  x1="27"
                  y1="34"
                  x2="35"
                  y2="32"
                  stroke={eyeColor}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <line
                  x1="53"
                  y1="34"
                  x2="45"
                  y2="32"
                  stroke={eyeColor}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx="32" cy="40" r="3.2" fill={eyeColor} />
                <circle cx="48" cy="40" r="3.2" fill={eyeColor} />
              </>
            ) : expression === "warning" ? (
              <>
                <line
                  x1="27"
                  y1="32"
                  x2="36"
                  y2="35"
                  stroke={eyeColor}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1="53"
                  y1="32"
                  x2="44"
                  y2="35"
                  stroke={eyeColor}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <circle cx="32" cy="40" r="3.4" fill={eyeColor} />
                <circle cx="48" cy="40" r="3.4" fill={eyeColor} />
              </>
            ) : expression === "surprised" ? (
              <>
                <circle cx="32" cy="37.5" r="4.8" fill={eyeColor} />
                <circle cx="48" cy="37.5" r="4.8" fill={eyeColor} />
                <circle cx="32" cy="37.5" r="2.1" fill="#0f294a" />
                <circle cx="48" cy="37.5" r="2.1" fill="#0f294a" />
              </>
            ) : expression === "sleeping" ? (
              <>
                <path
                  d="M27.5 39 Q32 42.5 36.5 39"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path
                  d="M43.5 39 Q48 42.5 52.5 39"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <g className="wpcsc-ai-blink">
                <circle cx={mood === "answering" ? 33.5 : 32} cy="37" r="3.9" fill={eyeColor} />
                <circle cx={mood === "answering" ? 49.5 : 48} cy="37" r="3.9" fill={eyeColor} />
                <circle cx={mood === "answering" ? 34.7 : 33.2} cy="35.6" r="1.25" fill="#ffffff" />
                <circle cx={mood === "answering" ? 50.7 : 49.2} cy="35.6" r="1.25" fill="#ffffff" />
              </g>
            )}

            {/* Mouth */}
            {expression === "very_happy" ? (
              <path
                d="M32 44 Q40 51.5 48 44"
                fill="none"
                stroke={eyeColor}
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            ) : expression === "happy" ? (
              <path
                d="M33.5 44.5 Q40 49.5 46.5 44.5"
                fill="none"
                stroke={eyeColor}
                strokeWidth="2.3"
                strokeLinecap="round"
              />
            ) : expression === "sad" ? (
              <path
                d="M34 47.5 Q40 43.5 46 47.5"
                fill="none"
                stroke={eyeColor}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            ) : expression === "warning" ? (
              <line
                x1="34"
                y1="46.5"
                x2="46"
                y2="46.5"
                stroke={eyeColor}
                strokeWidth="2.3"
                strokeLinecap="round"
              />
            ) : expression === "surprised" ? (
              <ellipse cx="40" cy="46.5" rx="3.4" ry="3.2" fill={eyeColor} />
            ) : expression === "sleeping" ? (
              <circle cx="40" cy="46" r="1.5" fill={eyeColor} />
            ) : (
              <path
                d="M35 46 Q40 47.5 45 45"
                fill="none"
                stroke={eyeColor}
                strokeWidth="2"
                strokeLinecap="round"
              />
            )}
          </g>
        </g>

        {/* Sleeping Zzz indicator */}
        {expression === "sleeping" ? (
          <text
            x="58"
            y="21"
            fill="#64748b"
            fontSize="10"
            fontWeight="700"
            className="wpcsc-ai-zzz"
          >
            Z
          </text>
        ) : null}

        {/* Tiny chest collar */}
        <path d="M27 62 Q40 70 53 62" fill="#1b528c" opacity="0.92" />
        <circle
          cx="40"
          cy="65.5"
          r="2.2"
          fill={mood === "saving" ? "#93c5fd" : antennaColor}
          className={cn(mood === "saving" && "motion-safe:animate-pulse")}
        />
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
  isInteracting = false,
  shiftIntervalMs = DEFAULT_SHIFT_INTERVAL_MS,
  className,
}: {
  mood: WptcAiMood;
  tabSwitchCount: number;
  locale: Locale;
  assistantName?: string;
  attemptId?: string;
  isInteracting?: boolean;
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
  const [bubbleText, setBubbleText] = useState<string | null>(null);

  const hasUserMovedRef = useRef(false);
  const pointerMovedRef = useRef(false);
  const recentPositionsRef = useRef<Point[]>([]);
  const cursorRef = useRef<Point | null>(null);
  const travelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const landTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStartRef = useRef<{ px: number; py: number; sx: number; sy: number } | null>(null);
  const storageKey = attemptId ? `wptc_ai_pos_${attemptId}` : null;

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
    };
  }, []);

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
          if (currentOverlap === 0 || hasUserMovedRef.current) return clamped;
          const escapeTarget =
            chooseNextSafeArea(safeAreas, clamped, recentPositionsRef.current) ??
            findLeastOverlapPosition(opts);
          recentPositionsRef.current = [clamped, ...recentPositionsRef.current].slice(0, 2);
          triggerTravelAnimation(clamped, escapeTarget, 850);
          return escapeTarget;
        }

        if (safeAreas.length < 2) {
          return currentOverlap > 0 ? findLeastOverlapPosition(opts) : clamped;
        }

        const next = chooseNextSafeArea(safeAreas, clamped, recentPositionsRef.current);
        if (!next) return clamped;
        recentPositionsRef.current = [clamped, ...recentPositionsRef.current].slice(0, 2);
        triggerTravelAnimation(clamped, next, 900);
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
            hasUserMovedRef.current = true;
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

  // Automatic jittered shifting between safe areas (pauses while interacting, warning, sleeping, or reduced-motion)
  const movementPaused =
    dragging || isInteracting || expression === "warning" || expression === "sleeping";

  useEffect(() => {
    if (movementPaused || typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) return;
      const jitter = (Math.random() - 0.5) * 6_000;
      const delay = Math.max(8_000, shiftIntervalMs + jitter);
      timerId = setTimeout(() => {
        if (!cancelled && !hasUserMovedRef.current) {
          relocateToSafeArea(false);
        }
        scheduleNext();
      }, delay);
    };

    scheduleNext();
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
      hasUserMovedRef.current = true;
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
      persistPosition(position);
    } else {
      // Friendly quick bounce on tap/click — never opens an expanded panel
      setFriendlyTapBounce(true);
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
    hasUserMovedRef.current = true;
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
          (arrivedBounce || friendlyTapBounce) && "wpcsc-ai-land",
        )}
      >
        <WptcAiAvatar
          mood={mood}
          expression={expression}
          assistantName={displayName}
          travelBias={travelBias}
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
