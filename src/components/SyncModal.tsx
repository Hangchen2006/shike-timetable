import { useImperativeHandle, useState, type Ref } from 'react'
import { Cloud, RefreshCw } from 'lucide-react'
import { isNativeApp } from '../platform/runtime'
import { publicHttp } from '../core/syncStore'
import { hasCloudDefault, isCustomServer, resolvedDefaultUrl } from '../core/syncConfig'
import { type Registration, type SyncClient, testHealth } from '../core/syncClient'
import { Warning } from './Modal'

export function SyncModal({
  client,
  close,
  ref,
}: {
  client: SyncClient
  close: () => void
  ref: Ref<{ back: () => void }>
}) {
  const { account: a, pending } = client
  const [address, setAddress] = useState(a.serverUrl)
  const manual = isNativeApp() && !hasCloudDefault
  const [expanded, setExpanded] = useState(manual)
  const [username, setName] = useState(a.username)
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [register, setRegister] = useState(false)
  const [policy, setPolicy] = useState<Registration>()
  const [invite, setInvite] = useState('')
  const [confirmExit, setExit] = useState(false)
  const [clear, setClear] = useState(false)
  const [message, show] = useState('')
  const [error, warn] = useState('')
  const [working, setWorking] = useState(false)
  const busy = working || client.busy
  async function run(work: () => Promise<unknown>) {
    if (busy) return
    setWorking(true)
    warn('')
    show('')
    try {
      await work()
    } catch (err) {
      warn(err instanceof Error ? err.message : '操作失败，请重试')
    } finally {
      setWorking(false)
    }
  }
  const cancel = () =>
    run(async () => {
      await client.choose('cancel')
      close()
    })
  useImperativeHandle(ref, () => ({
    back() {
      if (working) return
      if (pending) void cancel()
      else if (confirmExit) setExit(false)
      else close()
    },
  }))
  function changeAddress(value: string) {
    setAddress(value)
    setPolicy(undefined)
    setRegister(false)
    setInvite('')
    setPassword('')
    setRepeat('')
    show('')
    warn('')
  }
  async function toggleRegistration() {
    setRepeat('')
    setInvite('')
    if (!register) {
      const { registration } = await testHealth(address)
      setPolicy(registration)
    }
    setRegister(!register)
  }
  async function submit() {
    if (register && policy === 'closed') return
    if (!/^[\w.@-]{3,32}$/.test(username.trim())) throw new Error('用户名限 3–32 位字母、数字或 _.@-')
    if (password.length < 8 || password.length > 64) throw new Error('密码需为 8–64 位')
    if (register && password !== repeat) throw new Error('两次输入的密码不一致')
    if (
      await client.login(
        address,
        username.trim(),
        password,
        register,
        policy === 'invite' ? invite : undefined,
      )
    )
      close()
    setPassword('')
    setRepeat('')
    setInvite('')
  }
  if (pending)
    return (
      <div className="body stack">
        <h3>
          {pending.cloud.timetables.length ? '检测到本机与云端均有课表' : '要将本机课表上传到这个账号吗？'}
        </h3>
        <p>
          本机 {client.data.timetables.length} 套 · 云端 {pending.cloud.timetables.length} 套（
          {pending.session.user.username}）
        </p>
        <p>合并会上传本机课表，有差异的同一课表会保留本机副本。选择覆盖会移除原有本机课表。</p>
        <Warning text={error} />
        <button
          disabled={busy}
          className="primary"
          onClick={() =>
            run(async () => {
              await client.choose('merge')
              close()
            })
          }
        >
          合并两端课表（推荐）
        </button>
        <button
          disabled={busy}
          className="outline"
          onClick={() =>
            run(async () => {
              await client.choose('replace')
              close()
            })
          }
        >
          使用云端课表覆盖本机
        </button>
        <button disabled={busy} onClick={cancel}>
          取消登录
        </button>
      </div>
    )
  if (confirmExit)
    return (
      <div className="body stack">
        <h3>退出登录？</h3>
        <p>默认保留本机课表，其他设备仍可正常同步。</p>
        <Warning text={error || (a.dirty ? '本机还有未同步的改动，清空后无法恢复。' : '')} />
        <label className="check">
          <input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} />
          同时清空本机课表（适合公用电脑）
        </label>
        <footer>
          <button disabled={busy} onClick={() => setExit(false)}>
            取消
          </button>
          <button
            className="danger"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await client.logout(clear)
                close()
              })
            }
          >
            确认退出
          </button>
        </footer>
      </div>
    )
  if (a.token)
    return (
      <div className="body stack">
        <section className="sync-summary">
          <Cloud />
          <div>
            <h3>{a.username}</h3>
            {isCustomServer(a.serverUrl) && <small>已连接自定义服务器</small>}
          </div>
        </section>
        <div>
          <strong>
            <i className={'sync-dot ' + client.status} />
            {client.label}
          </strong>
          <p>上次同步　{a.lastSyncedAt ? new Date(a.lastSyncedAt).toLocaleString() : '暂无'}</p>
        </div>
        <Warning text={a.lastError || ''} />
        <button className="primary" disabled={busy} onClick={client.syncNow}>
          <RefreshCw />
          立即同步
        </button>
        <button disabled={busy} onClick={() => setExit(true)}>
          退出登录
        </button>
        <details className="sync-details">
          <summary>同步详情</summary>
          <p>{a.serverUrl}</p>
          <p>云端版本　{a.lastSyncedRevision}</p>
        </details>
      </div>
    )
  const expired = !!a.lastError
  return (
    <form
      className="body stack sync-form"
      onSubmit={(e) => {
        e.preventDefault()
        void run(submit)
      }}
    >
      <section className="sync-summary">
        <Cloud />
        <h3>{register ? '注册拾课账号' : '登录拾课账号，多端自动同步课表'}</h3>
      </section>
      {!manual && isCustomServer(address) && <small className="sync-target">自定义服务器 · {address}</small>}
      <label>
        用户名
        <input
          autoComplete="username"
          autoCapitalize="none"
          placeholder="3–32 位字母、数字或 _.@-"
          value={username}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        密码
        <input
          type="password"
          autoComplete={register ? 'new-password' : 'current-password'}
          placeholder="8–64 位，请勿复用其他密码"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {register && (
        <label>
          确认密码
          <input
            type="password"
            autoComplete="new-password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
          />
        </label>
      )}
      {register && policy === 'invite' && (
        <label>
          注册邀请码
          <input
            type="password"
            autoComplete="off"
            value={invite}
            onChange={(e) => setInvite(e.target.value)}
          />
        </label>
      )}
      {register && policy === 'closed' && <Warning text="当前服务器已关闭新用户注册，请直接登录已有账号" />}
      {publicHttp(address) && <Warning text="公网 HTTP 传输未加密，建议使用 HTTPS。" />}
      <Warning text={error || a.lastError || ''} />
      <footer>
        <button type="button" className="link" disabled={busy} onClick={() => run(toggleRegistration)}>
          {register ? '返回登录' : '注册账号'}
        </button>
        <button className="primary" type="submit" disabled={busy || (register && policy === 'closed')}>
          {working ? '请稍候…' : register ? '注册并登录' : expired ? '重新登录' : '登录'}
        </button>
      </footer>
      <details
        className={manual ? 'sync-details manual-server' : 'sync-details'}
        open={expanded}
        onToggle={(e) => setExpanded(e.currentTarget.open)}
      >
        <summary>{manual ? '同步服务器地址' : '高级：自定义同步服务器'}</summary>
        <div className="stack">
          {manual && (
            <small>当前为通用包，尚未内置云端地址。请手动填写，或用 build:cloud 内置阿里云地址后免填。</small>
          )}
          <input
            aria-label="同步服务器地址"
            placeholder="https://sync.example.com"
            autoCapitalize="none"
            disabled={busy}
            value={address}
            onChange={(e) => changeAddress(e.target.value)}
          />
          <small>测试成功后会记住此地址。请只使用你信任的服务器。</small>
          <button
            type="button"
            className="outline"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const { url, registration } = await testHealth(address)
                client.selectServer(url)
                setAddress(url)
                setPolicy(registration)
                show('连接成功')
              })
            }
          >
            测试连接
          </button>
          {!manual && address !== resolvedDefaultUrl() && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  client.selectServer(resolvedDefaultUrl())
                  changeAddress(resolvedDefaultUrl())
                  show('已恢复默认地址')
                })
              }
            >
              恢复默认地址
            </button>
          )}
          {message && <strong role="status">{message}</strong>}
        </div>
      </details>
    </form>
  )
}
