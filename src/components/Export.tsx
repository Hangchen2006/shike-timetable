import { useState } from 'react'
import { Image, CalendarPlus, Files } from 'lucide-react'
import type { AppStorageData, Timetable } from '../types/schedule'
import { picture } from '../exporters/pngExporter'
import { calendar } from '../exporters/icsExporter'
import { serialize } from '../exporters/jsonSync'
import { exportFile } from '../platform/exportFile'
import { isNativeApp } from '../platform/runtime'
import { Warning } from './Modal'

export function Export({
  data,
  table,
  week,
  done,
}: {
  data: AppStorageData
  table: Timetable
  week: number
  done: (message: string) => void
}) {
  const [all, setAll] = useState(false)
  const [time, showTime] = useState(true)
  const [every, setEvery] = useState(false)
  const [save, setSave] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, warn] = useState('')
  const count = table.courses.reduce((n, c) => n + c.weeks.length, 0)
  async function run(type: string) {
    if (busy) return
    setBusy(type)
    warn('')
    try {
      await new Promise((res) => setTimeout(res, 40))
      const file =
        type === 'png'
          ? await picture(table, all ? undefined : week, time)
          : type === 'ics'
            ? new Blob([calendar(table)], { type: 'text/calendar;charset=utf-8' })
            : new Blob([serialize(data, every ? undefined : table)], { type: 'application/json' })
      const name =
        type === 'json' && every
          ? '全部课表'
          : table.name + (type === 'png' ? (all ? '-全部课程' : '-第' + week + '周') : '')
      const status = await exportFile(name + '.' + type, file, save)
      done(
        status === 'cancelled'
          ? save
            ? '已取消保存'
            : '已取消分享'
          : status === 'saved'
            ? '已保存到所选位置'
            : status === 'shared'
              ? '已交给系统分享'
              : '已生成 ' + type.toUpperCase() + ' 文件',
      )
    } catch (e) {
      warn(e instanceof Error ? e.message : '导出失败，请重试')
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="stack body">
      {isNativeApp() && (
        <div className="tabs" role="group" aria-label="导出方式">
          <button aria-pressed={!save} disabled={!!busy} onClick={() => setSave(false)}>
            系统分享
          </button>
          <button aria-pressed={save} disabled={!!busy} onClick={() => setSave(true)}>
            保存到文件
          </button>
        </div>
      )}
      <article className="detail stack">
        <h3>
          <Image />
          高清图片
        </h3>
        <div className="tabs">
          <button aria-pressed={!all} onClick={() => setAll(false)}>
            仅当前周
          </button>
          <button aria-pressed={all} onClick={() => setAll(true)}>
            全部课程
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={time} onChange={(e) => showTime(e.target.checked)} />
          显示时间
        </label>
        <button className="primary" disabled={!!busy} onClick={() => run('png')}>
          {busy === 'png' ? '处理中…' : '保存高清图片（PNG）'}
        </button>
      </article>
      <Warning text={error} />
      <article className="detail stack">
        <h3>
          <CalendarPlus />
          系统日历
        </h3>
        <p>
          {table.config.startDate} 开学，共 {count} 个日程。请用支持 ICS 的日历应用打开文件并导入。
        </p>
        <button className="outline" disabled={!!busy || !count} onClick={() => run('ics')}>
          {busy === 'ics' ? '处理中…' : '导出日历（.ics）'}
        </button>
      </article>
      <article className="detail stack">
        <h3>
          <Files />
          跨设备同步
        </h3>
        <p>将文件传到另一台设备，在「导入 → 同步包」中打开。</p>
        <label className="check">
          <input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} />
          包含全部课表
        </label>
        <button className="outline" disabled={!!busy} onClick={() => run('json')}>
          {busy === 'json' ? '处理中…' : '导出同步包（.json）'}
        </button>
      </article>
    </div>
  )
}
