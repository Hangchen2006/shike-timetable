import { useLayoutEffect, useState } from 'react'
import { setStatusBar } from './nativeHooks'
import { defaultCourseTheme, readCourseTheme, themeColors, type CourseTheme } from '../core/courseTheme'

export const themes = { system: '跟随系统', light: '浅色', dark: '深色' }
export type Theme = keyof typeof themes
const key = 'shike-appearance'
const colorKey = 'shike-course-theme'
function localColors() {
  try {
    return readCourseTheme(localStorage.getItem(colorKey))
  } catch {
    return defaultCourseTheme
  }
}
function savedTheme(): Theme {
  try {
    const value = localStorage.getItem(key)
    if (value === 'light' || value === 'dark') return value
  } catch {
    /* Browser storage may be unavailable. */
  }
  return 'system'
}

export function useAppearance() {
  const [theme, setTheme] = useState(savedTheme)
  const [courseTheme, setCourseTheme] = useState(localColors)
  const [colorTemporary, setColorTemporary] = useState(false)
  function paint(value: CourseTheme) {
    setCourseTheme(value)
    try {
      localStorage.setItem(colorKey, JSON.stringify(value))
      setColorTemporary(false)
    } catch {
      setColorTemporary(true)
    }
  }
  const [temporary, setTemporary] = useState(false)
  const [prefersDark, setPrefersDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const dark = theme === 'dark' || (theme === 'system' && prefersDark)
  useLayoutEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)')
    const refresh = () => setPrefersDark(query.matches)
    query.addEventListener('change', refresh)
    return () => query.removeEventListener('change', refresh)
  }, [])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111415' : '#ffffff')
    setStatusBar(dark)
  }, [dark])
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.treatment = courseTheme.treatment
    for (const [name, value] of Object.entries(themeColors(courseTheme.hue, dark))) {
      root.style.setProperty(name, value)
    }
  }, [courseTheme, dark])
  function change(value: Theme) {
    setTheme(value)
    try {
      localStorage.setItem(key, value)
      setTemporary(false)
    } catch {
      setTemporary(true)
    }
  }
  return { theme, change, dark, temporary, courseTheme, paint, colorTemporary }
}
