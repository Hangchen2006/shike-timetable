import { describe, expect, it } from 'vitest'
import { formatWeeks, monday, parseWeeks, weekNumber } from '../src/core/weeks'
import { conflicts, slots } from '../src/core/conflicts'
import { sample, store } from '../src/core/sampleData'
import { backupKey, decode, key, load, save } from '../src/core/storage'

describe('周次与日期', () => {
  it('连续、离散、混合、单双周及反向压缩', () => {
    expect(parseWeeks('第1～8周（单），10至12周、15周')).toEqual([1, 3, 5, 7, 10, 11, 12, 15])
    expect(parseWeeks('双周', 7)).toEqual([2, 4, 6])
    expect(parseWeeks('第4周')).toEqual([4])
    expect(formatWeeks([1, 3, 5, 7])).toBe('1-7周(单)')
    expect(formatWeeks([1, 2, 3, 4, 6])).toBe('1-4,6周')
    for (const raw of ['3,5,9周', '1-15单', '2-16周(双)', '1-8周(单),10-16周', '1-20周']) {
      const list = parseWeeks(raw)
      expect(list.length).toBeGreaterThan(0)
      expect(parseWeeks(formatWeeks(list))).toEqual(list)
    }
    for (const raw of ['', '0-99周', '3-1', '31', '不好', '2-4,99']) expect(parseWeeks(raw)).toEqual([])
    expect(monday('2026-09-13')).toBe('2026-09-07')
    expect(weekNumber('2026-09-07', '2026-09-21')).toBe(3)
  })
  it('单双周错开与部分冲突', () => {
    const a = { ...sample().courses[0], weeks: [1, 3] }
    const b = { ...a, id: 'b', weeks: [2] }
    const c = { ...a, id: 'c', startSection: 2, endSection: 4 }
    expect(conflicts([a, b, c]).pairs).toBe(1)
    expect(slots([a, b, c], 1, 1, true)[0]).toMatchObject({ end: 4, clash: 2, courses: [a, c, b] })
    expect(slots([a, b, c], 1, 2)[0].courses).toEqual([b])
  })
  it('存储校验与异常备份', () => {
    const data = store([sample()])
    save(data)
    expect(load().data).toEqual(data)
    data.timetables[0].courses[0].weeks = [0]
    expect(() => decode(JSON.stringify(data))).toThrow()
    for (const raw of ['{', '{"schemaVersion":2}']) {
      localStorage.setItem(key, raw)
      expect(load().problem).toContain('损坏')
      expect(localStorage.getItem(backupKey)).toBe(raw)
      expect(localStorage.getItem(key)).toBe(raw)
    }
  })
})
