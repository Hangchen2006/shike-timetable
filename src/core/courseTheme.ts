import type { CSSProperties } from 'react'
import { autoColor } from './colors'

export const hues = {
  lime: ['青柠', '#bef86b', '#161f0d', '#386918'],
  mint: ['薄荷', '#55e9b3', '#083528', '#006845'],
  aqua: ['冰川', '#62dcfa', '#082a3a', '#00667e'],
  blue: ['晴蓝', '#1664ea', '#ffffff', '#115cdc'],
  purple: ['鸢尾紫', '#6848e6', '#ffffff', '#6241d7'],
  gold: ['柠檬', '#ffe56d', '#34260c', '#766000'],
  orange: ['橘子', '#ffac59', '#3b1b04', '#964200'],
  coral: ['珊瑚', '#ff7668', '#39100c', '#ae281d'],
  rose: ['蜜桃', '#ff94c1', '#3e0a25', '#a9175e'],
  lilac: ['香芋', '#c5a4ff', '#2b124d', '#723bbe'],
} as const

export const treatments = { bright: '高亮', soft: '浅色', multi: '多彩' }
export type Hue = keyof typeof hues
export type Treatment = keyof typeof treatments
export type CourseTheme = { hue: Hue; treatment: Treatment }
export const defaultCourseTheme: CourseTheme = { hue: 'purple', treatment: 'soft' }

export function readCourseTheme(raw: string | null): CourseTheme {
  if (!raw) return defaultCourseTheme
  try {
    const parsed = JSON.parse(raw)
    if (
      typeof parsed?.hue === 'string' &&
      Object.hasOwn(hues, parsed.hue) &&
      typeof parsed.treatment === 'string' &&
      Object.hasOwn(treatments, parsed.treatment)
    ) {
      return { hue: parsed.hue, treatment: parsed.treatment }
    }
  } catch {
    /* Ignore corrupt local preferences. */
  }
  return defaultCourseTheme
}

// Mix once per palette change so older WebViews can use the same solid colors.
function mix(a: string, b: string, ratio: number) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) => {
        const x = parseInt(a.slice(i, i + 2), 16)
        const y = parseInt(b.slice(i, i + 2), 16)
        return Math.round(x * ratio + y * (1 - ratio))
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}

export function themeColors(hue: Hue, dark: boolean) {
  const [, tone, onTone, text] = hues[hue]
  const main = dark ? mix(tone, '#ffffff', 0.53) : text
  return {
    '--tone': tone,
    '--on-tone': onTone,
    '--main': main,
    '--soft-bg': mix(tone, dark ? '#111415' : '#ffffff', dark ? 0.17 : 0.19),
    '--soft-ink': dark ? mix(tone, '#ffffff', 0.39) : mix(text, '#000000', 0.81),
    '--wash': mix(tone, dark ? '#111415' : '#ffffff', 0.12),
    '--hover-ink': dark ? main : mix(text, '#000000', 0.85),
  }
}

export function courseStyle(course: { color?: string; name: string }) {
  const hue =
    course.color && Object.hasOwn(hues, course.color) ? (course.color as Hue) : autoColor(course.name)
  const [, bg, fg] = hues[hue === 'gray' ? 'purple' : hue]
  return { '--course-bg': bg, '--course-text': fg } as CSSProperties
}
