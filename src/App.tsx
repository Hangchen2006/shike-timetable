import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { SyncClient } from './core/syncClient'
import { SyncModal } from './components/SyncModal'
import {
  Cloud,
  ChevronDown,
  Settings2,
  Upload,
  Download,
  Plus,
  CalendarDays,
  Layers3,
  ShieldCheck,
  X,
  Ellipsis,
  Palette,
} from 'lucide-react'
import type { AppStorageData, CourseItem, ParseDraftItem, Timetable } from './types/schedule'
import { load, save } from './core/storage'
import { now, sample, store, timetable } from './core/sampleData'
import { draft, finish } from './core/draft'
import { weekNumber, weekday, today } from './core/weeks'
import { useAppearance } from './platform/appearance'
import { combine } from './exporters/jsonSync'
import { TimetableView, useClock, useView } from './components/TimetableView'
import { Modal, Warning, ConfirmDialog, type Confirmation } from './components/Modal'
import { platformKind } from './platform/runtime'
import { connectAndroid } from './platform/nativeHooks'
import { CourseForm, Details } from './components/Editor'
import { Settings, Manager } from './components/Settings'
import { Import } from './components/Import'
import { Export } from './components/Export'
import { ColorPicker } from './components/ColorPicker'

type Panel =
  | '高亮色'
  | '账号与云同步'
  | '导入教务课表'
  | '导出与同步'
  | '课表设置'
  | '管理课表'
  | '新建课程'
  | '编辑课程'
  | '课程详情'
  | '更多操作'
  | ''
function thisWeek(t: Timetable) {
  const w = weekNumber(t.config.startDate)
  return w > 0 && w <= t.config.totalWeeks ? w : 1
}
export default function App() {
  const [state, setState] = useState(load)
  const { data, problem } = state
  const [initial] = useState(() => timetable())
  const table = data.timetables.find((t) => t.id === data.activeTimetableId) || initial
  const clock = useClock()
  const date = today(clock)
  const appearance = useAppearance()
  const { dayView, choose } = useView()
  const [selectedDay, setDay] = useState(() => weekday(date))
  const [week, setWeek] = useState(() => thisWeek(table))
  const previousDate = useRef(date)
  useEffect(() => {
    const old = previousDate.current
    previousDate.current = date
    if (old !== date && selectedDay === weekday(old) && week === weekNumber(table.config.startDate, old)) {
      setWeek(thisWeek(table))
      setDay(weekday(date))
    }
  }, [date, week, selectedDay, table])
  const [panel, setPanel] = useState<Panel>('')
  const [confirmation, ask] = useState<Confirmation>()
  const [selected, select] = useState<CourseItem[]>([])
  const [row, setRow] = useState<ParseDraftItem>()
  const [error, warn] = useState('')
  const [notice, notify] = useState('')
  const syncPanel = useRef<{ back: () => void }>(null)
  const [sync] = useState(
    () =>
      new SyncClient(
        data,
        (next) => {
          setState({ data: next, problem: '' })
          setWeek(thisWeek(next.timetables.find((t) => t.id === next.activeTimetableId) || initial))
          setDay(weekday())
        },
        notify,
      ),
  )
  useSyncExternalStore(sync.subscribe, sync.snapshot)
  useLayoutEffect(
    () => sync.pause(!!problem || (!!panel && panel !== '账号与云同步')),
    [panel, problem, sync],
  )
  useEffect(() => {
    if (!problem) return sync.start()
  }, [problem, sync])
  const settingsPanel = useRef<{ back: () => boolean }>(null)
  const importer = useRef<{ back: () => boolean }>(null)
  const timetableView = useRef<{ back: () => boolean }>(null)
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => notify(''), notice === '再按一次退出拾课' ? 2000 : 3000)
      return () => clearTimeout(timer)
    }
  }, [notice])
  useEffect(() => {
    const offline = () => notify('暂时无法启用离线缓存')
    window.addEventListener('offline-unavailable', offline)
    return () => window.removeEventListener('offline-unavailable', offline)
  }, [])
  const open = (p: Panel) => {
    warn('')
    setPanel(p)
    notify('')
  }
  const close = () => open('')
  const back = useEffectEvent(() => {
    if (confirmation) ask(undefined)
    else if (syncPanel.current) syncPanel.current.back()
    else if (settingsPanel.current?.back() || importer.current?.back() || timetableView.current?.back())
      return true
    else if (panel === '编辑课程') open('课程详情')
    else if (panel) close()
    else return false
    return true
  })
  useEffect(() => connectAndroid(back, notify), [])
  function commit(next: AppStorageData, message: string, resetWeek = false) {
    try {
      save(next)
    } catch {
      warn('保存失败，请检查本机存储权限和剩余空间后重试。原数据尚未更改。')
      return
    }
    sync.changed(next)
    setState({ data: next, problem: '' })
    if (resetWeek) {
      setWeek(thisWeek(next.timetables.find((t) => t.id === next.activeTimetableId) || initial))
      setDay(weekday(date))
    }
    close()
    notify(message)
  }
  function update(changed: Timetable, message: string, resetWeek = false) {
    const t = { ...changed, updatedAt: now() }
    commit(
      data.timetables.length
        ? { ...data, timetables: data.timetables.map((v) => (v.id === t.id ? t : v)) }
        : store([t]),
      message,
      resetWeek,
    )
  }
  function receive(d: AppStorageData, replace: boolean) {
    const n = d.timetables.reduce((sum, t) => sum + t.courses.length, 0)
    commit(
      combine(data, d, replace),
      d.timetables.length > 1 ? '已导入 ' + d.timetables.length + ' 套课表' : '已生成 ' + n + ' 门课程',
      true,
    )
  }
  function edit(
    c?: CourseItem,
    day = empty ? weekday(date) : Math.min(selectedDay, table.config.showWeekend ? 7 : 5),
    section = 1,
  ) {
    const fields = c || {
      name: '',
      startSection: section,
      endSection: Math.min(table.config.maxSections, section + 1),
      dayOfWeek: day as CourseItem['dayOfWeek'],
      weeksRaw: '每周',
    }
    setRow(draft(fields, table.config))
    open(c ? '编辑课程' : '新建课程')
  }
  function saveCourse(r: ParseDraftItem) {
    const course = finish(r)
    const courses =
      panel === '编辑课程'
        ? table.courses.map((old) => (old.id === course.id ? course : old))
        : [...table.courses, course]
    update(
      {
        ...table,
        courses,
        config: { ...table.config, showWeekend: table.config.showWeekend || course.dayOfWeek > 5 },
      },
      '课程已保存',
    )
    setDay(course.dayOfWeek)
    if (!course.weeks.includes(week)) setWeek(course.weeks[0])
  }
  const empty = !table.courses.length
  const nav = (
    <>
      <button onClick={() => open('导入教务课表')}>
        <Upload />
        导入
      </button>
      <button disabled={!data.timetables.length} onClick={() => open('导出与同步')}>
        <Download />
        导出
      </button>
      <button title={sync.label} onClick={() => open('账号与云同步')}>
        <span className="sync-icon">
          <Cloud />
          <i className={'sync-dot ' + sync.status} />
        </span>
        同步
      </button>
      <button onClick={() => open('课表设置')}>
        <Settings2 />
        设置
      </button>
    </>
  )
  return (
    <>
      <header className="top" data-view={!empty && !problem ? (dayView ? 'day' : 'week') : 'welcome'}>
        <div className="shell">
          <div className="identity">
            <div className="brand">
              <img src="/icons/mark.svg" alt="" />
              拾课
            </div>
            <div className="divider" />
            <button className="name" title={table.name} onClick={() => open('管理课表')} disabled={!!problem}>
              <span>{table.name}</span>
              <ChevronDown size={16} />
            </button>
          </div>
          {!problem && (
            <>
              {!empty && (
                <div className="tabs small view-switch">
                  <button aria-pressed={dayView} onClick={() => choose('day')}>
                    日视图
                  </button>
                  <button aria-pressed={!dayView} onClick={() => choose('week')}>
                    周视图
                  </button>
                </div>
              )}
              <nav className="actions">{nav}</nav>
              <button className="more icon" aria-label="更多操作" onClick={() => open('更多操作')}>
                <Ellipsis />
              </button>
              <div className="primary-tools">
                {!empty && (
                  <button
                    className="palette-button"
                    aria-label="切换颜色"
                    title="切换颜色"
                    onClick={() => open('高亮色')}
                  >
                    <Palette />
                  </button>
                )}
                <button className="primary add" aria-label="新建课程" onClick={() => edit()}>
                  <Plus />
                  <span>新建课程</span>
                </button>
              </div>
            </>
          )}
        </div>
      </header>
      {!panel && <Warning text={error} />}
      {problem ? (
        <main className="welcome">
          <Warning text={problem} />
          {problem.includes('已备份') && (
            <div className="quick">
              <button className="primary" onClick={() => open('导入教务课表')}>
                导入 JSON 备份恢复
              </button>
              <button
                className="outline"
                onClick={() =>
                  ask({
                    title: '重置为空课表？',
                    description: '当前课表将被清空，损坏内容的备份会保留在本机。',
                    label: '确认重置',
                    action: () => commit(store(), '已重置', true),
                  })
                }
              >
                重置为空课表
              </button>
            </div>
          )}
        </main>
      ) : empty ? (
        <main className="welcome">
          <img className="hero" src="/calendar.svg" alt="" />
          <h1>开始制作你的课表</h1>
          <p>复制教务系统的课表，或导入 PDF、Excel、CSV、HTML 文件</p>
          <div className="welcome-actions">
            <button className="primary" onClick={() => open('导入教务课表')}>
              <Upload />
              从教务导入
            </button>
            <button className="outline" onClick={() => receive(store([sample()]), false)}>
              <Layers3 />
              加载示例课表
            </button>
          </div>
          {!sync.account.token && (
            <button className="link login-shortcut" onClick={() => open('账号与云同步')}>
              <Cloud />
              已有账号？登录同步课表
            </button>
          )}
          <button className="link manual" onClick={() => edit()}>
            <Plus />
            手动新建课程
          </button>
          <small className="privacy">
            <ShieldCheck />
            {sync.account.token
              ? sync.label
              : platformKind() === 'browser'
                ? '数据仅保存在当前浏览器'
                : '数据仅保存在本机应用中'}
          </small>
        </main>
      ) : (
        <TimetableView
          ref={timetableView}
          key={table.id}
          {...{ table, week, setWeek, date }}
          clock={clock}
          dayView={dayView}
          selected={selectedDay}
          select={setDay}
          notify={notify}
          add={(day, n) => edit(undefined, day, n)}
          details={(courses) => {
            select(courses)
            open('课程详情')
          }}
          toggle={() =>
            update(
              {
                ...table,
                config: { ...table.config, showNonCurrentWeek: !table.config.showNonCurrentWeek },
              },
              '',
            )
          }
        />
      )}
      {!problem && (
        <nav className="bottom">
          <button className="link" onClick={() => window.scrollTo(0, 0)}>
            <CalendarDays />
            课表
          </button>
          {nav}
        </nav>
      )}
      {notice && (
        <button role="status" className="toast" onClick={() => notify('')}>
          {notice}
          <X />
        </button>
      )}
      {panel && (
        <Modal
          key={panel}
          title={panel}
          close={() => (syncPanel.current ? syncPanel.current.back() : close())}
          wide={panel === '导入教务课表'}
          sheet={panel === '高亮色'}
          error={error}
        >
          {panel === '高亮色' && <ColorPicker appearance={appearance} />}
          {panel === '账号与云同步' && <SyncModal ref={syncPanel} client={sync} close={() => setPanel('')} />}
          {panel === '更多操作' && <div className="stack body">{nav}</div>}
          {panel === '导入教务课表' && (
            <Import
              ref={importer}
              table={table}
              canReplace={!!data.timetables.length}
              submit={receive}
              ask={ask}
              close={close}
              recovery={!!problem}
            />
          )}
          {panel === '导出与同步' && (
            <Export
              {...{ data, table, week }}
              done={(message) => {
                close()
                notify(message)
              }}
            />
          )}
          {panel === '课程详情' && (
            <Details
              courses={selected}
              table={table}
              edit={edit}
              remove={(c) =>
                ask({
                  title: '删除课程？',
                  description: '将从当前课表中删除「' + c.name + '」的所有周次，删除后无法撤销。',
                  label: '确认删除',
                  action: () =>
                    update({ ...table, courses: table.courses.filter((v) => v.id !== c.id) }, '课程已删除'),
                })
              }
            />
          )}
          {(panel === '新建课程' || panel === '编辑课程') && row && (
            <div className="body">
              <CourseForm
                row={row}
                cfg={table.config}
                others={table.courses}
                cancel={close}
                submit={saveCourse}
              />
            </div>
          )}
          {panel === '课表设置' && (
            <Settings
              ref={settingsPanel}
              appearance={appearance}
              sync={() => open('账号与云同步')}
              status={sync.label}
              table={table}
              manage={() => open('管理课表')}
              submit={(t) => update(t, '设置已保存', true)}
            />
          )}
          {panel === '管理课表' && (
            <Manager
              data={data}
              choose={(t) => commit({ ...data, activeTimetableId: t.id }, '已切换课表', true)}
              create={(name) => commit(store([timetable(name), ...data.timetables]), '已新建课表', true)}
              rename={(t, name) => update({ ...t, name }, '名称已更新')}
              remove={(t) =>
                ask({
                  title: '删除课表？',
                  description:
                    '将删除「' + t.name + '」及其中的 ' + t.courses.length + ' 门课程，删除后无法撤销。',
                  label: '确认删除',
                  action: () => {
                    const tables = data.timetables.filter((v) => v !== t)
                    commit(
                      t.id === data.activeTimetableId ? store(tables) : { ...data, timetables: tables },
                      '课表已删除',
                      true,
                    )
                  },
                })
              }
            />
          )}
        </Modal>
      )}
      {confirmation && <ConfirmDialog request={confirmation} cancel={() => ask(undefined)} />}
    </>
  )
}
