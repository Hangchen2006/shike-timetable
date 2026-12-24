import { useImperativeHandle, useState, type Ref } from 'react'
import { ClipboardPaste, Download, FileUp, Files, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import type { AppStorageData, ParseDraftItem, ParseResult, Timetable } from '../types/schedule'
import { labels, parseFile, paste, remap } from '../core/parsers'
import { draft, expandSections, finish } from '../core/draft'
import { conflicts } from '../core/conflicts'
import { csvHeader, extendConfig, id, sample, store, timetable } from '../core/sampleData'
import { days, formatWeeks } from '../core/weeks'
import { sync } from '../exporters/jsonSync'
import { exportFile } from '../platform/exportFile'
import { isNativeApp } from '../platform/runtime'
import { Warning, type Confirmation } from './Modal'
import { CourseForm } from './Editor'

export function Import({
  ref,
  table,
  canReplace,
  submit,
  ask,
  close,
  recovery,
}: {
  ref: Ref<{ back: () => boolean }>
  table: Timetable
  canReplace: boolean
  submit: (d: AppStorageData, replace: boolean) => void
  ask: (request: Confirmation) => void
  close: () => void
  recovery: boolean
}) {
  const cfg = table.config
  const [mode, setMode] = useState(recovery ? 2 : 0)
  const [text, setText] = useState('')
  const [html, setHtml] = useState('')
  const [busy, setBusy] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [error, warn] = useState('')
  const [result, setResult] = useState<ParseResult>()
  const [pack, setPack] = useState<AppStorageData>()
  const [replace, setReplace] = useState(false)
  const [name, setName] = useState(canReplace ? '新学期课表' : table.name)
  const [editing, edit] = useState<ParseDraftItem>()
  const change = (m: number) => {
    setFeedback('')
    setMode(m)
    warn('')
    setPack(undefined)
    setResult(undefined)
    edit(undefined)
    setReplace(false)
  }
  function cancelEdit() {
    edit(undefined)
    if (!result?.items.length) change(mode)
  }
  useImperativeHandle(ref, () => ({
    back() {
      if (editing) cancelEdit()
      else if (result || pack) change(mode)
      else return false
      return true
    },
  }))
  async function template(save = false) {
    if (busy) return
    warn('')
    setFeedback('')
    setSharing(true)
    setBusy(true)
    try {
      const state = await exportFile(
        '课程表模板.csv',
        new Blob(['\uFEFF' + csvHeader + '\r\n'], { type: 'text/csv;charset=utf-8' }),
        save,
      )
      if (state === 'cancelled') setFeedback(save ? '已取消保存' : '已取消分享')
      if (state === 'saved') setFeedback('模板已保存到所选位置')
    } catch (e) {
      warn(e instanceof Error ? e.message : '无法导出模板，请重试')
    } finally {
      setSharing(false)
      setBusy(false)
    }
  }
  const preview = (r: ParseResult) => {
    if (!r.items.length) throw new Error('未识别到课程。请连同星期、节次表头一起复制，或按 CSV 模板填写。')
    setResult({ ...r, items: r.items.sort((a, b) => b.issues.length - a.issues.length) })
  }
  async function parse(file?: File) {
    if (busy) return
    setFeedback('')
    setBusy(true)
    warn('')
    try {
      await new Promise((res) => setTimeout(res, 30))
      if (file) {
        if (file.size > 15 * 1024 * 1024) throw new Error('文件过大，请仅保留课表区域后重试（限 15 MB）')
        if (/\.json$/i.test(file.name)) setPack(sync(await file.text()))
        else if (mode === 2) throw new Error('请选择 JSON 同步包')
        else preview(await parseFile(file.name, new Uint8Array(await file.arrayBuffer()), cfg))
      } else preview(paste(text, cfg, html))
    } catch (e) {
      warn(e instanceof Error ? e.message : '读取失败，请重试')
    } finally {
      setBusy(false)
    }
  }
  function manual() {
    if (!result)
      setResult({
        sourceType: 'paste-text',
        items: [],
        warnings: [],
        unparsedLines: [],
        detectedFormat: 'unknown',
      })
    edit(draft({ name: '', dayOfWeek: 1, startSection: 1, endSection: 2, weeksRaw: '每周' }, cfg))
    warn('')
  }
  const items = result?.items || []
  const effectiveCfg = result?.requiredMaxSections ? extendConfig(cfg, result.requiredMaxSections) : cfg
  const changedTime = cfg.sectionTimes.findIndex((t, i) => t.endTime !== effectiveCfg.sectionTimes[i].endTime)
  function updateItems(items: ParseDraftItem[]) {
    if (result) setResult(expandSections({ ...result, items }, cfg))
  }
  const courses = items.filter((i) => !i.issues.length).map(finish)
  const bad = items.length - courses.length
  const clash = conflicts(courses)
  function generate() {
    if (!pack && !name.trim() && !replace) return warn('请输入课表名称')
    const next = { ...effectiveCfg, showWeekend: cfg.showWeekend || courses.some((c) => c.dayOfWeek > 5) }
    const action = () =>
      submit(pack || store([timetable(replace ? table.name : name.trim(), next, courses)]), replace)
    if (replace)
      ask({
        title: '覆盖当前课表？',
        description: '「' + table.name + '」原有的课程将被替换。请确认已备份需要保留的内容。',
        label: '确认覆盖',
        action,
      })
    else action()
  }
  if (editing && result)
    return (
      <div className="body">
        <CourseForm
          key={editing.tempId}
          row={editing}
          cfg={effectiveCfg}
          others={courses}
          cancel={cancelEdit}
          submit={(row) => {
            updateItems(
              items.includes(editing) ? items.map((i) => (i === editing ? row : i)) : [row, ...items],
            )
            edit(undefined)
          }}
        />
      </div>
    )
  if (result || pack)
    return (
      <div className="stack body">
        {pack && (
          <>
            <h3>同步包预览</h3>
            {pack.timetables.map((t) => (
              <div className="detail" key={t.id}>
                <b>{t.name}</b>
                <p>
                  {t.courses.length} 门课程 · {t.config.startDate} 开学 · {t.config.totalWeeks} 周 · 每日{' '}
                  {t.config.maxSections} 节
                </p>
              </div>
            ))}
          </>
        )}
        {result && (
          <>
            <h3>校对课程</h3>
            <div className="stats">
              <b>已识别 {courses.length} 门</b>待补全 {bad} 条　冲突 {clash.pairs} 处　未识别{' '}
              {result.unparsedLines.length} 条
            </div>
            {result.warnings.map((w) => (
              <Warning key={w} text={w} />
            ))}
            {changedTime >= 0 && (
              <Warning
                text={`当晚剩余时间不足。为在 23:59 前排完，生成时将缩短第 ${changedTime + 1} 节起的作息。可先取消导入，在设置中提前下课时间。`}
              />
            )}
            {result.listHeaders && (
              <details>
                <summary>调整列映射</summary>
                <p>更改映射会从原表重新读取，清除预览中的手动修改。</p>
                <div className="two">
                  {Object.entries(labels).map(([k, label]) => (
                    <label key={k}>
                      {label}
                      <select
                        value={result.columnMapping?.[k] ?? ''}
                        onChange={(e) =>
                          setResult(
                            remap(
                              result,
                              {
                                ...result.columnMapping,
                                [k]: e.target.value === '' ? null : +e.target.value,
                              },
                              cfg,
                            ),
                          )
                        }
                      >
                        <option value="">未指定</option>
                        {result.listHeaders!.map((h, n) => (
                          <option key={n} value={n}>
                            {h || '列 ' + (n + 1)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </details>
            )}
            {result.unparsedLines.length > 0 && (
              <details>
                <summary>未识别内容（不会导入）</summary>
                {result.unparsedLines.map((s, i) => (
                  <p key={i}>{s}</p>
                ))}
              </details>
            )}
            <div>
              {items.map((row) => {
                const c = row.course
                return (
                  <div key={row.tempId} className={'review ' + (row.issues.length ? 'bad' : '')}>
                    <div>
                      <b>{c.name || '未命名'}</b> {clash.ids.has(row.tempId) && <em>时间冲突</em>}
                      <p>
                        {days[(c.dayOfWeek || 0) - 1] || '缺星期'} · {c.startSection || '?'}–
                        {c.endSection || '?'} 节 ·{' '}
                        {c.weeks?.length ? formatWeeks(c.weeks) : c.weeksRaw || '缺周次'}
                      </p>
                      <small>{[c.location, c.teacher].filter(Boolean).join(' · ')}</small>
                      {!!row.issues.length && (
                        <>
                          <p className="danger">{row.issues.join('，')}</p>
                          <small>原文　{row.rawText}</small>
                        </>
                      )}
                    </div>
                    <button className="icon" aria-label={'编辑' + c.name} onClick={() => edit(row)}>
                      <Pencil />
                    </button>
                    <button
                      className="icon danger"
                      aria-label={'移除' + c.name}
                      onClick={() => updateItems(items.filter((i) => i !== row))}
                    >
                      <Trash2 />
                    </button>
                  </div>
                )
              })}
            </div>
            <button className="outline" onClick={manual}>
              <Plus />
              补充课程
            </button>
          </>
        )}
        {canReplace && (!pack || pack.timetables.length === 1) && (
          <div className="tabs">
            <button aria-pressed={!replace} onClick={() => setReplace(false)}>
              新建课表
            </button>
            <button aria-pressed={replace} onClick={() => setReplace(true)}>
              覆盖当前课表
            </button>
          </div>
        )}
        {!replace && !pack && (
          <label>
            课表名称
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <Warning text={error} />
        <footer>
          <button onClick={() => change(mode)}>上一步</button>
          <button className="outline" onClick={close}>
            取消
          </button>
          <button className="primary" disabled={!pack && (bad > 0 || !items.length)} onClick={generate}>
            {pack ? '导入同步包' : '生成课程表'}
          </button>
        </footer>
      </div>
    )
  return (
    <div className="stack body">
      {!recovery && (
        <div className="tabs">
          {[ClipboardPaste, FileUp, Files].map((Icon, i) => (
            <button key={i} disabled={busy} aria-pressed={mode === i} onClick={() => change(i)}>
              <Icon />
              {['粘贴导入', '文件导入', '同步包'][i]}
            </button>
          ))}
        </div>
      )}
      {mode === 0 ? (
        <>
          <p>在教务系统选中课表（含星期和节次），复制后粘贴到下方。</p>
          <textarea
            aria-label="课表内容"
            value={text}
            disabled={busy}
            placeholder={'粘贴网页表格或课程文本，例如\n高等数学 周一 第1-2节 1-16周 教室：A301 教师：陈老师'}
            onPaste={(e) => {
              const rich = e.clipboardData.getData('text/html')
              if (!/<table[\s>]/i.test(rich)) return
              e.preventDefault()
              setHtml(rich)
              setText(e.clipboardData.getData('text/plain') || '已粘贴网页表格')
            }}
            onChange={(e) => {
              setHtml('')
              setText(e.target.value)
            }}
          />
          {html && <small>已捕获网页表格，将优先使用原始表格结构。</small>}
        </>
      ) : (
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (e.dataTransfer.files.length) void parse(e.dataTransfer.files[0])
          }}
        >
          <FolderOpen />
          <b>{busy && !sharing ? '正在解析…' : isNativeApp() ? '从手机选择文件' : '选择文件或拖到这里'}</b>
          <small>{mode === 2 ? '本应用导出的 .json 文件' : 'PDF、HTML、XLSX、XLS、CSV · 最多 15 MB'}</small>
          {mode === 1 && <small>PDF 限 20 页，需能选中文字。扫描件请改用文字版。</small>}
          <input
            type="file"
            disabled={busy}
            accept={
              isNativeApp()
                ? '*/*'
                : mode === 2
                  ? '.json,application/json'
                  : '.pdf,application/pdf,.html,.htm,.xlsx,.xls,.csv,text/html,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            }
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void parse(file)
              e.target.value = ''
            }}
          />
        </label>
      )}
      <Warning text={error} />
      {feedback && <p role="status">{feedback}</p>}
      {mode !== 2 && (
        <div className="quick">
          <button className="link" disabled={busy} onClick={() => template()}>
            <Download />
            {sharing ? '处理中…' : '下载标准 CSV 模板'}
          </button>
          {isNativeApp() && (
            <button className="link" disabled={busy} onClick={() => template(true)}>
              保存模板到文件
            </button>
          )}
          <button
            className="link"
            disabled={busy}
            onClick={() => submit(store([{ ...sample(), id: id() }]), false)}
          >
            加载示例课表
          </button>
          <button className="link" disabled={busy} onClick={manual}>
            手动添加
          </button>
        </div>
      )}
      <footer>
        <button className="outline" onClick={close}>
          取消
        </button>
        {mode === 0 && (
          <button className="primary" disabled={busy} onClick={() => parse()}>
            {busy && !sharing ? '解析中…' : '开始解析'}
          </button>
        )}
      </footer>
    </div>
  )
}
