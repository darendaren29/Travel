import { useEffect, useId, useState } from 'react'
import { useStore, useCurrentTrip } from '../store'
import { CATEGORIES, CATEGORY_META, type Activity } from '../types'
import { duration, formatDuration, spareGroupsOf } from '../utils'
import { canNavigate, navLinks } from '../nav'
import { photoUrl, searchPlaces, useGooglePlaces, type PlaceHit } from '../places'
import Attachments from './Attachments'
import { useEscape } from '../useEscape'

export default function ActivityEditor() {
  const trip = useCurrentTrip()
  const {
    selectedActivityId,
    select,
    updateActivity,
    deleteActivity,
    duplicateActivity,
    moveActivity,
    moveToSpare,
    setView,
    pickingLocationFor,
    setPickingLocation,
  } = useStore()
  const activity = selectedActivityId ? trip.activities[selectedActivityId] : undefined

  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlaceHit[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    setQuery(activity?.location ?? '')
    setResults([])
  }, [activity?.id, activity?.location])
  // Esc closes the panel (hooks must run before the early return below).
  useEscape(() => select(null), Boolean(activity))
  // Ties each field label to its control, so screen readers announce it and a click on it focuses the control.
  const fid = useId()

  if (!activity) return null
  const a = activity
  const dayIndex = trip.days.findIndex((d) => d.activityIds.includes(a.id))
  const spare = dayIndex < 0 // kept as a 備用景點, no time slot
  const groups = spareGroupsOf(trip)
  const groupId = spare ? (groups.find((g) => g.activityIds.includes(a.id)) ?? groups[0]).id : null
  const patch = (p: Partial<Activity>) => updateActivity(a.id, p)

  const googleSearch = useGooglePlaces(trip.destination)

  const search = async () => {
    if (!query.trim()) return
    setSearching(true)
    try {
      // Bias towards somewhere already placed in this trip (the activity itself, else any located stop).
      const anchor = a.lat != null && a.lng != null ? a : Object.values(trip.activities).find((x) => x.lat != null && x.lng != null)
      const near = anchor && anchor.lat != null && anchor.lng != null ? { lat: anchor.lat, lng: anchor.lng } : undefined
      const hits = await searchPlaces(query, trip.destination, { near })
      setResults(hits)
      if (hits.length === 0) alert('找不到符合的地點，試試加上城市名稱。')
    } catch (e) {
      alert(`搜尋失敗：${e instanceof Error ? e.message : '請檢查網路連線'}`)
    } finally {
      setSearching(false)
    }
  }

  const pick = (r: PlaceHit) => {
    patch({ location: r.name, lat: r.lat, lng: r.lng, photo: r.photo })
    setQuery(r.name)
    setResults([])
  }

  /** Look the place up by name just to grab Google's photo (e.g. for AI-generated stops). */
  const fetchPhoto = async () => {
    const q = a.location || a.title
    setSearching(true)
    try {
      const anchor = a.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng } : undefined
      const hit = (await searchPlaces(q, trip.destination, { near: anchor })).find((h) => h.photo)
      if (hit) patch({ photo: hit.photo })
      else alert('Google 沒有這個地點的照片。')
    } catch (e) {
      alert(`取得照片失敗：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setSearching(false)
    }
  }

  const startPicking = () => {
    setPickingLocation(a.id)
    setView('map')
  }

  // No confirm: the board offers "復原" for a few seconds instead.
  const onDelete = () => deleteActivity(a.id)

  return (
    <aside className="panel">
      <div className="panel-head">
        <span>編輯活動</span>
        <button className="btn sm ghost" onClick={() => select(null)} title="關閉" aria-label="關閉編輯面板">
          ✕
        </button>
      </div>

      <div className="panel-body">
        {pickingLocationFor === a.id && (
          <div className="picking-banner">
            <span>請在地圖上點選位置…</span>
            <button className="btn sm" onClick={() => setPickingLocation(null)}>
              取消
            </button>
          </div>
        )}

        <div className="field">
          <label htmlFor={`${fid}-title`}>名稱</label>
          <input id={`${fid}-title`} value={a.title} onChange={(e) => patch({ title: e.target.value })} autoFocus />
        </div>

        <div className="field">
          <label>類別</label>
          <div className="cat-grid">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                className={a.category === c ? 'active' : ''}
                style={{ '--cat': CATEGORY_META[c].color } as React.CSSProperties}
                onClick={() => patch({ category: c })}
              >
                {CATEGORY_META[c].icon} {CATEGORY_META[c].label}
              </button>
            ))}
          </div>
        </div>

        {spare ? (
          <div className="spare-note">📌 備用景點不排時間。選一天（或把卡片拖到那天）就會排進行程。</div>
        ) : (
          <>
            <div className="row">
              <div className="field">
                <label htmlFor={`${fid}-start`}>開始</label>
                <input id={`${fid}-start`} type="time" value={a.start} onChange={(e) => patch({ start: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`${fid}-end`}>結束</label>
                <input id={`${fid}-end`} type="time" value={a.end} onChange={(e) => patch({ end: e.target.value })} />
              </div>
            </div>
            <div className="coords">時長：{formatDuration(duration(a))}</div>
          </>
        )}

        <div className="row">
          <div className="field">
            <label htmlFor={`${fid}-day`}>所屬天數</label>
            <select
              id={`${fid}-day`}
              value={spare ? `spare:${groupId}` : String(dayIndex)}
              onChange={(e) => {
                const v = e.target.value
                if (v.startsWith('spare:')) moveToSpare(a.id, v.slice(6))
                else moveActivity(a.id, Number(v), trip.days[Number(v)].activityIds.length)
              }}
            >
              {trip.days.map((_, i) => (
                <option key={i} value={i}>
                  第 {i + 1} 天
                </option>
              ))}
              {groups.map((g) => (
                <option key={g.id} value={`spare:${g.id}`}>
                  📌 {g.name}（不排時間）
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${fid}-cost`}>花費（{trip.currency}）</label>
            <input id={`${fid}-cost`} type="number" min={0} value={a.cost || ''} placeholder="0" onChange={(e) => patch({ cost: Number(e.target.value) || 0 })} />
          </div>
        </div>

        <div className="field">
          <label htmlFor={`${fid}-place`}>地點</label>
          <div className="row">
            <input
              id={`${fid}-place`}
              value={query}
              placeholder={googleSearch ? '輸入店名或景點（Google 搜尋）' : '輸入地名後搜尋'}
              onChange={(e) => setQuery(e.target.value)}
              onBlur={() => query !== a.location && patch({ location: query })}
              onKeyDown={(e) => e.key === 'Enter' && search()}
            />
            <button className="btn" style={{ flex: '0 0 auto' }} onClick={search} disabled={searching}>
              {searching ? '…' : '🔍 搜尋'}
            </button>
          </div>
          {results.length > 0 && (
            <div className="geo-results">
              {results.map((r, i) => (
                <button key={i} onClick={() => pick(r)}>
                  <b>{r.name}</b>
                  {r.address && r.address !== r.name && <span className="addr"> · {r.address}</span>}
                </button>
              ))}
            </div>
          )}
          <div className="row" style={{ alignItems: 'center' }}>
            <span className="coords">
              {a.lat != null && a.lng != null ? `📍 ${a.lat.toFixed(4)}, ${a.lng.toFixed(4)}` : '尚未設定座標'}
            </span>
            <button className="btn sm" style={{ flex: '0 0 auto' }} onClick={startPicking}>
              🗺️ 地圖點選
            </button>
            {a.lat != null && (
              <button className="btn sm ghost" style={{ flex: '0 0 auto' }} onClick={() => patch({ lat: undefined, lng: undefined })}>
                清除
              </button>
            )}
          </div>
        </div>

        <Attachments activity={a} />

        {googleSearch && (
          <div className="field">
            <label>照片</label>
            <div className="photo-row">
              {a.photo ? (
                <>
                  <img className="photo-preview" src={photoUrl(a.photo, 400)} alt="" />
                  <button className="btn sm ghost" onClick={() => patch({ photo: undefined })}>
                    移除
                  </button>
                </>
              ) : (
                <button className="btn sm" onClick={() => void fetchPhoto()} disabled={searching || !(a.location || a.title)}>
                  📷 從 Google 取得照片
                </button>
              )}
            </div>
          </div>
        )}

        {canNavigate(a) && (
          <div className="field">
            <label>在地圖開啟</label>
            <div className="nav-row">
              {navLinks(trip, a).map((l) => (
                <a key={l.key} className="btn sm" href={l.url} target="_blank" rel="noopener noreferrer">
                  📍 {l.name}
                </a>
              ))}
            </div>
          </div>
        )}

        <div className="field">
          <label htmlFor={`${fid}-notes`}>備註</label>
          <textarea id={`${fid}-notes`} value={a.notes ?? ''} onChange={(e) => patch({ notes: e.target.value })} placeholder="訂位代號、注意事項…" />
        </div>
      </div>

      <div className="panel-foot">
        <button className="btn" onClick={() => duplicateActivity(a.id)}>
          ⧉ 複製
        </button>
        <button className="btn danger" style={{ marginLeft: 'auto' }} onClick={onDelete} title="刪除後幾秒內可復原">
          🗑 刪除
        </button>
      </div>
    </aside>
  )
}
