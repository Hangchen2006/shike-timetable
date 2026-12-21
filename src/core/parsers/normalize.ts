import type { Fields } from '../draft'
import { normalize } from '../weeks'

export function day(value: string): Fields['dayOfWeek'] {
  const text = value
    .trim()
    .toLowerCase()
    .replace(/^(星期|周|礼拜)/, '')
    .replace('天', '日')
    .replace(/^([一二三四五六日])(?:\s+|[(（])[\s\S]*$/, '$1')
  if (!text) return undefined
  const n =
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].findIndex((d) => text.startsWith(d)) + 1 ||
    (text.length === 1 ? '一二三四五六日'.indexOf(text) + 1 : 0) ||
    Number(text)
  return Number.isInteger(n) && n >= 1 && n <= 7 ? (n as Fields['dayOfWeek']) : undefined
}
export function section(input: string) {
  // 仅剥离节次后附带的有效作息区间，单独的钟点不能作为节次。
  const text = normalize(input)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[节 (] ?(?:[01]?\d|2[0-3]):[0-5]\d ?- ?(?:[01]?\d|2[0-3]):[0-5]\d\)?$/, '')
    .replace(/\s|上午|下午|晚上|早上|第|节|课/g, '')
    .replace(/十([一二三四五六])?/g, (_, n) => '1' + (n ? '一二三四五六'.indexOf(n) + 1 : '0'))
    .replace(/([一二三四五六七八九])(?=[一二三四五六七八九])/g, '$1-')
    .replace(/[一二三四五六七八九]/g, (n) => String('一二三四五六七八九'.indexOf(n) + 1))
  if (/^\d{1,2}(?:,\d{1,2})+$/.test(text)) {
    const values = text.split(',').map(Number)
    // 一门课只能保存一个连续区间。跳节时留给预览校对，避免多排中间的课。
    if (!values.every((n, i) => n === values[0] + i)) return {}
    return { startSection: values[0], endSection: values.at(-1) }
  }
  const m = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(text)
  return m ? { startSection: +m[1], endSection: +(m[2] ?? m[1]) } : {}
}
const dayPattern =
  /(?:星期|礼拜)[一二三四五六日天1-7]|周[一二三四五六日天1-7](?=$|[\s,|:()第\d])|\b(?:Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)\b/i
const sectionPattern = /(?:第\s*)?\d{1,2}\s*(?:-\s*\d{1,2}\s*|(?:,\s*\d{1,2}\s*)+)?节/
// 每个周段各自携带单双周限定，不能只取第一段的括号。
const parity = /(?:\([单双]周?\)|[单双]周?)/.source
const weekSuffix = '(?:周(?:\\s*' + parity + ')?|' + parity + ')'
const weekList = /(?:第\s*)?\d{1,3}(?:\s*[-,]\s*\d{1,3})*/.source
const nextRange = /\s*,\s*第?\d{1,3}(?:\s*-\s*\d{1,3})?/.source
const numberedWeeks = new RegExp(
  weekList + '\\s*' + weekSuffix + '(?:' + nextRange + '(?:\\s*' + weekSuffix + ')?(?![\\d-]|\\s*节))*',
)
const wholeWeeks = /(?:^|[\s:|,])([每单双全]周)(?=$|[\s|,])/
const hasWeek = (text: string) => numberedWeeks.test(text) || wholeWeeks.test(text)
const locationLabel =
  /(?:上课地点|上课教室|地点|教室|场地|校区)\s*[:：]\s*([^,;\n|]*?)(?=\s*(?:(?:任课)?教师|老师|周次|节次|星期|周[一二三四五六日天])|\s+\d+[-,]\d+周|[,;\n|]|$)/
const teacherLabel = /(?:任课教师|授课教师|教师|老师)\s*[:：]\s*([^\s,;|:]+)/

export function block(raw: string, inherit: Partial<Fields> = {}): Fields {
  let text = normalize(raw)
    .replace(/[\[\]{}【】]/g, ' ')
    .trim()
  const take = (pattern: RegExp) => {
    const m = pattern.exec(text)
    if (!m) return ''
    text = text.replace(m[0], ' ')
    return (m[1] || m[0]).trim()
  }
  let teacher = take(teacherLabel)
  // 网格的星期由表头决定。只清理明确的时间前缀，保留正文中的周姓名字。
  if (inherit.dayOfWeek) {
    take(/(?:星期|礼拜|周)[一二三四五六日天1-7](?=[ \t]*第?\d+(?:[-,]\d+)*节)/)
  }
  const dayOfWeek = inherit.dayOfWeek ?? day(take(dayPattern))
  const period = take(sectionPattern)
  const weeksRaw = take(numberedWeeks) || take(wholeWeeks)
  const times = period ? section(period) : inherit
  let location = take(locationLabel)
  text = text
    .replace(/(?:课程名称|课程名|课程|上课时间|时间|星期|节次|上课周次|周次|学时)\s*:/g, ' ')
    .replace(/(?:必修|选修|考查|考试)课?(?=\s|$)/g, ' ')
    .replace(/\(\s*\)|[|,◆]/g, ' ')
    .trim()
  const parts = text.split(/\s+/).filter(Boolean)
  if (!location && parts.length > 1) {
    const i = parts.findIndex(
      (p, i) => i > 0 && /楼|教室|馆|操场|实验室|机房|校区|教\d|[A-Z]?-?\d{2,}/i.test(p),
    )
    if (i > 0) {
      location = parts.splice(i, 1)[0]
      if (parts[i] && /^[A-Z]?-?\d{2,}/i.test(parts[i])) location += ' ' + parts.splice(i, 1)[0]
    }
  }
  if (!teacher && parts.length > 1 && /^[\u4e00-\u9fa5]{2,5}$/.test(parts.at(-1)!)) teacher = parts.pop()!
  return {
    name: parts.join(' '),
    dayOfWeek,
    startSection: times.startSection,
    endSection: times.endSection,
    weeksRaw,
    teacher,
    location,
  }
}

// 正方复制的文本可能用菱形隔开同一门课的字段，也可能隔开两门完整课程。
function splitDiamonds(group: string) {
  const parts = group.split('◇')
  if (parts.length === 1) return parts
  const chunks: string[] = []
  let current = parts[0]
  for (let i = 1; i < parts.length; i++) {
    if (hasWeek(normalize(parts[i - 1])) && hasWeek(normalize(parts[i]))) {
      chunks.push(current)
      current = parts[i]
    } else current += ' ' + parts[i]
  }
  return [...chunks, current]
}

export function blocks(input: string, grid = false) {
  const result: string[] = []
  for (const group of input.split(/\n\s*\n|[-─]{3,}|\n\s*◇\s*\n/).flatMap(splitDiamonds)) {
    const lines = group
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    let current: string[] = []
    let hasDay = false,
      hasWeeks = false
    for (const [i, line] of lines.entries()) {
      const next = normalize(line)
      const hasWeekday = !grid && dayPattern.test(next)
      const hasWeekRange = hasWeek(next)
      const repeated = (hasDay && hasWeekday) || (hasWeeks && hasWeekRange)
      if (current.length && repeated) {
        const title = current.at(-1)!
        const carry =
          current.length > 1 &&
          !dayPattern.test(title) &&
          !hasWeek(title) &&
          !/教师|老师|楼|馆|教室|\d/.test(title) &&
          /^(星期|周|礼拜|第|\d|时间|上课时间)/.test(next)
        if (carry) current.pop()
        result.push(current.join('\n'))
        current = carry ? [title] : []
        hasDay = hasWeeks = false
      }
      current.push(line)
      hasDay ||= hasWeekday
      hasWeeks ||= hasWeekRange
      const continuation = normalize(lines[i + 1] || '')
      const metadata = /^(?:授课|任课|上课)?(?:教师|老师|教室|场地|地点|周次|节次|时间)\s*:/.test(
        continuation,
      )
      if (hasWeekday && hasWeekRange && !metadata && !/^(周|星期|礼拜)/.test(next)) {
        result.push(current.join('\n'))
        current = []
        hasDay = hasWeeks = false
      }
    }
    if (current.length) result.push(current.join('\n'))
  }
  return result.filter(Boolean)
}
