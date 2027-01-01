import type { Locale } from "@/lib/i18n/messages";

export type WptcAiMood =
  | "greeting"
  | "reminder"
  | "focused"
  | "answering"
  | "answer_saved"
  | "saving"
  | "offline"
  | "reconnected"
  | "tab_switch"
  | "welcome_back"
  | "low_time"
  | "sleeping"
  | "finish_review"
  | "finish_unanswered"
  | "finish_return"
  | "submitted";

export type WptcAiExpression =
  "happy" | "very_happy" | "sad" | "warning" | "surprised" | "thinking" | "sleeping";

export function expressionForMood(mood: WptcAiMood): WptcAiExpression {
  switch (mood) {
    case "submitted":
      return "very_happy";
    case "greeting":
    case "answer_saved":
    case "welcome_back":
    case "reconnected":
    case "finish_return":
      return "happy";
    case "offline":
      return "sad";
    case "tab_switch":
    case "reminder":
    case "finish_unanswered":
      return "warning";
    case "low_time":
      return "surprised";
    case "answering":
    case "saving":
    case "focused":
    case "finish_review":
      return "thinking";
    case "sleeping":
      return "sleeping";
  }
}

export const FALLBACK_COMPANION_NAME = "WPTC AI";

/**
 * Resolves the examination companion name strictly from the instructor's
 * registered profile gender. Never infers gender from names or usernames.
 *
 * - Male -> ፈታኝ
 * - Female -> ፈቷኛ
 * - Missing / unspecified -> WPTC AI
 */
export function resolveCompanionName(gender: string | null | undefined): string {
  if (typeof gender !== "string") return FALLBACK_COMPANION_NAME;
  const normalized = gender.trim().toUpperCase();
  if (normalized === "MALE" || normalized === "M") return "ፈታኝ";
  if (normalized === "FEMALE" || normalized === "F") return "ፈቷኛ";
  return FALLBACK_COMPANION_NAME;
}

export function formatCompanionText(text: string, companionName: string): string {
  if (companionName === FALLBACK_COMPANION_NAME) return text;
  return text.replaceAll(FALLBACK_COMPANION_NAME, companionName);
}

export interface ExamWptcAiCopy {
  assistantName: string;
  subtitle: string;
  privacyNote: string;
  tabSwitchLabel: string;
  minimizeLabel: string;
  expandLabel: string;
  dragLabel: string;
  warningTitle: string;
  warningBody: string;
  messages: Record<WptcAiMood, string>;
}

export const WPTC_AI_MESSAGES: Record<Locale, ExamWptcAiCopy> = {
  en: {
    assistantName: "WPTC AI",
    subtitle: "Exam assistant",
    privacyNote: "Tracks browser tab activity only. No camera or microphone is used.",
    tabSwitchLabel: "Tab switches",
    minimizeLabel: "Minimize WPTC AI",
    expandLabel: "Show WPTC AI",
    dragLabel: "Drag WPTC AI to move (or use arrow keys)",
    warningTitle: "Please stay on the examination page.",
    warningBody:
      "Your examination activity has been recorded. Return to your examination and continue.",
    messages: {
      greeting: "Hello! I'm WPTC AI. Good luck with your examination!",
      reminder:
        "Please keep the exam window open. I'm WPTC AI, your examination assistant. Your exam activity is being recorded.",
      focused: "Stay focused. Take your time and answer carefully.",
      answering: "Take your time.",
      answer_saved: "Great! Keep going!",
      saving: "Your answers are being saved. Keep going!",
      offline: "Connection lost. Your saved answers are being protected.",
      reconnected: "Connection restored! Great, keep going!",
      tab_switch:
        "WPTC AI: Please stay on the examination page. Your tab-switch activity has been recorded.",
      welcome_back: "Welcome back! Continue your exam.",
      low_time: "Time is running out. Review your answers.",
      sleeping: "Resting quietly while you read. Ready whenever you are!",
      finish_review: "Ready to finish your examination?",
      finish_unanswered:
        "WPTC AI: Please review your answers before submitting. Once submitted, you may not be able to change them.",
      finish_return: "Good choice! Review your remaining answers carefully.",
      submitted: "Excellent work! Your exam has been submitted.",
    },
  },
  am: {
    assistantName: "WPTC AI",
    subtitle: "የፈተና ረዳት",
    privacyNote: "የብራውዘር ትር እንቅስቃሴን ብቻ ይመዘግባል። ካሜራ ወይም ማይክሮፎን አይጠቀምም።",
    tabSwitchLabel: "የትር መቀየሮች",
    minimizeLabel: "WPTC AIን አሳንስ",
    expandLabel: "WPTC AIን አሳይ",
    dragLabel: "WPTC AIን ለማንቀሳቀስ ይጎትቱ (ወይም የቀስት ቁልፎችን ይጠቀሙ)",
    warningTitle: "እባክዎ በፈተና ገጹ ላይ ይቆዩ።",
    warningBody: "የፈተና እንቅስቃሴዎ ተመዝግቧል። ወደ ፈተናዎ ተመልሰው ይቀጥሉ።",
    messages: {
      greeting: "ሰላም! እኔ WPTC AI ነኝ። በፈተናዎ መልካም እድል!",
      reminder: "እባክዎ የፈተናውን መስኮት ክፍት ያድርጉት። እኔ WPTC AI የፈተና ረዳትዎ ነኝ። የፈተና እንቅስቃሴዎ እየተመዘገበ ነው።",
      focused: "ትኩረትዎን ይጠብቁ። ጊዜዎን ወስደው በጥንቃቄ ይመልሱ።",
      answering: "ጊዜዎን ይውሰዱ።",
      answer_saved: "በጣም ጥሩ! ይቀጥሉ!",
      saving: "መልሶችዎ እየተቀመጡ ነው። ይቀጥሉ!",
      offline: "ግንኙነት ተቋርጧል። የተቀመጡ መልሶችዎ በጥንቃቄ ተጠብቀዋል።",
      reconnected: "ግንኙነት ተመልሷል! ይቀጥሉ!",
      tab_switch: "WPTC AI: እባክዎ በፈተና ገጹ ላይ ይቆዩ። ትር መቀየርዎ ተመዝግቧል።",
      welcome_back: "እንኳን ደህና ተመለሱ! ፈተናዎን ይቀጥሉ።",
      low_time: "ጊዜው እያለቀ ነው። መልሶችዎን ይገምግሙ።",
      sleeping: "እያነበቡ ሳለ እያረፍኩ ነው። ዝግጁ ነኝ!",
      finish_review: "ፈተናዎን ለመጨረስ ዝግጁ ነዎት?",
      finish_unanswered: "WPTC AI: እባክዎ ከማስገባትዎ በፊት መልሶችዎን ይገምግሙ። አንዴ ከገቡ በኋላ መቀየር አይችሉም።",
      finish_return: "ጥሩ ሀሳብ ነው! የቀሩትን መልሶች በጥንቃቄ ይገምግሙ።",
      submitted: "እጅግ በጣም ጥሩ! ፈተናዎ በተሳካ ሁኔታ ገብቷል።",
    },
  },
};
