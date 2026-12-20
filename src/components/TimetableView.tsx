import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  MapPin,
  UserRound,
  Plus,
  Check,
  CalendarCheck2,
  Clock3,
  CalendarDays,
  Rows3,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CourseItem, Timetable } from '../types/schedule'
import { dateLabel, days, shiftDate, today, weekday, weekNumber } from '../core/weeks'
import { slots } from '../core/conflicts'
import { ink } from '../core/colors'
import { numbers } from './Modal'

type ViewProps = {
  table: Timetable
  week: number
  setWeek: (v: number) => void
  date: string
  selected: number
  select: (day: number) => void
  details: (courses: CourseItem[]) => void
  add: (day: number, section?: number) => void
  toggle: () => void
}
export function TimetableView({
  table,
  week,
  setWeek,
  date,
  details,
  add,
  toggle,
  selected,
  select,
}: ViewProps) {
  const { config: cfg, courses } = table
  const [mode, setMode] = useState(() => {
    try {
      return (
        localStorage.getItem('shike-view') || (matchMedia('(max-width:767px)').matches ? 'day' : 'week')
      )
    } catch {
      return 'week'
    }
  })
  function choose(v: string) {
    setMode(v)
    try {
      localStorage.setItem('shike-view', v)
    } catch {
      /* ephemeral view */
    }
  }
  const current = weekNumber(cfg.startDate, date)
  const numDays = cfg.showWeekend ? 7 : 5
  const cols = numbers(numDays)
  const activeDay = Math.min(selected, numDays)
  const start = shiftDate(cfg.startDate, 7 * (week - 1))
  const at = (d: number) => shiftDate(start, d - 1)
  const gotoToday = () => {
    setWeek(current >= 1 && current <= cfg.totalWeeks ? current : 1)
    select(weekday(date))
  }
  const list = (d: number) => slots(courses, d, week, cfg.showNonCurrentWeek)
  const empty = !cols.some((d) => list(d).length)
  const dayView = mode === 'day'
  const heading = (d: number) => (
    <>
      <span>{days[d - 1]}</span>
      <small>{dateLabel(at(d))}</small>
    </>
  )
  return (
    <main className="schedule">
      <div className="tools">
        <div className="week-tools">
          <div className="step">
            <button
              className="icon"
              aria-label="上一周"
              disabled={week === 1}
              onClick={() => setWeek(week - 1)}
            >
              <ChevronLeft />
            </button>
            <label className="week-select">
              第 {week} 周 <ChevronDown size={16} />
              <select aria-label="选择周次" value={week} onChange={(e) => setWeek(+e.target.value)}>
                {numbers(cfg.totalWeeks).map((w) => (
                  <option key={w} value={w}>
                    第 {w} 周{current === w ? '（本周）' : ''}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="icon"
              aria-label="下一周"
              disabled={week === cfg.totalWeeks}
              onClick={() => setWeek(week + 1)}
            >
              <ChevronRight />
            </button>
          </div>
          <button className="outline today" onClick={gotoToday}>
            本周
          </button>
          <span className="range">
            {start.slice(0, 4)}年 {dateLabel(start)} – {dateLabel(at(numDays))}
          </span>
        </div>
        <div className="view-options">
          <label className="switch">
            <input
              aria-label="显示非本周课程"
              type="checkbox"
              checked={cfg.showNonCurrentWeek}
              onChange={toggle}
            />
            <i>
              <Check size={12} />
            </i>
            显示非本周课程
          </label>
          <div className="tabs small">
            <button aria-pressed={!dayView} onClick={() => choose('week')}>
              <CalendarDays />
              周视图
            </button>
            <button aria-pressed={dayView} onClick={() => choose('day')}>
              <Rows3 />
              日视图
            </button>
          </div>
        </div>
      </div>
      {(current < 1 || current > cfg.totalWeeks) && (
        <p className="hint">今天在学期范围外，可在设置中修改开学日期。</p>
      )}
      {dayView ? (
        <div className="day-panel">
          <div className="date-strip">
            {cols.map((d) => (
              <button
                key={d}
                className={at(d) === date ? 'is-today' : ''}
                aria-pressed={d === activeDay}
                onClick={() => select(d)}
              >
                {heading(d)}
              </button>
            ))}
          </div>
          {list(activeDay).flatMap((group) =>
            group.courses.map((c) => {
              const [bg, color, accent] = ink(c, !c.weeks.includes(week))
              return (
                <div key={c.id} className="day-row">
                  <div>
                    <b>{cfg.sectionTimes[c.startSection - 1].startTime}</b>
                    <small>{cfg.sectionTimes[c.endSection - 1].endTime}</small>
                  </div>
                  <button
                    className="day-card"
                    style={{ background: bg, color, borderColor: accent }}
                    onClick={() => details(group.courses)}
                  >
                    <strong>
                      {c.name} {!c.weeks.includes(week) && ' · 非本周'}
                    </strong>
                    <span>
                      <Clock3 />
                      {c.startSection}–{c.endSection} 节
                    </span>
                    {c.location && (
                      <span>
                        <MapPin />
                        {c.location}
                      </span>
                    )}
                    {c.teacher && (
                      <span>
                        <UserRound />
                        {c.teacher}
                      </span>
                    )}
                    {group.conflictIds.has(c.id) && <em>冲突·{group.clash}门</em>}
                  </button>
                </div>
              )
            }),
          )}
          {!list(activeDay).length && <FreeDay add={() => add(activeDay)} label="当天没有安排课程" />}
        </div>
      ) : (
        <>
          {empty && <FreeDay add={() => add(activeDay)} label="这一周没有安排课程" />}
          <div
            className="week-grid"
            style={{ gridTemplateColumns: 'var(--rail) repeat(' + numDays + ',minmax(0,1fr))' }}
          >
            <div className="grid-head first">
              <Clock3 />
            </div>
            {cols.map((d) => (
              <div key={d} className={'grid-head ' + (date === at(d) ? 'is-today' : '')}>
                {heading(d)}
              </div>
            ))}
            {cfg.sectionTimes.map((t) => (
              <div key={t.section} className="time" style={{ gridColumn: 1, gridRow: t.section + 1 }}>
                <b>{t.section}</b>
                <small>
                  {t.startTime}
                  <br />
                  {t.endTime}
                </small>
              </div>
            ))}
            {cols.map((d) => (
              <DayColumn
                key={d}
                {...{ d, week, add, details }}
                groups={list(d)}
                current={date === at(d)}
                count={cfg.maxSections}
              />
            ))}
          </div>
        </>
      )}
    </main>
  )
}

function FreeDay({ add, label }: { add: () => void; label: string }) {
  return (
    <div className="free">
      <CalendarCheck2 />
      {label}
      <button className="link" onClick={add}>
        <Plus />
        添加课程
      </button>
    </div>
  )
}
function DayColumn({
  d,
  week,
  add,
  details,
  groups,
  current,
  count,
}: Pick<ViewProps, 'week' | 'add' | 'details'> & {
  d: number
  groups: ReturnType<typeof slots>
  current: boolean
  count: number
}) {
  return (
    <>
      {numbers(count)
        .filter((n) => !groups.some((g) => n >= g.start && n <= g.end))
        .map((n) => (
          <button
            className={'blank ' + (current ? 'highlight' : '')}
            key={n}
            aria-label={days[d - 1] + '第' + n + '节添加课程'}
            style={{ gridColumn: d + 1, gridRow: n + 1 }}
            onClick={() => add(d, n)}
          >
            <Plus />
          </button>
        ))}
      {groups.map((g) => (
        <button
          key={'slot' + g.start}
          className="slot"
          style={{ gridColumn: d + 1, gridRow: g.start + 1 + ' / span ' + (g.end - g.start + 1) }}
          onClick={() => details(g.courses)}
        >
          {g.clash > 0 && <em>冲突·{g.clash}门</em>}
          {g.courses.map((c) => {
            const dim = !c.weeks.includes(week)
            const [bg, color, accent] = ink(c, dim)
            return (
              <span
                key={c.id}
                className={'course ' + (dim ? 'dim' : '')}
                style={{ background: bg, color, borderColor: accent }}
              >
                <strong>{c.name}</strong>
                {g.courses.length > 1 && (
                  <small style={{ color }}>
                    {c.startSection}–{c.endSection} 节
                  </small>
                )}
                {c.location && (
                  <span>
                    <MapPin />
                    {c.location}
                  </span>
                )}
                {c.teacher && (
                  <span className="teacher">
                    <UserRound />
                    {c.teacher}
                  </span>
                )}
                {dim && <small>非本周</small>}
              </span>
            )
          })}
        </button>
      ))}
    </>
  )
}

export function useDate() {
  const [date, setDate] = useState(today())
  useEffect(() => {
    const timer = setInterval(() => setDate(today()), 30000)
    return () => clearInterval(timer)
  }, [])
  return date
}
