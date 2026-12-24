import { describe, it, expect } from 'vitest'
import {
  hues,
  themeColors,
  readCourseTheme,
  defaultCourseTheme,
  courseStyle,
  type Hue,
} from '../src/core/courseTheme'

const luma = (hex: string) =>
  hex
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
    .reduce((v, c, i) => v + c * [0.2126, 0.7152, 0.0722][i], 0)
function contrast(a: string, b: string) {
  const x = luma(a),
    y = luma(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

describe('course colors', () => {
  it('validates device-only settings', () => {
    for (const raw of [
      null,
      'null',
      '[]',
      '{',
      '{}',
      '{"hue":"toString","treatment":"soft"}',
      '{"hue":"lime","treatment":"bad"}',
    ]) {
      expect(readCourseTheme(raw)).toEqual(defaultCourseTheme)
    }
    const choice = { hue: 'blue', treatment: 'multi' }
    expect(readCourseTheme(JSON.stringify(choice))).toEqual(choice)
    expect(courseStyle({ name: '大学英语', color: 'mint' })).toEqual({
      '--course-bg': hues.mint[1],
      '--course-text': hues.mint[2],
    })
  })
  for (const hue of Object.keys(hues) as Hue[]) {
    it(hue + ' stays legible in both system themes', () => {
      for (const dark of [false, true]) {
        const s = themeColors(hue, dark)
        for (const [bg, fg] of [
          [s['--tone'], s['--on-tone']],
          [s['--soft-bg'], s['--soft-ink']],
          [s['--wash'], s['--main']],
          [dark ? '#111415' : '#ffffff', s['--main']],
        ]) {
          expect(contrast(bg, fg), bg + '/' + fg).toBeGreaterThanOrEqual(4.5)
        }
      }
    })
  }
})
