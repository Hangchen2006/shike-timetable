export const palette = {
  blue: ['#e2edff', '#244e94', '#5889ef'],
  mint: ['#d9f4eb', '#10644f', '#36b491'],
  orange: ['#ffecd7', '#8e4915', '#f09b4a'],
  purple: ['#eee6ff', '#604194', '#9972dc'],
  rose: ['#fce2ec', '#953856', '#e47199'],
  aqua: ['#d8f2fa', '#16617d', '#32aaca'],
  lime: ['#ebf3d7', '#496628', '#92b649'],
  gold: ['#fff3cb', '#835d12', '#eab838'],
  gray: ['#eff1f5', '#636e80', '#b2bbcb'],
}
export const colors = Object.keys(palette).slice(0, -1) as (keyof typeof palette)[]
export function autoColor(name: string) {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return colors[h % colors.length]
}
export function ink(course: { color?: string; name: string }, dim = false) {
  return palette[dim ? 'gray' : (course.color as keyof typeof palette) || autoColor(course.name)]
}
