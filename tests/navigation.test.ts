import { describe, expect, it } from 'vitest'
import { buildWeekOverview, resolveSwipe, stepDay, stepWeek } from '../src/core/navigation'

describe('stepDay 日视图跨日与跨周导航', () => {
  it('7 天模式支持周内步进与跨周无缝衔接', () => {
    expect(stepDay(1, 3, 1, 20, 7)).toEqual({ week: 1, day: 4, changed: true })
    expect(stepDay(1, 3, -1, 20, 7)).toEqual({ week: 1, day: 2, changed: true })
    expect(stepDay(1, 7, 1, 20, 7)).toEqual({ week: 2, day: 1, changed: true })
    expect(stepDay(2, 1, -1, 20, 7)).toEqual({ week: 1, day: 7, changed: true })
  })

  it('5 天隐藏周末模式周五跨入下周周一、周一跨回上周周五', () => {
    expect(stepDay(1, 5, 1, 20, 5)).toEqual({ week: 2, day: 1, changed: true })
    expect(stepDay(2, 1, -1, 20, 5)).toEqual({ week: 1, day: 5, changed: true })
    // 模拟今天周六（selected=6）但隐藏周末（numDays=5）时自动钳位后步进不卡顿
    expect(stepDay(2, 6, -1, 20, 5)).toEqual({ week: 2, day: 4, changed: true })
    expect(stepDay(2, 7, 1, 20, 5)).toEqual({ week: 3, day: 1, changed: true })
  })

  it('学期首尾边界拦截不越界并支持单周学期', () => {
    expect(stepDay(1, 1, -1, 20, 7)).toEqual({ week: 1, day: 1, changed: false, boundary: 'start' })
    expect(stepDay(20, 7, 1, 20, 7)).toEqual({ week: 20, day: 7, changed: false, boundary: 'end' })
    expect(stepDay(20, 5, 1, 20, 5)).toEqual({ week: 20, day: 5, changed: false, boundary: 'end' })
    expect(stepDay(1, 1, -1, 1, 5)).toEqual({ week: 1, day: 1, changed: false, boundary: 'start' })
    expect(stepDay(1, 5, 1, 1, 5)).toEqual({ week: 1, day: 5, changed: false, boundary: 'end' })
    expect(stepDay(1, 1, 1, 1, 5)).toEqual({ week: 1, day: 2, changed: true })
  })
})

describe('stepWeek 周视图切换与边界钳位', () => {
  it('正常翻页与首尾阻断（含 totalWeeks=1 与 30）', () => {
    expect(stepWeek(1, 1, 20)).toEqual({ week: 2, changed: true })
    expect(stepWeek(20, -1, 20)).toEqual({ week: 19, changed: true })
    expect(stepWeek(1, -1, 20)).toEqual({ week: 1, changed: false, boundary: 'start' })
    expect(stepWeek(20, 1, 20)).toEqual({ week: 20, changed: false, boundary: 'end' })
    expect(stepWeek(1, -1, 1)).toEqual({ week: 1, changed: false, boundary: 'start' })
    expect(stepWeek(1, 1, 1)).toEqual({ week: 1, changed: false, boundary: 'end' })
    expect(stepWeek(29, 1, 30)).toEqual({ week: 30, changed: true })
    expect(stepWeek(30, 1, 30)).toEqual({ week: 30, changed: false, boundary: 'end' })
  })
})

describe('resolveSwipe 滑动阈值与快滑判定', () => {
  it('向左滑返回 1、向右滑返回 -1，短慢滑动回弹返回 0', () => {
    expect(resolveSwipe(0, 100, 390)).toBe(0)
    expect(resolveSwipe(-20, 400, 390)).toBe(0)
    expect(resolveSwipe(40, 400, 390)).toBe(0)
    expect(resolveSwipe(-72, 420, 390)).toBe(1)
    expect(resolveSwipe(72, 420, 390)).toBe(-1)
    // 宽屏阈值上限 88px
    expect(resolveSwipe(-87, 450, 1440)).toBe(0)
    expect(resolveSwipe(-89, 450, 1440)).toBe(1)
    // 快滑（Flick）判定：>=28px 且速度 >=0.35 px/ms 且 duration <260ms
    expect(resolveSwipe(-32, 70, 390)).toBe(1)
    expect(resolveSwipe(35, 80, 1440)).toBe(-1)
    expect(resolveSwipe(-27, 40, 390)).toBe(0)
  })
})

describe('buildWeekOverview 选周概览数据计算', () => {
  it('正确计算 5/7 天区间、本周标记、课程计数与极端周数', () => {
    const items7 = buildWeekOverview(
      { startDate: '2026-09-07', totalWeeks: 20, showWeekend: true },
      [{ weeks: [1, 2, 16] }, { weeks: [1, 3, 25] }],
      2,
    )
    expect(items7).toHaveLength(20)
    expect(items7[0]).toEqual({
      week: 1,
      startDate: '2026-09-07',
      endDate: '2026-09-13',
      mondayLabel: '09/07',
      rangeLabel: '09/07 – 09/13',
      isCurrent: false,
      courseCount: 2,
    })
    expect(items7[1].isCurrent).toBe(true)
    expect(items7[1].courseCount).toBe(1)
    expect(items7[3].courseCount).toBe(0)

    const items5 = buildWeekOverview(
      { startDate: '2026-09-07', totalWeeks: 1, showWeekend: false },
      [{ weeks: [1] }],
      1,
    )
    expect(items5).toHaveLength(1)
    expect(items5[0].rangeLabel).toBe('09/07 – 09/11')
    expect(items5[0].isCurrent).toBe(true)
    expect(items5[0].courseCount).toBe(1)

    const items30 = buildWeekOverview(
      { startDate: '2026-09-07', totalWeeks: 30, showWeekend: true },
      [],
      0,
    )
    expect(items30).toHaveLength(30)
    expect(items30.every((w) => !w.isCurrent && w.courseCount === 0)).toBe(true)
  })
})
