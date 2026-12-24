import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const [cwd, out] = process.argv.slice(2);
if (!cwd || !out) throw Error("请传入候选目录与验证记录目录");
mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, ["server/server.mjs"], {
  cwd,
  windowsHide: true,
  env: {
    ...process.env,
    SHIKE_HOST: "127.0.0.1",
    PORT: "0",
    SHIKE_NO_OPEN: "1",
    SHIKE_MODE: "local",
  },
});
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    server.stdout.on("data", (data) => {
      const m = String(data).match(/http:\/\/localhost:\d+/);
      if (m) resolve(m[0]);
    });
    server.on("exit", (code) => reject(Error("Server exited " + code)));
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    timezoneId: "Asia/Shanghai",
    colorScheme: "light",
  });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (text) =>
    p.getByRole("button", { name: text, exact: true }).click();
  const shot = async (name) => {
    await p.mouse.move(0, 0);
    await p.waitForTimeout(260);
    assert.deepEqual(
      await p.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll(
            "button:not(.name),.day-card,.course,.shell,.agenda-cards,dialog,.tools",
          ),
        ]
          .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 2)
          .map((n) => n.className),
      ),
      [],
    );
    await p.screenshot({ path: join(out, name + ".png") });
  };
  const palette = () =>
    p.evaluate(() => {
      const style = (selector) =>
        getComputedStyle(document.querySelector(selector));
      const day = !!document.querySelector(".day-view");
      const light = document.documentElement.dataset.theme === "light";
      const focus = style(day ? ".focused .day-card" : ".course.featured");
      const course = style(day ? ".focused" : ".course.featured");
      const shared = [
        "body",
        ".top",
        ".view-switch",
        ".view-switch [aria-pressed=true]",
        ".add",
        ".step",
        ".today",
        ".bottom",
        ".bottom button",
      ];
      if (light)
        shared.push(
          day ? ".date-strip .is-today small" : ".grid-head.is-today small",
        );
      return {
        shared: shared.map((selector) => {
          const s = style(selector);
          return [s.backgroundColor, s.backgroundImage, s.color];
        }),
        accent: style("body").getPropertyValue("--main").trim(),
        course: course.getPropertyValue("--course-bg"),
        focus: [focus.backgroundColor, focus.backgroundImage, focus.color],
        highlight: light ? (day ? focus : course).backgroundImage : null,
      };
    });
  await p.clock.setFixedTime(new Date("2026-10-21T09:42:00+08:00"));
  await p.goto(url);
  await click("加载示例课表");
  await p.locator(".day-card").first().waitFor();
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const key = "timetable_studio_v1";
  const raw = await p.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    const t = data.timetables[0];
    t.config.startDate = "2026-08-31";
    t.config.showWeekend = false;
    const fixture = [
      ["大学英语", "外语楼 203", "mint"],
      ["数据结构", "理科楼 A305", "blue"],
      ["高等数学", "理科楼 B201", "purple"],
      ["计算机网络", "实验楼 302", "orange"],
    ];
    t.courses = t.courses.filter((c) => c.dayOfWeek < 6 && c.dayOfWeek !== 3);
    fixture.forEach(([name, location, color], k) =>
      t.courses.push({
        ...t.courses[0],
        name,
        color,
        location,
        id: "wed" + k,
        dayOfWeek: 3,
        startSection: 1 + k * 2,
        endSection: 2 + k * 2,
      }),
    );
    localStorage.setItem(key, JSON.stringify(data));
    return JSON.stringify(data);
  }, key);
  await p.reload();
  await p.locator(".now-line").waitFor();
  assert.match(await p.locator(".now-line").innerText(), /13 分钟后上课/);
  const cardColors = async () =>
    p
      .locator(".day-card, .slot .course")
      .evaluateAll((nodes) =>
        Array.from(
          new Set(nodes.map((n) => getComputedStyle(n).backgroundColor)),
        ).sort(),
      );
  const chooseColor = async (color, treatment) => {
    await click("切换颜色");
    await click(color);
    if (treatment)
      await p
        .locator(".modes")
        .getByRole("button", { name: treatment, exact: true })
        .click();
    await click("完成");
    await p.mouse.move(0, 0);
    await p.waitForTimeout(200);
  };
  const colorKey = "shike-course-theme";
  assert.equal(await p.locator("html").getAttribute("data-treatment"), "soft");
  const colors = [
    "青柠",
    "薄荷",
    "冰川",
    "晴蓝",
    "柠檬",
    "橘子",
    "珊瑚",
    "蜜桃",
    "香芋",
    "鸢尾紫",
  ];
  for (const treatment of ["高亮", "浅色"]) {
    const backgrounds = new Set();
    for (const name of colors) {
      await chooseColor(name, treatment);
      const day = await cardColors();
      assert.equal(day.length, 1);
      backgrounds.add(day[0]);
      assert.equal(
        await p.locator(".day-card small").first().innerText(),
        "下一节",
      );
      if (name === "薄荷") await shot(treatment + "薄荷日");
      await click("周视图");
      assert.deepEqual(await cardColors(), day);
      assert.equal(
        await p.locator(".featured .class-state").innerText(),
        "下一节",
      );
      if (name === "薄荷") await shot(treatment + "薄荷周");
      await click("日视图");
    }
    assert.equal(backgrounds.size, 10);
  }
  await chooseColor("青柠", "多彩");
  const multi = await cardColors();
  assert.equal(multi.length, 4);
  await shot("多彩日");
  await click("周视图");
  await shot("多彩周");
  const weekColors = await cardColors();
  assert(multi.every((color) => weekColors.includes(color)));
  await click("切换颜色");
  await p.keyboard.press("Escape");
  await p.locator("dialog").waitFor({ state: "hidden" });
  await p.context().setOffline(true);
  await p.reload();
  await p.locator(".course.featured").waitFor();
  assert.deepEqual(await cardColors(), weekColors);
  assert.equal(await p.evaluate((key) => localStorage.getItem(key), key), raw);
  assert.deepEqual(
    JSON.parse(await p.evaluate((k) => localStorage.getItem(k), colorKey)),
    { hue: "lime", treatment: "multi" },
  );
  await p.evaluate((k) => localStorage.setItem(k, "bad"), colorKey);
  await p.reload();
  await p.locator(".course.featured").waitFor();
  assert.equal(await p.locator("html").getAttribute("data-treatment"), "soft");
  await click("日视图");
  await p.evaluate((k) => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === k) throw Error("unavailable");
      return orig.call(this, key, value);
    };
  }, colorKey);
  await click("切换颜色");
  await click("晴蓝");
  await p.getByText("颜色保存失败，仅本次生效").waitFor();
  await click("完成");
  await p.reload();
  await p.locator(".countdown").waitFor();
  await p.context().setOffline(false);
  await shot("浅紫日视图");
  await click("切换颜色");
  await shot("调色面板");
  await click("完成");
  await p.mouse.move(0, 0);
  await p.waitForTimeout(200);
  const lightDay = await palette();
  assert.equal(lightDay.accent, "#6241d7");
  assert.ok(lightDay.course);
  assert.equal(lightDay.focus[1], "none");
  await p.locator(".countdown").click();
  await p.locator("dialog").getByText("数据结构").first().waitFor();
  await click("关闭");
  await click("周视图");
  assert.equal(await p.locator(".featured strong").innerText(), "数据结构");
  await shot("浅紫周视图");
  assert.deepEqual(await palette(), lightDay);
  await click("下一周");
  assert.equal(await p.locator(".week-focus").count(), 0);
  await click("本周");
  await p.emulateMedia({ colorScheme: "dark" });
  await p.locator("[data-theme=dark]").waitFor();
  await shot("深色周视图");
  const darkWeek = await palette();
  assert.notEqual(darkWeek.accent, lightDay.accent);
  await click("日视图");
  await p.locator(".now-line").waitFor();
  await shot("深色日视图");
  assert.deepEqual(await palette(), darkWeek);
  await click("设置");
  await shot("D-设置");
  await click("深色");
  await click("关闭");
  await p.emulateMedia({ colorScheme: "light" });
  await p.context().setOffline(true);
  await p.reload();
  await p.locator(".now-line").waitFor();
  assert.equal(await p.evaluate((key) => localStorage.getItem(key), key), raw);
  await click("设置");
  await p.evaluate(() => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "shike-appearance") throw Error("unavailable");
      return orig.call(this, k, v);
    };
  });
  await click("浅色");
  await p.getByText("外观保存失败，仅本次生效").waitFor();
  await click("关闭");
  await p.clock.setFixedTime(new Date("2026-10-21T10:00:00+08:00"));
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await p.getByText("95 分钟后下课").waitFor();
  for (const [width, height] of [
    [320, 690],
    [360, 740],
    [820, 1180],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height });
    await shot("日" + width);
    const dayColors = await palette();
    await click("周视图");
    await shot("周" + width);
    assert.deepEqual(await palette(), dayColors);
    await click("日视图");
  }
  await p.clock.setFixedTime(new Date("2026-10-21T17:10:00+08:00"));
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await p.getByText("今天的课已结束").waitFor();
  await p.clock.setFixedTime(new Date("2026-10-22T00:00:00+08:00"));
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await p
    .locator(".date-strip .is-today[aria-pressed=true]")
    .getByText("周四")
    .waitFor();
  await p.setViewportSize({ width: 360, height: 740 });
  await p.clock.setFixedTime(new Date("2026-10-21T09:42:00+08:00"));
  const longName = "面向对象程序设计与软件工程实践课程";
  await p.evaluate(
    ({ raw, key, longName }) => {
      const data = JSON.parse(raw);
      const t = data.timetables[0];
      t.config.showWeekend = true;
      const original = t.courses.find((c) => c.id === "wed1");
      t.courses.push({ ...original, id: "conflict", name: longName });
      t.courses.push({
        ...original,
        id: "alternate",
        dayOfWeek: 7,
        weeks: [9],
        name: "单周实验",
      });
      localStorage.removeItem("shike-appearance");
      localStorage.setItem(key, JSON.stringify(data));
    },
    { raw, key, longName },
  );
  await p.reload();
  await p.locator(".date-strip button").last().click();
  await p.locator(".agenda-title").getByText("没有课程").waitFor();
  await p.locator(".switch").click();
  await p.locator(".day-card").getByText("单周实验").waitFor();
  await p.locator(".agenda-title").getByText("没有课程").waitFor();
  await p.locator(".date-strip button").first().click();
  assert.equal(await p.locator(".countdown").count(), 0);
  await p.locator(".date-strip .is-today").click();
  await p.locator(".day-card").filter({ hasText: longName }).click();
  await p.locator("dialog").getByText(longName).first().waitFor();
  await p.locator("dialog").getByText("数据结构").first().waitFor();
  await click("关闭");
  await click("周视图");
  assert.equal(await p.locator(".grid-head:not(.first)").count(), 7);
  await p.locator(".slot").getByText("冲突·2门").first().waitFor();
  await shot("周360-七天冲突");
  await p.locator(".blank").last().click();
  await p.locator("dialog").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS T44–48, T51–53 • 10 hues / 3 modes • shared day/week colors • 09:42/10:00/17:10/00:00 • light/dark/system/blocked storage • offline reload • 320/360/390/820/1440",
  );
} finally {
  await browser?.close();
  server.kill();
}
