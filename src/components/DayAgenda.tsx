import { Fragment, type ReactNode } from 'react'
import { MapPin } from 'lucide-react'
import { days, dateLabel } from '../core/weeks'
import { courseStyle } from '../core/courseTheme'
import { durationText, type Agenda } from '../core/agenda'
import { useSwipe } from '../platform/useSwipe'
import type { BoundaryEdge } from '../core/navigation'
import type { CourseItem } from '../types/schedule'

type DayProps = {
  plan: Agenda
  cols: number[]
  activeDay: number
  select: (day: number) => void
  at: (day: number) => string
  date: string
  clock: Date
  details: (courses: CourseItem[]) => void
  swipeDisabled: boolean
  canPrevDay: boolean
  canNextDay: boolean
  onStepDay: (delta: -1 | 1) => void
  canPrevWeek: boolean
  canNextWeek: boolean
  onStepWeek: (delta: -1 | 1) => void
  onDayBoundary: (edge: BoundaryEdge) => void
  onWeekBoundary: (edge: BoundaryEdge) => void
  children: ReactNode
}
export function DayAgenda({
  plan,
  cols,
  activeDay,
  select,
  at,
  date,
  clock,
  details,
  swipeDisabled,
  canPrevDay,
  canNextDay,
  onStepDay,
  canPrevWeek,
  canNextWeek,
  onStepWeek,
  onDayBoundary,
  onWeekBoundary,
  children,
}: DayProps) {
  const day = at(activeDay)
  const isToday = day === date
  const { entries, focus, current, remaining, count } = plan
  const now = clock.toTimeString().slice(0, 5)
  const stripSwipe = useSwipe({
    disabled: swipeDisabled,
    canPrev: canPrevWeek,
    canNext: canNextWeek,
    onPrev: () => onStepWeek(-1),
    onNext: () => onStepWeek(1),
    onBoundary: onWeekBoundary,
  })
  const agendaSwipe = useSwipe({
    disabled: swipeDisabled,
    canPrev: canPrevDay,
    canNext: canNextDay,
    onPrev: () => onStepDay(-1),
    onNext: () => onStepDay(1),
    onBoundary: onDayBoundary,
    enableWheel: true,
  })
  return (
    <div className="day-panel">
      <div className="swipe-wrap">
        <div
          ref={stripSwipe.stageRef}
          className="date-strip swipe-stage"
          data-dragging={stripSwipe.dragging ? 'true' : undefined}
          style={stripSwipe.style}
          {...stripSwipe.bind}
        >
          {cols.map((d) => (
            <button
              key={d}
              className={at(d) === date ? 'is-today' : ''}
              aria-pressed={d === activeDay}
              onClick={() => select(d)}
            >
              <span>{days[d - 1]}</span>
              <small>{Number(at(d).slice(8))}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="swipe-wrap">
        <div
          ref={agendaSwipe.stageRef}
          className="agenda-swipe-stage swipe-stage"
          data-dragging={agendaSwipe.dragging ? 'true' : undefined}
          style={agendaSwipe.style}
          {...agendaSwipe.bind}
        >
          <div className="agenda-title">
            <h2>{isToday ? '今天' : dateLabel(day) + ' · ' + days[activeDay - 1]}</h2>
            <small>{!count ? '没有课程' : isToday && !focus ? '今天的课已结束' : count + ' 门课'}</small>
          </div>
          <div className="agenda-cards">
            {entries.map((entry) => {
              const { course: c, start, end, active, group } = entry
              const focused = entry === focus
              return (
                <Fragment key={c.id}>
                  {focused && (
                    <button className="now-line countdown" onClick={() => details(group.courses)}>
                      <b>{now}</b>
                      <i />
                      <span>
                        {durationText(remaining)}后{current ? '下课' : '上课'}
                      </span>
                    </button>
                  )}
                  <div
                    className={'day-row' + (focused ? ' focused' : '') + (!active ? ' dim' : '')}
                    style={courseStyle(c)}
                  >
                    <div className="period">
                      <b>{start}</b>
                      {end}
                    </div>
                    <button className="day-card" onClick={() => details(group.courses)}>
                      <span className="card-title">
                        <strong>{c.name}</strong>
                        {(!active || focused) && (
                          <small>{!active ? '非本周' : current ? '上课中' : '下一节'}</small>
                        )}
                      </span>
                      {(c.location || c.teacher) && (
                        <span className="class-meta">
                          {c.location && <MapPin />}
                          <span>{[c.location, c.teacher].filter(Boolean).join(' · ')}</span>
                        </span>
                      )}
                      {group.conflictIds.has(c.id) && <em>冲突·{group.clash}门</em>}
                    </button>
                  </div>
                </Fragment>
              )
            })}
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}
