import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Keyboard, Clock3 } from 'lucide-react'
import type { SectionTime } from '../types/schedule'
import { sectionDuration, shiftTime } from '../core/schedulePresets'

type Field = 'startTime' | 'endTime'
export type PickerTarget = { index: number; field: Field }
const digits = (n: number) => String(n).padStart(2, '0')
const rowHeight = 44

function Wheel({
  label,
  count,
  value,
  select,
}: {
  label: string
  count: number
  value: number
  select: (n: number) => void
}) {
  const column = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  const latestSelect = useRef(select)
  useLayoutEffect(() => {
    latestSelect.current = select
  }, [select])
  const animating = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const clamp = (n: number) => Math.max(0, Math.min(count - 1, n))

  useLayoutEffect(() => {
    const el = column.current!
    window.clearTimeout(timer.current)
    const top = value * rowHeight
    const animate = !first.current && !matchMedia('(prefers-reduced-motion: reduce)').matches
    first.current = false
    animating.current = animate && Math.abs(el.scrollTop - top) > 1
    el.scrollTo({ top, behavior: animate ? 'smooth' : 'instant' })
  }, [value])

  // 吸附完成才提交手势。分段切换的平滑动画不应将中途经过的数字写回草稿。
  function settle() {
    window.clearTimeout(timer.current)
    const el = column.current
    if (!el || animating.current) return
    const next = clamp(Math.round(el.scrollTop / rowHeight))
    if (next !== value) latestSelect.current(next)
  }
  function interrupt() {
    animating.current = false
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <div
      ref={column}
      tabIndex={0}
      className="time-wheel"
      role="spinbutton"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={count - 1}
      aria-valuenow={value}
      onPointerDown={interrupt}
      onWheel={interrupt}
      onScroll={(e) => {
        if (Math.abs(e.currentTarget.scrollTop - value * rowHeight) < 1) interrupt()
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(settle, 120)
      }}
      onScrollEnd={settle}
      onKeyDown={(e) => {
        const targets: Record<string, number> = {
          ArrowUp: value - 1,
          ArrowDown: value + 1,
          PageUp: value - 5,
          PageDown: value + 5,
          Home: 0,
          End: count - 1,
        }
        if (Object.hasOwn(targets, e.key)) {
          e.preventDefault()
          select(clamp(targets[e.key]))
        }
      }}
    >
      {Array.from({ length: count }, (_, n) => (
        <div key={n} aria-hidden="true" className={value === n ? 'selected' : ''} onClick={() => select(n)}>
          {digits(n)}
        </div>
      ))}
    </div>
  )
}

export function TimePickerSheet({
  times,
  target,
  close,
  apply,
}: {
  times: SectionTime[]
  target: PickerTarget
  close: () => void
  apply: (times: SectionTime[]) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [ready, setReady] = useState(false)
  const [index, navigate] = useState(target.index)
  const original = times[index]
  const duration = sectionDuration(original)
  const [field, setField] = useState(target.field)
  const [draft, setDraft] = useState(original)
  const [linked, setLinked] = useState(false)
  const [typed, setTyped] = useState<string | null>(null)
  const start = field === 'startTime'
  const input = typed?.trim().match(/^([01]\d|2[0-3]):?([0-5]\d)$/)
  const badInput = typed !== null && !input
  function update(time: string, base = draft) {
    return start && linked
      ? { ...base, startTime: time, endTime: shiftTime(time, duration) }
      : { ...base, [field]: time }
  }
  const slot = input && typed !== draft[field] ? update(input[1] + ':' + input[2]) : draft
  const length = sectionDuration(slot)
  const invalid = length <= 0 || badInput
  const [hour, minute] = slot[field].split(':').map(Number)
  const conflicts = []
  if (index > 0 && times[index - 1].endTime > slot.startTime) conflicts.push(index)
  if (index + 1 < times.length && times[index + 1].startTime < slot.endTime) conflicts.push(index + 2)
  const repairStart = slot.startTime === '23:59' ? '23:58' : slot.startTime
  const repairEnd = shiftTime(repairStart, duration > 0 ? duration : 45)

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    setReady(true)
    return () => el.close()
  }, [])
  function change(value: string) {
    setDraft(update(value))
    setTyped(null)
  }
  function selectDigit(part: 0 | 1, value: number) {
    setDraft((previous) => {
      const parts = previous[field].split(':')
      parts[part] = digits(value)
      return update(parts.join(':'), previous)
    })
  }
  function switchField(next: Field) {
    setDraft(slot)
    setTyped(null)
    setField(next)
  }
  function submit(offset: number) {
    if (invalid) return
    apply(times.map((t, i) => (i === index ? slot : t)))
    if (offset === 0) return close()
    setDraft(times[index + offset])
    setField('startTime')
    setLinked(false)
    setTyped(null)
    navigate(index + offset)
  }
  return (
    <dialog
      ref={dialog}
      className="time-picker-sheet"
      aria-labelledby="picker-title"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="picker-content">
        <div className="picker-nav">
          <button onClick={close}>取消</button>
          <button aria-label="上一节" disabled={!index || invalid} onClick={() => submit(-1)}>
            <ChevronLeft />
          </button>
          <strong id="picker-title">第 {index + 1} 节</strong>
          <button
            aria-label="下一节"
            disabled={index === times.length - 1 || invalid}
            onClick={() => submit(1)}
          >
            <ChevronRight />
          </button>
          <button disabled={invalid} onClick={() => submit(0)}>
            完成
          </button>
          <small aria-live="polite">
            {slot.startTime} – {slot.endTime} · {length > 0 ? length + ' 分钟' : '时间无效'}
          </small>
        </div>
        <div className="tabs picker-fields" role="group" aria-label="选择时间">
          <button aria-pressed={start} onClick={() => switchField('startTime')}>
            上课 {slot.startTime}
          </button>
          <button aria-pressed={!start} onClick={() => switchField('endTime')}>
            下课 {slot.endTime}
          </button>
        </div>
        {typed === null ? (
          <div className="wheel-pair">
            {ready && (
              <>
                <Wheel label="小时" count={24} value={hour} select={(n) => selectDigit(0, n)} />
                <b aria-hidden="true">:</b>
                <Wheel label="分钟" count={60} value={minute} select={(n) => selectDigit(1, n)} />
              </>
            )}
          </div>
        ) : (
          <div className="time-entry">
            <input
              autoFocus
              aria-label="输入时间"
              inputMode="numeric"
              placeholder="HH:mm"
              value={typed}
              aria-invalid={badInput}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !badInput) switchField(field)
              }}
            />
            <small>输入 4 位数字或 HH:mm</small>
          </div>
        )}
        <button
          className="keyboard-toggle"
          onClick={() => (typed === null ? setTyped(slot[field]) : switchField(field))}
        >
          {typed === null ? (
            <>
              <Keyboard />
              键盘输入
            </>
          ) : (
            <>
              <Clock3 />
              滚轮选择
            </>
          )}
        </button>
        <div className="time-steps">
          {[-10, -5, -1, 1, 5, 10].map((delta) => (
            <button key={delta} disabled={badInput} onClick={() => change(shiftTime(slot[field], delta))}>
              {delta > 0 ? '+' : ''}
              {delta}分
            </button>
          ))}
        </div>
        {start && duration > 0 && (
          <button
            className="duration-lock"
            role="switch"
            aria-checked={linked}
            onClick={() => {
              setDraft(slot)
              setTyped(null)
              setLinked(!linked)
            }}
          >
            <span>
              同时顺移下课<small>保持 {duration} 分钟</small>
            </span>
            <i />
          </button>
        )}
        {badInput ? (
          <div role="alert" className="bell-notice">
            请输入 00:00 至 23:59 之间的时间
          </div>
        ) : length <= 0 ? (
          <div role="alert" className="bell-notice">
            下课时间须晚于上课时间
            <button
              onClick={() => {
                setDraft({ ...slot, startTime: repairStart, endTime: repairEnd })
                setTyped(null)
              }}
            >
              {repairStart !== slot.startTime
                ? '调整为 23:58 – 23:59'
                : '设为 ' + repairEnd + '（+' + sectionDuration({ ...slot, endTime: repairEnd }) + ' 分钟）'}
            </button>
          </div>
        ) : (
          conflicts.length > 0 && (
            <div role="status" className="bell-notice">
              与第 {conflicts.join('、')} 节时间重叠，完成后可一键顺延
            </div>
          )
        )}
      </div>
    </dialog>
  )
}
