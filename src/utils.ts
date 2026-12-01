import type { Activity, SpareGroup, Trip } from './types'
import { DAY_COLORS, DEFAULT_SPARE_GROUP, DEFAULT_SPARE_NAME } from './types'

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10)

/** Long random id for documents that live in a shared Firestore collection. */
export const longId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '')
    : Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join('')

/** "HH:MM" -> minutes since midnight */
export const toMinutes = (t: string): number => {
  const [h, m] = t.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** minutes since midnight -> "HH:MM" (clamped to 23:59) */
export const toTime = (mins: number): string => {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export const duration = (a: Pick<Activity, 'start' | 'end'>): number =>
  Math.max(0, toMinutes(a.end) - toMinutes(a.start))

export const formatDuration = (mins: number): string => {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h && m) return `${h}小時${m}分`
  if (h) return `${h}小時`
  return `${m}分`
}

export const addDays = (isoDate: string, n: number): Date => {
  const d = new Date(isoDate + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return d
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Index of the trip day that is today (local time), or -1 when the trip isn't under way. */
export const todayIndex = (trip: Pick<Trip, 'startDate' | 'days'>, now = new Date()): number => {
  const today = isoDate(now)
  for (let i = 0; i < trip.days.length; i++) if (isoDate(addDays(trip.startDate, i)) === today) return i
  return -1
}

export const formatDate = (d: Date): string =>
  `${d.getMonth() + 1}/${d.getDate()} (${WEEKDAYS[d.getDay()]})`

/** Currencies that are not written with cents in practice; everything else shows up to 2 decimals when there are any. */
const ZERO_DECIMAL = new Set(['TWD', 'JPY', 'KRW', 'VND', 'IDR', 'HUF', 'CLP', 'ISK', 'PHP', 'INR'])

/** "JPY 1,200"; "USD 12.5" (cents only for currencies that use them, and only when there are any). */
export const formatMoney = (n: number, currency: string): string => {
  const digits = ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2
  const v = Math.round(n * 10 ** digits) / 10 ** digits
  return `${currency} ${v.toLocaleString(undefined, { maximumFractionDigits: digits })}`
}

export const dayColor = (index: number): string => DAY_COLORS[index % DAY_COLORS.length]

/** Text colour for a label on a coloured fill: white or ink, whichever reads better (WCAG contrast). */
export const inkOn = (hex: string): string => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#fff'
  const lin = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const n = parseInt(m[1], 16)
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.061 ? '#fff' : '#1d1a15'
}

/** Activities of a day, sorted by start time. */
export const dayActivities = (trip: Trip, dayIndex: number): Activity[] => {
  const day = trip.days[dayIndex]
  if (!day) return []
  return day.activityIds
    .map((id) => trip.activities[id])
    .filter((a): a is Activity => Boolean(a))
}

/** Returns the set of activity ids that overlap in time with a neighbour in the same day. */
export const findConflicts = (activities: Activity[]): Set<string> => {
  const conflicts = new Set<string>()
  const sorted = [...activities].sort((a, b) => toMinutes(a.start) - toMinutes(b.start))
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]
    const cur = sorted[i]
    if (toMinutes(cur.start) < toMinutes(prev.end)) {
      conflicts.add(prev.id)
      conflicts.add(cur.id)
    }
  }
  return conflicts
}

/**
 * 備用景點 blocks of a trip for display: the stored groups, else the legacy single list as one
 * group, else one empty default block (so there is always somewhere to drop a card).
 */
export const spareGroupsOf = (trip: Trip): SpareGroup[] => {
  if (trip.spareGroups?.length) return trip.spareGroups
  if (trip.spare?.length) return [{ id: DEFAULT_SPARE_GROUP, name: DEFAULT_SPARE_NAME, activityIds: trip.spare }]
  return [{ id: DEFAULT_SPARE_GROUP, name: DEFAULT_SPARE_NAME, activityIds: [] }]
}

/** Activities of one 備用景點 block, dropping dangling ids. */
export const spareGroupActivities = (trip: Trip, group: SpareGroup): Activity[] =>
  group.activityIds.map((id) => trip.activities[id]).filter((a): a is Activity => Boolean(a))

/** All 備用景點 (no time slot), block by block. */
export const spareActivities = (trip: Trip): Activity[] => spareGroupsOf(trip).flatMap((g) => spareGroupActivities(trip, g))

/** Every activity that is actually on a day, in day order (spares are not plans, so not counted). */
export const plannedActivities = (trip: Trip): Activity[] => trip.days.flatMap((_, i) => dayActivities(trip, i))

export const tripTotalCost = (trip: Trip): number => plannedActivities(trip).reduce((sum, a) => sum + (a.cost || 0), 0)

export const dayCost = (trip: Trip, dayIndex: number): number =>
  dayActivities(trip, dayIndex).reduce((sum, a) => sum + (a.cost || 0), 0)

/** Haversine distance in km. */
export const distanceKm = (a: { lat: number; lng: number }, b: { lat: number; lng: number }): number => {
  const R = 6371
  const toRad = (x: number) => (x * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
