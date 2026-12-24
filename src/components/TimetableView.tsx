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
  AlarmClock,
} from 'lucide-react'
import { useEffect, useImperativeHandle, useState, type Ref } from 'react'
import type { CourseItem, Timetable } from '../types/schedule'
import { dateLabel, days, shiftDate, weekday, weekNumber } from '../core/weeks'
import { slots } from '../core/conflicts'
import { DayAgenda } from './DayAgenda'
import { agenda, durationText } from '../core/agenda'
import { courseStyle } from '../core/courseTheme'
import { stepDay, stepWeek, type BoundaryEdge } from '../core/navigation'
import { useSwipe } from '../platform/useSwipe'
import { WeekPickerSheet } from './WeekPickerSheet'
import { numbers } from './Modal'

type ViewProps = {
  ref?: Ref<{ back: () => boolean }>
  clock: Date
  dayView: boolean
  table: Timetable
  week: number
  setWeek: (v: number) => void
  date: string
  selected: number
  select: (day: number) => void
  details: (courses: CourseItem[]) => void
  add: (day: number, section?: number) => void
  toggle: () => void
  notify?: (message: string) => void
}
export function TimetableView({
  ref,
  table,
  clock,
  dayView,
  week,
  setWeek,
  date,
  details,
  add,
  toggle,
  selected,
  select,
  notify,
}: ViewProps) {
  const { config: cfg, courses } = table
  const [pickerOpen, setPickerOpen] = useState(false)
  useImperativeHandle(ref, () => ({
    back: () => {
      if (!pickerOpen) return false
      setPickerOpen(false)
      return true
    },
  }))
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
  const onStepWeek = (delta: -1 | 1) => {
    const next = stepWeek(week, delta, cfg.totalWeeks)
    if (next.changed) setWeek(next.week)
  }
  const onStepDay = (delta: -1 | 1) => {
    const next = stepDay(week, activeDay, delta, cfg.totalWeeks, numDays)
    if (next.changed) {
      if (next.week !== week) setWeek(next.week)
      select(next.day)
    }
  }
  const onWeekBoundary = (edge: BoundaryEdge) => {
    notify?.(edge === 'start' ? '已是第 1 周' : '已是最后一周')
  }
  const onDayBoundary = (edge: BoundaryEdge) => {
    notify?.(edge === 'start' ? '已是本学期第一天' : '已是本学期最后一天')
  }
  const canPrevWeek = week > 1
  const canNextWeek = week < cfg.totalWeeks
  const canPrevDay = activeDay > 1 || canPrevWeek
  const canNextDay = activeDay < numDays || canNextWeek
  const weekSwipe = useSwipe({
    disabled: pickerOpen || dayView,
    canPrev: canPrevWeek,
    canNext: canNextWeek,
    onPrev: () => onStepWeek(-1),
    onNext: () => onStepWeek(1),
    onBoundary: onWeekBoundary,
    enableWheel: true,
  })
  const list = (d: number) => slots(courses, d, week, cfg.showNonCurrentWeek)
  const empty = !cols.some((d) => list(d).length)
  const minute = clock.getHours() * 60 + clock.getMinutes()
  const target = dayView ? activeDay : weekday(date)
  const isToday = target <= numDays && at(target) === date
  const atToday =
    current >= 1 &&
    current <= cfg.totalWeeks &&
    week === current &&
    (!dayView || at(activeDay) === date || weekday(date) > numDays)
  const plan = agenda(
    dayView || isToday ? list(target) : [],
    cfg.sectionTimes,
    week,
    isToday ? minute : undefined,
  )
  const { focus } = plan
  const highlight = focus && { id: focus.course.id, label: plan.current ? '上课中' : '下一节' }
  const heading = (d: number) => (
    <>
      <span>{days[d - 1]}</span>
      <small>
        <span>{at(d).slice(5, 8).replace('-', '/')}</span>
        {at(d).slice(8)}
      </small>
    </>
  )
  return (
    <main className={dayView ? 'schedule day-view' : 'schedule week-view'}>
      <div className="tools">
        <div className="week-tools">
          <strong className="month">{Number(at(dayView ? activeDay : 1).slice(5, 7))}月</strong>
          <div className="step">
            <button
              className="icon"
              aria-label="上一周"
              disabled={!canPrevWeek}
              onClick={() => onStepWeek(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              type="button"
              className="week-select"
              aria-label="选择周次"
              aria-haspopup="dialog"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen(true)}
            >
              <span>第 {week} 周</span>
              <ChevronDown size={15} />
            </button>
            <button
              className="icon"
              aria-label="下一周"
              disabled={!canNextWeek}
              onClick={() => onStepWeek(1)}
            >
              <ChevronRight />
            </button>
          </div>
          <button className="today" onClick={gotoToday}>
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
        </div>
      </div>
      {(current < 1 || current > cfg.totalWeeks) && (
        <p className="hint">今天在学期范围外，可在设置中修改开学日期。</p>
      )}
      {dayView ? (
        <DayAgenda
          {...{
            plan,
            cols,
            activeDay,
            select,
            at,
            date,
            details,
            clock,
            canPrevDay,
            canNextDay,
            onStepDay,
            canPrevWeek,
            canNextWeek,
            onStepWeek,
            onDayBoundary,
            onWeekBoundary,
          }}
          swipeDisabled={pickerOpen}
        >
          {!plan.entries.length && <FreeDay add={() => add(activeDay)} label="当天没有安排课程" />}
        </DayAgenda>
      ) : (
        <div className="swipe-wrap">
          <div
            ref={weekSwipe.stageRef}
            className="week-swipe-stage swipe-stage"
            data-dragging={weekSwipe.dragging ? 'true' : undefined}
            style={weekSwipe.style}
            {...weekSwipe.bind}
          >
            {focus && (
              <button className="week-focus" onClick={() => details(focus.group.courses)}>
                <AlarmClock />
                <span>{plan.current ? '正在上课' : durationText(plan.remaining) + '后'}</span>
                <strong>{focus.course.name}</strong>
                <span>{focus.course.location}</span>
                <ChevronRight />
              </button>
            )}
            {empty && <FreeDay add={() => add(activeDay)} label="这一周没有安排课程" />}
            <div
              className={numDays === 5 ? 'week-grid five' : 'week-grid'}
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
                    <span>{t.endTime}</span>
                  </small>
                </div>
              ))}
              {cols.map((d) => (
                <DayColumn
                  key={d}
                  {...{ d, week, add, details, highlight }}
                  groups={list(d)}
                  current={date === at(d)}
                  count={cfg.maxSections}
                />
              ))}
            </div>
          </div>
        </div>
      )}
      {pickerOpen && (
        <WeekPickerSheet
          cfg={cfg}
          courses={courses}
          week={week}
          current={current}
          atToday={atToday}
          onSelect={setWeek}
          onToday={gotoToday}
          close={() => setPickerOpen(false)}
        />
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
  highlight,
  current,
  count,
}: Pick<ViewProps, 'week' | 'add' | 'details'> & {
  d: number
  highlight?: { id: string; label: string }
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
            const featured = c.id === highlight?.id
            return (
              <span
                key={c.id}
                className={'course ' + (dim ? 'dim' : featured ? 'featured' : '')}
                style={courseStyle(c)}
              >
                <strong>{c.name}</strong>
                {g.courses.length > 1 && (
                  <small>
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
                {featured && <small className="class-state">{highlight.label}</small>}
              </span>
            )
          })}
        </button>
      ))}
    </>
  )
}

export function useView() {
  const [mode, setMode] = useState(() => {
    try {
      return localStorage.getItem('shike-view') || (matchMedia('(max-width:767px)').matches ? 'day' : 'week')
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

  return { dayView: mode === 'day', choose }
}

export function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer: number
    function refresh() {
      clearTimeout(timer)
      const time = new Date()
      setNow(time)
      timer = window.setTimeout(refresh, 60000 - (time.getTime() % 60000))
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return now
}
