import { useEffect, useRef, useState } from 'react'
import { Check, ImagePlus, Plus, Minus, ChevronDown, Clock3, Undo2 } from 'lucide-react'
import type { SectionTime } from '../types/schedule'
import { TimePickerSheet, type PickerTarget } from './TimePickerSheet'
import {
  cascadeResolveOverlaps,
  findOverlapIndices,
  groupSectionsByPeriod,
  sectionDuration,
  extendSectionTimes,
  matchSchedulePreset,
  renumber,
  SCHEDULE_PRESETS,
} from '../core/schedulePresets'
import { splitBigPeriods, type ScheduleCandidate } from '../core/ocr/scheduleTimeParser'
import { validateImage } from '../core/ocr/imagePreprocess'
import { Warning } from './Modal'

interface Props {
  picker: PickerTarget | null
  setPicker: (target: PickerTarget | null) => void
  times: SectionTime[]
  initial: SectionTime[]
  required: number
  change: (times: SectionTime[]) => void
  busy: boolean
  setBusy: (value: boolean) => void
}

export function ScheduleSection({
  picker,
  setPicker,
  times,
  initial,
  required,
  change,
  busy,
  setBusy,
}: Props) {
  const [choices, setChoices] = useState<ScheduleCandidate[]>([])
  const [index, select] = useState(0)
  const [error, warn] = useState('')
  const [progress, setProgress] = useState(0)
  const [preview, show] = useState('')
  const current = matchSchedulePreset(times)
  const n = times.length
  const choice = choices[index]
  const job = useRef<AbortController | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const [expanded, expand] = useState(false)
  const [managing, manage] = useState(false)
  const [compressed, setCompressed] = useState<SectionTime[] | null>(null)
  const upload = useRef<HTMLDivElement>(null)
  const overlaps = findOverlapIndices(times)
  const range = times[0].startTime + '–' + times.at(-1)!.endTime
  const changed =
    n !== initial.length ||
    times.some((t, i) => t.startTime !== initial[i].startTime || t.endTime !== initial[i].endTime)
  const extended = n < required ? extendSectionTimes(times, required) : []
  const adjust = extended.length > 0 && times.some((s, i) => s.endTime !== extended[i].endTime)

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )
  useEffect(() => () => job.current?.abort(), [])

  function replace(next: SectionTime[]) {
    manage(false)
    warn('')
    setChoices([])
    show('')
    change(renumber(next))
  }
  function choose(list: ScheduleCandidate[], i: number) {
    select(i)
    setChoices(list)
    change(list[i].times)
    expand(true)
    manage(false)
  }
  function cancel() {
    job.current?.abort()
    job.current = null
    setBusy(false)
    show('')
  }

  async function read(image?: File) {
    if (!image || job.current || picker) return
    const controller = new AbortController()
    const signal = controller.signal
    job.current = controller
    warn('')
    show('')
    setChoices([])
    setBusy(true)
    setProgress(0)
    upload.current?.scrollIntoView({ block: 'center' })
    try {
      await validateImage(image)
      signal.throwIfAborted()
      const url = URL.createObjectURL(image)
      show(url)
      const { recognizeSchedule } = await import('../core/ocr/scheduleOcr')
      signal.throwIfAborted()
      const list = await recognizeSchedule(url, signal, (v) => {
        if (!signal.aborted) setProgress(v)
      })
      if (signal.aborted) return
      choose(
        list,
        list.reduce((best, c, i) => (c.count > list[best].count ? i : best), 0),
      )
    } catch (e) {
      if (!signal.aborted) {
        show('')
        warn(
          e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
            ? e.message
            : '无法识别图片，请裁剪作息表区域后重试',
        )
      }
    } finally {
      if (!signal.aborted) {
        job.current = null
        setBusy(false)
      }
    }
  }
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const image = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
      if (image) {
        e.preventDefault()
        void read(image)
      }
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  })

  return (
    <section className="bell" aria-label="作息时间">
      <div className="bell-title">
        <h3>作息时间</h3>
        <span>
          {current?.name ?? '自定义作息'}
          {current === SCHEDULE_PRESETS[0] ? '（默认）' : ''} · {n} 节
        </span>
      </div>
      <div className="bell-presets" role="group" aria-label="常见作息模板">
        {SCHEDULE_PRESETS.map((p) => (
          <button
            key={p.id}
            disabled={busy}
            aria-pressed={current === p}
            onClick={() => replace(p.sectionTimes)}
          >
            <strong>
              {p.name}
              {current === p && <Check />}
            </strong>
            <small>
              {p.sectionTimes.length} 节 · {p.sectionTimes[0].startTime}–{p.sectionTimes.at(-1)!.endTime}
            </small>
            <small>{p.summary}</small>
          </button>
        ))}
      </div>
      <div
        ref={upload}
        className="bell-upload"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void read(e.dataTransfer.files[0])
        }}
      >
        <input
          type="file"
          accept="image/*"
          aria-label="选择作息截图"
          ref={file}
          hidden
          disabled={busy}
          onChange={(e) => {
            void read(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {preview && <img src={preview} alt="作息截图缩略图" />}
        {busy ? (
          <>
            <span role="status">
              {progress === 0
                ? '正在预处理图片…'
                : progress === 100
                  ? '正在整理节次…'
                  : '正在离线识别作息时间… ' + progress + '%'}
            </span>
            <progress value={progress} max="100" aria-label="识别进度" />
            <button className="outline" onClick={cancel}>
              取消识别
            </button>
          </>
        ) : (
          <>
            {choice && (
              <span role="status">
                已从截图自动识别{times === choice.times && choice.count === n ? ' ' : '，当前 '}
                {n} 节作息（{range}）。{times === choice.times && choice.note}请核对后保存。
              </span>
            )}
            <button onClick={() => file.current?.click()}>
              <ImagePlus />
              {choice ? '重新上传' : '上传作息时间表截图'}
            </button>
            {!choice && (
              <small>
                可拖放或粘贴图片 · PNG / JPG / WebP，限 15 MB
                <br />
                在本机离线识别，图片不会上传
              </small>
            )}
          </>
        )}
      </div>
      <Warning text={error} />
      {choice && (
        <>
          {choices.length > 1 && (
            <div className="bell-options">
              {choices.map((_, i) => (
                <button key={i} aria-pressed={index === i} onClick={() => choose(choices, i)}>
                  方案 {i + 1}
                </button>
              ))}
            </div>
          )}
          {choice.canSplitBigPeriods && (
            <button
              className="outline"
              onClick={() => {
                const split = splitBigPeriods(choice.original)
                change(split)
                setChoices(
                  choices.map((c, i) =>
                    i === index
                      ? { ...c, times: split, original: split, note: '', canSplitBigPeriods: false }
                      : c,
                  ),
                )
              }}
            >
              一键拆分为 {choice.original.length * 2} 小节
            </button>
          )}
          {choice.filteredOut.length > 0 && (
            <details>
              <summary>疑似非上课时段（{choice.filteredOut.length}）</summary>
              {choice.filteredOut.map((s, k) => (
                <div className="bell-excluded" key={s.startTime + s.endTime}>
                  <span>
                    {s.startTime}–{s.endTime} · {s.reason}
                  </span>
                  <button
                    disabled={n === 16}
                    onClick={() => {
                      const base = times === choice.times ? choice.original : times
                      const next = renumber(
                        [...base, s].sort((a, b) => a.startTime.localeCompare(b.startTime)),
                      )
                      const filled = extendSectionTimes(next, Math.max(6, next.length))
                      change(filled)
                      setChoices(
                        choices.map((c, i) =>
                          i === index
                            ? {
                                ...c,
                                times: filled,
                                original: next,
                                note: next.length < 6 ? c.note : '',
                                filteredOut: c.filteredOut.filter((_, j) => k !== j),
                              }
                            : c,
                        ),
                      )
                    }}
                  >
                    恢复加入
                  </button>
                </div>
              ))}
            </details>
          )}
        </>
      )}
      {!busy && (changed || choice) && (
        <button className="link" onClick={() => replace(initial)}>
          <Undo2 />
          恢复修改前作息
        </button>
      )}
      {n < required && (
        <div className="bell-bound">
          <Warning
            text={'当前课表已有第 ' + required + ' 节课程，所选作息只有 ' + n + ' 节。请补齐后保存。'}
          />
          <button className="outline" disabled={busy} onClick={() => change(extended)}>
            {adjust
              ? '临近午夜，调整末尾时间并补齐至 ' + required + ' 节'
              : '保留前 ' + n + ' 节并顺延补齐至 ' + required + ' 节'}
          </button>
        </div>
      )}

      <div className="bell-times-card">
        <button
          className="bell-summary"
          aria-expanded={expanded}
          onClick={() => {
            expand(!expanded)
            manage(false)
          }}
        >
          <Clock3 />
          <span>
            微调各节时间
            <small>
              每日 {n} 节 · {range}
            </small>
          </span>
          {overlaps.length > 0 && <em>有重叠</em>}
          <ChevronDown />
        </button>
        {expanded && (
          <>
            <div className="bell-tools">
              <small>轻点时间微调</small>
              <button disabled={busy} onClick={() => manage(!managing)}>
                {managing ? '完成' : '管理'}
              </button>
            </div>
            {overlaps.length > 0 && (
              <div className="bell-notice" role="status">
                第 {overlaps.map((i) => i + 1).join('、')} 节与上节时间重叠
                <button
                  disabled={busy}
                  onClick={() => {
                    const result = cascadeResolveOverlaps(times)
                    change(result.times)
                    setCompressed(result.clamped ? result.times : null)
                  }}
                >
                  一键顺延重叠节次
                </button>
              </div>
            )}
            {compressed === times && (
              <div className="bell-notice" role="status">
                临近午夜，已调整末尾时间，请核对后保存。
              </div>
            )}
            {groupSectionsByPeriod(times).map((group) => (
              <div className="bell-group" key={group.key}>
                <h4>{group.label}</h4>
                <div className="bell-group-card">
                  {group.items.map(({ slot, index }) => (
                    <div
                      className="bell-row"
                      key={slot.section}
                      data-overlap={overlaps.includes(index)}
                      onClick={() => {
                        if (!busy) setPicker({ index, field: 'startTime' })
                      }}
                    >
                      <b>{slot.section}</b>
                      {(['startTime', 'endTime'] as const).map((field, j) => (
                        <button
                          className="time-pill"
                          key={field}
                          disabled={busy}
                          aria-description={slot[field]}
                          aria-label={'第' + slot.section + '节' + (j ? '下课' : '上课')}
                          onClick={(e) => {
                            e.stopPropagation()
                            setPicker({ index, field })
                          }}
                        >
                          {slot[field]}
                        </button>
                      ))}
                      <span aria-hidden="true">–</span>
                      {managing ? (
                        <button
                          className="bell-delete"
                          aria-label={'删除第' + slot.section + '节'}
                          disabled={busy || n <= 6}
                          onClick={(e) => {
                            e.stopPropagation()
                            change(renumber(times.filter((_, i) => i !== index)))
                          }}
                        >
                          <Minus />
                        </button>
                      ) : (
                        <small>{sectionDuration(slot) > 0 ? sectionDuration(slot) + '分' : '无效'}</small>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <button
              className="bell-add"
              disabled={busy || n >= 16}
              onClick={() => change(extendSectionTimes(times, n + 1))}
            >
              <Plus />
              新增一节
            </button>
          </>
        )}
      </div>
      {picker && (
        <TimePickerSheet times={times} target={picker} close={() => setPicker(null)} apply={change} />
      )}
    </section>
  )
}
