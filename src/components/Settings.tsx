import { useEffect, useImperativeHandle, useState, type Ref } from 'react'
import { Check, ChevronRight, Layers, Plus, Trash2, Wifi, Smartphone } from 'lucide-react'
import { install, useInstallState } from '../platform/installPrompt'
import { isNativeApp, networkAddresses } from '../platform/runtime'
import { hasCloudDefault } from '../core/syncConfig'
import type { AppStorageData, Timetable } from '../types/schedule'
import { extendSectionTimes } from '../core/schedulePresets'
import { type PickerTarget } from './TimePickerSheet'
import { ScheduleSection } from './ScheduleSection'
import { configError, validCourse } from '../core/storage'
import { numbers, Warning } from './Modal'
import { themes, type Theme, type useAppearance } from '../platform/appearance'

function InstallCard() {
  const state = useInstallState()
  const [message, setMessage] = useState('')
  async function promptInstall() {
    setMessage('')
    try {
      const result = await install()
      setMessage(result === 'accepted' ? '已提交安装请求，请查看系统提示。' : '已取消安装。')
    } catch {
      setMessage('无法打开安装窗口，请从浏览器菜单尝试安装。')
    }
  }
  return (
    <section className="detail install">
      <h3>
        <Smartphone />
        安装为独立应用
      </h3>
      {state === 'standalone' ? (
        <p>当前已以独立应用方式运行</p>
      ) : state === 'installed' ? (
        <p>已安装，请从桌面或应用列表打开拾课。</p>
      ) : state === 'ready' ? (
        <button className="link" onClick={promptInstall}>
          安装到桌面 / 主屏幕
        </button>
      ) : state === 'safari' ? (
        <ol>
          <li>在 Safari 工具栏轻点「分享」。</li>
          <li>选择「添加到主屏幕」，确认添加。</li>
        </ol>
      ) : (
        <p>小米手机可安装拾课 Android APK。其他设备可通过 HTTPS 打开后，在支持的浏览器菜单中安装。</p>
      )}
      {state === 'browser' && message && <p role="status">{message}</p>}
      {isNativeApp() && <p>独立应用离线运行中 · 联网可登录同步，也可使用 JSON 同步包</p>}
      {!isNativeApp() && !window.isSecureContext && <p>当前地址需保持电脑服务在线，无法离线缓存。</p>}
    </section>
  )
}

export function Settings({
  ref,
  appearance,
  sync,
  status,
  table,
  submit,
  manage,
}: {
  ref?: Ref<{ back: () => boolean }>
  appearance: ReturnType<typeof useAppearance>
  sync: () => void
  status: string
  table: Timetable
  submit: (t: Timetable) => void
  manage: () => void
}) {
  const [name, setName] = useState(table.name)
  const [cfg, set] = useState(table.config)
  const [picker, setPicker] = useState<PickerTarget | null>(null)
  useImperativeHandle(
    ref,
    () => ({
      back() {
        if (!picker) return false
        setPicker(null)
        return true
      },
    }),
    [picker],
  )
  const [busy, setBusy] = useState(false)
  const required = table.courses.reduce((n, c) => Math.max(n, c.endSection), 6)
  function changeTimes(sectionTimes: typeof cfg.sectionTimes) {
    set((prev) => ({ ...prev, maxSections: sectionTimes.length, sectionTimes }))
    warn('')
  }
  const [error, warn] = useState('')
  const [urls, show] = useState<string[]>([])
  useEffect(() => {
    if (!hasCloudDefault) void networkAddresses().then(show)
  }, [])
  function save() {
    const config = cfg
    const message = configError(config)
    if (!name.trim()) warn('请输入学期名称')
    else if (message) warn(message)
    else if (table.courses.some((c) => !validCourse(c, config)))
      warn('已有课程超出新的节次或周数，请先编辑相关课程')
    else submit({ ...table, name: name.trim(), config })
  }
  return (
    <div className="stack body">
      <button className="sync-summary" onClick={sync}>
        <Wifi />
        账号与云同步<small>{status}</small>
        <ChevronRight />
      </button>
      <button className="outline manage" onClick={manage}>
        <Layers />
        管理与切换课表
        <ChevronRight />
      </button>
      <div className="appearance">
        <strong>外观</strong>
        <div className="tabs" role="group" aria-label="外观">
          {(Object.keys(themes) as Theme[]).map((key) => (
            <button key={key} aria-pressed={appearance.theme === key} onClick={() => appearance.change(key)}>
              {themes[key]}
            </button>
          ))}
        </div>
        <small>{appearance.temporary ? '外观保存失败，仅本次生效' : '立即生效，仅保存在此设备'}</small>
      </div>
      <label>
        学期名称（课表名）
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        开学日期（第一周周一）
        <input
          type="date"
          value={cfg.startDate}
          onChange={(e) => set({ ...cfg, startDate: e.target.value })}
        />
      </label>
      <div className="two">
        <label>
          学期总周数
          <select value={cfg.totalWeeks} onChange={(e) => set({ ...cfg, totalWeeks: +e.target.value })}>
            {numbers(30).map((n) => (
              <option value={n} key={n}>
                {n} 周
              </option>
            ))}
          </select>
        </label>
        <label>
          每日节数
          <select
            disabled={busy}
            value={cfg.maxSections}
            onChange={(e) => changeTimes(extendSectionTimes(cfg.sectionTimes, +e.target.value))}
          >
            {numbers(16)
              .slice(5)
              .map((n) => (
                <option value={n} key={n}>
                  {n} 节
                </option>
              ))}
          </select>
        </label>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={cfg.showWeekend}
          onChange={(e) => set({ ...cfg, showWeekend: e.target.checked })}
        />
        显示周末
      </label>
      <ScheduleSection
        picker={picker}
        setPicker={setPicker}
        times={cfg.sectionTimes}
        initial={table.config.sectionTimes}
        required={required}
        change={changeTimes}
        busy={busy}
        setBusy={setBusy}
      />
      <InstallCard />
      {urls.length > 0 && (
        <details>
          <summary>
            <Wifi /> 同一 Wi-Fi 访问
          </summary>
          <p>在手机同步面板或其他设备浏览器输入以下地址，登录同一账号同步。仅在可信网络使用。</p>
          {urls.map((u) => (
            <p key={u}>{u}</p>
          ))}
        </details>
      )}
      <Warning text={error} />
      <footer>
        <button className="primary" disabled={busy || cfg.maxSections < required} onClick={save}>
          保存设置
        </button>
      </footer>
    </div>
  )
}

export function Manager({
  data,
  choose,
  create,
  remove,
  rename,
}: {
  data: AppStorageData
  choose: (t: Timetable) => void
  create: (name: string) => void
  remove: (t: Timetable) => void
  rename: (t: Timetable, name: string) => void
}) {
  const [edit, setEdit] = useState<Timetable | null>(null)
  const [name, setName] = useState('')
  return (
    <div className="stack body">
      {data.timetables.map((t) => (
        <div key={t.id} className="table-entry">
          <button onClick={() => choose(t)}>
            {t.id === data.activeTimetableId && <Check />}
            <span>
              {t.name}
              <small>{t.courses.length} 门课程</small>
            </span>
          </button>
          <button
            onClick={() => {
              setEdit(t)
              setName(t.name)
            }}
          >
            重命名
          </button>
          <button className="danger icon" aria-label={'删除' + t.name} onClick={() => remove(t)}>
            <Trash2 />
          </button>
        </div>
      ))}
      <label>
        {edit ? '重命名课表' : '新建课表'}
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="输入课表名称" />
      </label>
      <footer>
        {edit && (
          <button
            onClick={() => {
              setEdit(null)
              setName('')
            }}
          >
            取消
          </button>
        )}
        <button
          className="primary"
          disabled={!name.trim()}
          onClick={() => (edit ? rename(edit, name.trim()) : create(name.trim()))}
        >
          {edit ? (
            <>
              <Check />
              保存名称
            </>
          ) : (
            <>
              <Plus />
              新建课表
            </>
          )}
        </button>
      </footer>
    </div>
  )
}
