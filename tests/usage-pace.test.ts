import { describe, expect, test } from "bun:test";
import { FIVE_HOURS_MS, usageWindows, WEEK_MS, windowPace } from "../src/widgets/usage.ts";
import { renderWidget } from "./helpers.ts";

const DAY = 24 * 3600 * 1000;

/** A stdin payload whose 7-day window resets `daysLeft` days from now with `used` percent spent. */
function payload(used: number, daysLeft: number) {
  const now = Date.now();
  return {
    rate_limits: {
      five_hour: { used_percentage: 10, resets_at: Math.floor((now + 3600_000) / 1000) },
      seven_day: { used_percentage: used, resets_at: Math.floor((now + daysLeft * DAY) / 1000) },
    },
  };
}

describe("windowPace", () => {
  test("is the elapsed share of the 5-hour window", () => {
    const now = 1_000_000_000_000;
    expect(windowPace(now + FIVE_HOURS_MS, now, FIVE_HOURS_MS)).toBeCloseTo(0, 5); // window just opened
    expect(windowPace(now + 3600_000, now, FIVE_HOURS_MS)).toBeCloseTo(80, 5); // 4 of 5 hours in
  });

  test("is the elapsed share of the 7-day window", () => {
    const now = 1_000_000_000_000;
    expect(windowPace(now + 7 * DAY, now, WEEK_MS)).toBeCloseTo(0, 5); // window just opened
    expect(windowPace(now + 3.5 * DAY, now, WEEK_MS)).toBeCloseTo(50, 5);
    expect(windowPace(now + 6 * DAY, now, WEEK_MS)).toBeCloseTo(100 / 7, 5); // one day in: 14.3%
  });

  test("is clamped when the reset is stale or implausibly far away", () => {
    const now = 1_000_000_000_000;
    expect(windowPace(now - DAY, now, WEEK_MS)).toBe(100);
    expect(windowPace(now + 9 * DAY, now, WEEK_MS)).toBe(0);
  });
});

describe("usage.windows showPace", () => {
  test("is off by default", async () => {
    expect(await renderWidget(payload(66, 2), { widget: "usage.windows" })).not.toContain("pace");
  });

  test("shows the even-spend share next to the 7d figure only", async () => {
    // 2 days left = 5 of 7 days elapsed = 71%.
    const line = await renderWidget(payload(66, 2), { widget: "usage.windows", options: { showPace: true } });
    expect(line).toContain("66% pace 71%");
    expect(line.match(/pace/g)).toHaveLength(1);
  });

  test("show5hPace shows the 5-hour pace next to the 5h figure only", async () => {
    // 1 hour left = 4 of 5 hours elapsed = 80%.
    const line = await renderWidget(payload(66, 2), { widget: "usage.windows", options: { show5hPace: true } });
    expect(line).toContain("10% pace 80%");
    expect(line.match(/pace/g)).toHaveLength(1);
  });

  test("the 5-hour pace turns yellow only when usage is above it", () => {
    // A stub api, because renderWidget returns the text alone and the colour is the point here.
    const api = {
      seg: (text: string, style: { fg?: string }) => ({ text, fg: style.fg }),
      level: () => "ok",
      levelColor: () => "fg",
      bar: () => "",
      duration: () => "1h",
    };
    const now = 1_000_000_000_000;
    const paceColor = (used: number) => {
      // 1 hour left = 80% elapsed, whatever the usage.
      const stdin = { rate_limits: { five_hour: { used_percentage: used, resets_at: (now + 3600_000) / 1000 } } };
      const segs = usageWindows.render({ stdin, now } as never, { ...usageWindows.defaults, show5hPace: true }, api as never) as unknown as {
        text: string;
        fg: string;
      }[];
      return segs.find((s) => s.text.includes("pace"))?.fg;
    };
    expect(paceColor(81)).toBe("warn");
    expect(paceColor(79)).toBe("muted");
  });

  test("each window can show its pace at once", async () => {
    const line = await renderWidget(payload(66, 2), { widget: "usage.windows", options: { showPace: true, show5hPace: true } });
    expect(line).toContain("10% pace 80%");
    expect(line).toContain("66% pace 71%");
  });
});
