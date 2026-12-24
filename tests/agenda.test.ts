import { expect, it } from "vitest";
import { agenda, durationText } from "../src/core/agenda";
import { slots } from "../src/core/conflicts";
import { defaults, sample } from "../src/core/sampleData";

it("renders compact intervals without zero minutes", () => {
  expect([18, 120, 511].map(durationText)).toEqual([
    "18 分钟",
    "2 小时",
    "8 小时 31 分",
  ]);
});

const c = {
  ...sample().courses[0],
  startSection: 3,
  endSection: 4,
  weeks: [1],
};
const group = slots(
  [c, { ...c, id: "other", startSection: 1, weeks: [2] }],
  1,
  1,
  true,
);
it("orders overlapping weeks by time without changing the weekly card or countdown", () => {
  const early = { ...c, id: "early", startSection: 1, endSection: 2, weeks: [2] };
  const long = { ...c, id: "long", startSection: 2 };
  const short = { ...long, id: "short", endSection: 2 };
  const groups = slots([long, early, short], 1, 1, true);
  const plan = agenda(groups, defaults, 1, 9 * 60);
  expect(plan.entries.map((e) => e.course.id)).toEqual(["early", "short", "long"]);
  expect(groups[0].courses).toEqual([short, long, early]);
  expect(plan).toMatchObject({
    count: 2, current: true, remaining: 40,
    focus: { course: short, group: { clash: 2 } },
  });
  expect(agenda(groups, defaults, 1, 9 * 60 + 40).focus?.course).toBe(long);
});
it("uses actual week and time, including exact class boundaries", () => {
  const at = (hour: number, minute: number) =>
    agenda(group, defaults, 1, hour * 60 + minute);
  expect(at(9, 42)).toMatchObject({
    count: 1,
    current: false,
    remaining: 13,
    focus: { course: c },
  });
  expect(at(9, 55)).toMatchObject({ current: true, remaining: 100 });
  expect(at(11, 34).remaining).toBe(1);
  expect(at(11, 35)).toMatchObject({ finished: 1, focus: undefined });
  expect(agenda(group, defaults, 1).focus).toBeUndefined();
  expect(agenda([], defaults, 1, 0).count).toBe(0);
});
it("uses custom periods and keeps remaining conflicts after the first class ends", () => {
  const custom = defaults.map((t) =>
    t.section === 3 ? { ...t, startTime: "09:50" } : t,
  );
  const groups = slots(
    [c, { ...c, id: "later", startSection: 4, endSection: 5 }],
    1,
    1,
  );
  expect(agenda(groups, custom, 1, 9 * 60 + 42)).toMatchObject({
    remaining: 8,
    count: 2,
    focus: { group: { clash: 2 } },
  });
  expect(agenda(groups, custom, 1, 12 * 60)).toMatchObject({
    current: true,
    focus: { course: { id: "later" } },
  });
});
