import { useLayoutEffect, useMemo, useRef, type KeyboardEvent } from 'react'
import { CalendarDays, X } from 'lucide-react'
import type { CourseItem, SemesterConfig } from '../types/schedule'
import { buildWeekOverview } from '../core/navigation'

type WeekPickerProps = {
  cfg: SemesterConfig
  courses: CourseItem[]
  week: number
  current: number
  atToday: boolean
  onSelect: (week: number) => void
  onToday: () => void
  close: () => void
}

export function WeekPickerSheet({
  cfg,
  courses,
  week,
  current,
  atToday,
  onSelect,
  onToday,
  close,
}: WeekPickerProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cellRefs = useRef<Record<number, HTMLButtonElement | null>>({})
  const weeks = useMemo(() => buildWeekOverview(cfg, courses, current), [cfg, courses, current])
  const selected = weeks[Math.max(0, Math.min(weeks.length - 1, week - 1))]
  const currentItem = current >= 1 && current <= cfg.totalWeeks ? weeks[current - 1] : undefined

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    const target = cellRefs.current[week]
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'instant' })
      target.focus({ preventScroll: true })
    }
    return () => el.close()
  }, [])

  function moveFocus(next: number) {
    const clamped = Math.max(1, Math.min(cfg.totalWeeks, next))
    const btn = cellRefs.current[clamped]
    if (btn) {
      btn.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      btn.focus({ preventScroll: true })
    }
  }

  function onGridKeyDown(e: KeyboardEvent<HTMLButtonElement>, w: number) {
    const map: Record<string, number> = {
      ArrowLeft: w - 1,
      ArrowRight: w + 1,
      ArrowUp: w - 4,
      ArrowDown: w + 4,
      Home: 1,
      End: cfg.totalWeeks,
    }
    if (Object.hasOwn(map, e.key)) {
      e.preventDefault()
      moveFocus(map[e.key])
    }
  }

  return (
    <dialog
      ref={dialog}
      className="week-picker-sheet"
      aria-labelledby="week-picker-title"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="week-sheet-head">
        <div className="week-sheet-title">
          <h2 id="week-picker-title">选择周次</h2>
          {selected && (
            <small>
              第 {selected.week} 周 · {selected.startDate.slice(0, 4)}年 {selected.rangeLabel}
            </small>
          )}
        </div>
        <button type="button" className="icon week-sheet-close" aria-label="关闭" onClick={close}>
          <X />
        </button>
      </div>

      <div className="week-current-bar">
        {currentItem ? (
          <>
            <span className="week-current-info">
              <CalendarDays />
              <span>
                当前第 {currentItem.week} 周<small> · {currentItem.rangeLabel}</small>
              </span>
            </span>
            <button
              type="button"
              className="week-today-btn"
              disabled={atToday}
              onClick={() => {
                onToday()
                close()
              }}
            >
              {atToday ? '已在本周' : '回到本周'}
            </button>
          </>
        ) : (
          <span className="week-current-info out">
            <CalendarDays />
            <span>今天不在当前学期内，可在设置中调整开学日期</span>
          </span>
        )}
      </div>

      <div className="week-grid-scroll">
        <div className="week-grid-picker" role="group" aria-label="学期周次列表">
          {weeks.map((item) => {
            const active = item.week === week
            const label =
              '第 ' +
              item.week +
              ' 周，' +
              item.rangeLabel +
              '，' +
              (item.courseCount ? item.courseCount + ' 门课' : '无课程') +
              (item.isCurrent ? '，本周' : '')
            return (
              <button
                key={item.week}
                ref={(el) => {
                  cellRefs.current[item.week] = el
                }}
                type="button"
                className={'week-cell' + (item.isCurrent ? ' is-current' : '') + (item.courseCount ? ' has-course' : '')}
                aria-pressed={active}
                aria-label={label}
                onClick={() => {
                  onSelect(item.week)
                  close()
                }}
                onKeyDown={(e) => onGridKeyDown(e, item.week)}
              >
                <strong>第{item.week}周</strong>
                <small>{item.mondayLabel}</small>
                <span className="week-cell-meta" aria-hidden="true">
                  {item.isCurrent ? (
                    <span className="week-current-tag">本周</span>
                  ) : item.courseCount > 0 ? (
                    <i className="week-dot" />
                  ) : null}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </dialog>
  )
}
