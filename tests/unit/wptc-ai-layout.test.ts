import { describe, expect, it } from "vitest";
import {
  chooseNextSafeArea,
  detectSafeAreas,
  findLeastOverlapPosition,
  overlapArea,
  totalProtectedOverlap,
} from "@/lib/wptc-ai-layout";

describe("WPTC AI automatic safe-area layout", () => {
  it("computes rectangle overlap accurately", () => {
    expect(
      overlapArea(
        { left: 0, top: 0, right: 100, bottom: 100 },
        { left: 50, top: 50, right: 150, bottom: 150 },
      ),
    ).toBe(2500);
    expect(
      overlapArea(
        { left: 0, top: 0, right: 50, bottom: 50 },
        { left: 60, top: 60, right: 100, bottom: 100 },
      ),
    ).toBe(0);
  });

  it("excludes positions overlapping protected question/nav/timer zones", () => {
    const protectedRects = [
      { left: 260, top: 96, right: 1120, bottom: 620 }, // center question card
      { left: 1140, top: 96, right: 1420, bottom: 640 }, // right quiz navigation
    ];
    const safeAreas = detectSafeAreas({
      viewportWidth: 1680,
      viewportHeight: 900,
      widgetWidth: 228,
      widgetHeight: 248,
      protectedRects,
    });
    expect(safeAreas.length).toBeGreaterThanOrEqual(2);
    for (const pt of safeAreas) {
      expect(totalProtectedOverlap(pt, 228, 248, protectedRects, 8)).toBe(0);
    }
  });

  it("avoids the active cursor position when other clear areas exist", () => {
    const protectedRects = [{ left: 300, top: 100, right: 1100, bottom: 560 }];
    const cursor = { x: 130, y: 740 };
    const safeAreas = detectSafeAreas({
      viewportWidth: 1680,
      viewportHeight: 900,
      widgetWidth: 228,
      widgetHeight: 248,
      protectedRects,
      cursor,
    });
    expect(safeAreas.length).toBeGreaterThan(0);
    for (const pt of safeAreas) {
      const dist = Math.hypot(pt.x + 114 - cursor.x, pt.y + 124 - cursor.y);
      expect(dist).toBeGreaterThan(90);
    }
  });

  it("avoids ping-ponging back to the current or most recent positions", () => {
    const p1 = { x: 16, y: 600 };
    const p2 = { x: 16, y: 300 };
    const p3 = { x: 1400, y: 600 };
    const next = chooseNextSafeArea([p1, p2, p3], p1, [p2], () => 0);
    expect(next).toEqual(p3);
  });

  it("falls back to the least-overlap corner when screen is cramped", () => {
    const protectedRects = [{ left: 0, top: 80, right: 700, bottom: 700 }];
    const fallback = findLeastOverlapPosition({
      viewportWidth: 1024,
      viewportHeight: 768,
      widgetWidth: 228,
      widgetHeight: 248,
      protectedRects,
    });
    expect(fallback.x).toBeGreaterThan(700);
  });
});
