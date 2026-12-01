import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore, useCurrentTrip, type View } from '../store'
import { addDays } from '../utils'
import { downloadJson, readJsonFile } from '../share'
import { signIn, signOut } from '../auth'
import ShareDialog from './ShareDialog'
import AiDialog from './AiDialog'

const VIEWS: { key: View; label: string; icon: string }[] = [
  { key: 'board', label: '行程', icon: '🗓️' },
  { key: 'map', label: '地圖', icon: '🗺️' },
  { key: 'budget', label: '預算', icon: '💰' },
  { key: 'split', label: '分帳', icon: '🧾' },
  { key: 'docs', label: '票券', icon: '🎫' },
]

const SYNC_LABEL = {
  off: '',
  syncing: '同步中…',
  synced: '已同步',
  error: '同步失敗',
} as const

export default function Header() {
  const trip = useCurrentTrip()
  const { trips, view, setView, switchTrip, createTrip, deleteTrip, importTrip, user, syncState, syncError, pendingJoin, compact } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const moreRef = useRef<HTMLDetailsElement>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const isOwner = !trip.ownerId || trip.ownerId === user?.uid

  const onImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      importTrip(await readJsonFile(file))
    } catch (err) {
      alert(`匯入失敗：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const onDelete = () => {
    const shared = (trip.members?.length ?? 0) > 1
    const msg = isOwner
      ? `確定要刪除「${trip.name}」？${shared ? '共編成員也會失去這個行程。' : ''}此操作無法復原。`
      : `退出共編行程「${trip.name}」？`
    if (confirm(msg)) deleteTrip(trip.id)
  }

  const onSignOut = () => {
    if (confirm('登出後，這台裝置上的行程會清除（雲端資料保留）。確定登出？')) void signOut()
  }

  // Portaled: the header's backdrop-filter would otherwise trap position:fixed dialogs inside it.
  const dialogs = (
    <>
      {shareOpen && createPortal(<ShareDialog trip={trip} onClose={() => setShareOpen(false)} />, document.body)}
      {aiOpen && createPortal(<AiDialog onClose={() => setAiOpen(false)} />, document.body)}
    </>
  )

  const tabs = (
    <nav className="tabs" aria-label="功能分頁">
      {VIEWS.map((v) => (
        <button
          key={v.key}
          className={view === v.key ? 'active' : ''}
          onClick={() => setView(v.key)}
          title={v.label}
          aria-label={v.label}
          aria-current={view === v.key ? 'page' : undefined}
        >
          <span className="ic" aria-hidden="true">{v.icon}</span> <span className="lbl">{v.label}</span>
        </button>
      ))}
    </nav>
  )

  // Compact: one slim row so the day board gets the screen.
  if (compact) {
    const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`
    return (
      <header className="header compact">
        <span className="brand" title={`旅程手帳 · 版本 ${__BUILD_ID__}`}>
          <Logo />
        </span>
        <div className="compact-trip">
          <b title={trip.name}>{trip.name}</b>
          <small>
            {trip.days.length} 天 · {md(addDays(trip.startDate, 0))} → {md(addDays(trip.startDate, trip.days.length - 1))}
          </small>
        </div>
        {tabs}
        <button className="btn sm ai" onClick={() => setAiOpen(true)} title="用 Claude 產生行程" aria-label="用 Claude 產生行程">
          ✨
        </button>
        {dialogs}
      </header>
    )
  }

  return (
    <header className="header">
      <div className="brand" title={`版本 ${__BUILD_ID__}`}>
        <Logo />
        <span className="name">
          旅程手帳<small>Trip Planner · Par Avion</small>
        </span>
      </div>

      <div className="trip-meta">
        <select value={trip.id} onChange={(e) => switchTrip(e.target.value)} title="切換旅程" aria-label="切換旅程">
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.ownerId && t.ownerId !== user?.uid ? '（共編）' : ''}
            </option>
          ))}
        </select>
        <button className="btn sm" onClick={() => createTrip()} title="建立新旅程" aria-label="建立新旅程">
          ＋ <span className="lbl">新旅程</span>
        </button>
        <button className="btn sm ghost danger del" onClick={onDelete} title={isOwner ? '刪除此旅程' : '退出共編'}>
          {isOwner ? '刪除' : '退出'}
        </button>
      </div>

      {tabs}

      <div className="actions">
        <button className="btn sm ai" onClick={() => setAiOpen(true)} title="用 Claude 產生行程" aria-label="AI 產生行程">
          ✨ <span className="lbl">AI 產生</span>
        </button>
        <input ref={fileRef} type="file" accept="application/json" hidden onChange={onImport} />
        <button className="btn sm" onClick={() => fileRef.current?.click()} title="匯入 JSON">
          📥 <span className="lbl">匯入</span>
        </button>
        <button className="btn sm" onClick={() => downloadJson(trip)} title="匯出 JSON">
          📤 <span className="lbl">匯出</span>
        </button>
        <button className="btn sm" onClick={() => setShareOpen(true)} title="分享 / 邀請共編">
          🔗 <span className="lbl">分享</span>
        </button>
        <button className="btn sm" onClick={() => window.print()} title="列印">
          🖨️ <span className="lbl">列印</span>
        </button>
        {/* Phones: the secondary actions live in this menu instead of a row of buttons. */}
        <details className="more" ref={moreRef}>
          <summary className="btn sm" aria-label="更多功能">
            ⋯
          </summary>
          <div className="more-menu" onClick={() => moreRef.current?.removeAttribute('open')}>
            <button onClick={() => fileRef.current?.click()}>📥 匯入 JSON</button>
            <button onClick={() => downloadJson(trip)}>📤 匯出 JSON</button>
            <button onClick={() => setShareOpen(true)}>🔗 分享 / 邀請共編</button>
            <button onClick={() => window.print()}>🖨️ 列印</button>
            <button className="danger" onClick={onDelete}>
              🗑️ {isOwner ? '刪除此旅程' : '退出共編'}
            </button>
          </div>
        </details>
      </div>

      <div className="account">
        {user ? (
          <>
            <span className={`sync ${syncState}`} title={syncError ?? SYNC_LABEL[syncState]}>
              ● <span className="lbl">{SYNC_LABEL[syncState]}</span>
            </span>
            {user.photo ? (
              <img className="avatar" src={user.photo} alt="" referrerPolicy="no-referrer" title={`${user.name}\n${user.email}`} />
            ) : (
              <span className="avatar initial" title={user.email}>
                {user.name.slice(0, 1)}
              </span>
            )}
            <button className="btn sm ghost" onClick={onSignOut}>
              登出
            </button>
          </>
        ) : (
          <button className="btn sm primary" onClick={() => void signIn()} title={pendingJoin ? '登入後即可加入共編行程' : '登入後行程會同步到雲端'}>
            {pendingJoin ? '登入以加入共編' : 'Google 登入'}
          </button>
        )}
      </div>

      {dialogs}
    </header>
  )
}

function Logo() {
  return (
    <span className="logo" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9.2" />
        <circle cx="12" cy="12" r="6.6" strokeDasharray="1.2 1.8" />
        <path d="M15.2 8.8 13.1 13.1 8.8 15.2 10.9 10.9z" fill="currentColor" stroke="none" />
      </svg>
    </span>
  )
}
