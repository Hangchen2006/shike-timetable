import { useState } from 'react'
import type { CourseItem, ParseDraftItem, SemesterConfig, Timetable } from '../types/schedule'
import { autoColor, colors, ink, palette } from '../core/colors'
import { draft, finish, type Fields } from '../core/draft'
import { days, formatWeeks } from '../core/weeks'
import { conflicts } from '../core/conflicts'
import { numbers, Warning } from './Modal'
import { Check, Pencil, Trash2 } from 'lucide-react'

export function CourseForm({
  row,
  cfg,
  cancel,
  submit,
  others = [],
}: {
  row: ParseDraftItem
  cfg: SemesterConfig
  cancel: () => void
  submit: (row: ParseDraftItem) => void
  others?: CourseItem[]
}) {
  const [fields, set] = useState(row.course)
  const [tried, trySave] = useState(false)
  const next = draft(fields, cfg, row.rawText, row.tempId)
  const clash =
    !next.issues.length &&
    conflicts([...others.filter((c) => c.id !== row.tempId), finish(next)]).ids.has(row.tempId)
  const patch = (v: Partial<Fields>) => set({ ...fields, ...v })
  const sections = numbers(cfg.maxSections).map((n) => (
    <option key={n} value={n}>
      第 {n} 节
    </option>
  ))
  const color = fields.color || autoColor(fields.name)
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        trySave(true)
        if (!next.issues.length) submit(next)
      }}
    >
      {row.rawText && <small>原文　{row.rawText}</small>}
      <label>
        课程名称
        <input
          placeholder="例如 高等数学"
          value={fields.name}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </label>
      <div className="three">
        <label>
          星期
          <select
            value={fields.dayOfWeek || ''}
            onChange={(e) => patch({ dayOfWeek: +e.target.value as CourseItem['dayOfWeek'] })}
          >
            <option value="">请选择</option>
            {days.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label>
          开始节次
          <select
            value={fields.startSection || ''}
            onChange={(e) => {
              const n = +e.target.value
              patch({ startSection: n, endSection: Math.max(fields.endSection || 0, n) })
            }}
          >
            <option value="">请选择</option>
            {sections}
          </select>
        </label>
        <label>
          结束节次
          <select value={fields.endSection || ''} onChange={(e) => patch({ endSection: +e.target.value })}>
            <option value="">请选择</option>
            {sections}
          </select>
        </label>
      </div>
      <label>
        上课周次
        <input
          value={fields.weeksRaw || ''}
          onChange={(e) => patch({ weeksRaw: e.target.value })}
          placeholder="例如 1-16周、1-15周(单) 或 3,5,9周"
        />
      </label>
      <div className="quick">
        {['每周', '单周', '双周'].map((w) => (
          <button type="button" className="outline" key={w} onClick={() => patch({ weeksRaw: w })}>
            {w}
          </button>
        ))}
        <small>支持 1-8周(单),10-16周</small>
      </div>
      <div className="two">
        <label>
          教室
          <input
            value={fields.location || ''}
            placeholder="选填"
            onChange={(e) => patch({ location: e.target.value })}
          />
        </label>
        <label>
          教师
          <input
            value={fields.teacher || ''}
            placeholder="选填"
            onChange={(e) => patch({ teacher: e.target.value })}
          />
        </label>
      </div>
      <div>
        课程颜色
        <div className="swatches">
          {colors.map((key) => (
            <button
              type="button"
              key={key}
              aria-label={'颜色 ' + key}
              aria-pressed={key === color}
              onClick={() => patch({ color: key })}
            >
              <i style={{ background: palette[key][2] }}>{color === key && <Check />}</i>
            </button>
          ))}
        </div>
      </div>
      <Warning
        text={tried ? next.issues.join('，') : clash ? '与现有课程的时间冲突，保存后将同时展示。' : ''}
      />
      <footer>
        <button type="button" className="outline" onClick={cancel}>
          取消
        </button>
        <button className="primary">保存课程</button>
      </footer>
    </form>
  )
}

export function Details({
  courses,
  table,
  edit,
  remove,
}: {
  courses: CourseItem[]
  table: Timetable
  edit: (c: CourseItem) => void
  remove: (c: CourseItem) => void
}) {
  return (
    <div className="stack body">
      {courses.map((c) => {
        const times = table.config.sectionTimes
        return (
          <article key={c.id} className="detail">
            <h3>
              <i style={{ background: ink(c)[2] }} />
              {c.name}
            </h3>
            <p>
              {days[c.dayOfWeek - 1]}　第 {c.startSection}–{c.endSection} 节　
              {times[c.startSection - 1].startTime} – {times[c.endSection - 1].endTime}
            </p>
            <p>{formatWeeks(c.weeks)}</p>
            <p>
              {c.location || '教室待定'} · {c.teacher || '未填写教师'}
            </p>
            {c.note && <p>{c.note}</p>}
            <div className="row">
              <button className="outline" onClick={() => edit(c)}>
                <Pencil />
                编辑
              </button>
              <button className="danger" onClick={() => remove(c)}>
                <Trash2 />
                删除
              </button>
            </div>
          </article>
        )
      })}
    </div>
  )
}
