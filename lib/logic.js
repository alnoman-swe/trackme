// Pure helpers: no database, no Next. Tested in logic.test.js.
// Reaction keys stored in the DB; each has a 3D image at /emoji/<key>.png
export const REACTIONS = ['like', 'love', 'haha', 'party', 'fire', 'eyes']
export const ROLES = ['Dev', 'QA', 'Manager', 'Leader', 'Admin']

// An entry's text. Only empty list numbers ("1.") counts as not written.
export const MAX_ENTRY = 20000
export const isBlank = (body) => !body.replace(/^\s*\d+\.\s*$/gm, '').trim()

export function config(env = process.env) {
  return {
    tz: env.APP_TZ || undefined, // undefined = server timezone
    workDays: (env.WORK_DAYS || '1,2,3,4,5').split(',').map(Number),
    // padded so '9:00' compares correctly against '09:30'
    remindAt: (env.REMIND_AT || '18:00').padStart(5, '0'),
    summaryAt: (env.SUMMARY_AT || '20:00').padStart(5, '0'),
  }
}

// { day: 'YYYY-MM-DD', hhmm: 'HH:MM' } in the given timezone
export function nowParts(tz, now = new Date()) {
  const s = now.toLocaleString('sv-SE', { timeZone: tz }) // "2026-11-14 09:13:05"
  return { day: s.slice(0, 10), hhmm: s.slice(11, 16) }
}

// Round-trip check: V8 rolls '2026-02-31' over to March 3 instead of rejecting it.
export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
export const weekday = (day) => new Date(day + 'T00:00:00Z').getUTCDay()
export const isWorkDay = (day, workDays) => workDays.includes(weekday(day))

export function addDays(day, n) {
  const d = new Date(day + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// A day off: not a working day, or a past day on which nobody wrote (holiday).
export function isOff(day, today, wroteCount, workDays) {
  return !isWorkDay(day, workDays) || (day < today && wroteCount === 0)
}

// Which emails should have gone out by now today.
export function dueEmails(day, hhmm, cfg) {
  if (!isWorkDay(day, cfg.workDays)) return []
  return [hhmm >= cfg.remindAt && 'remind', hhmm >= cfg.summaryAt && 'summary'].filter(Boolean)
}

export const fmtDay = (day, opts = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' })

// Enter inside a "1. " list: continue with "2. ". Enter on an empty item ends the list.
// Returns { text, caret } or null to let the textarea do a normal newline.
export function continueList(text, caret) {
  const start = text.lastIndexOf('\n', caret - 1) + 1
  const m = /^(\s*)(\d+)\.(?!\d)( *)(.*)$/.exec(text.slice(start, caret))
  if (!m) return null
  if (!m[4].trim() && !text.slice(caret).split('\n')[0].trim()) {
    return { text: text.slice(0, start) + text.slice(caret), caret: start }
  }
  const add = `\n${m[1]}${Number(m[2]) + 1}.${m[3]}`
  return { text: text.slice(0, caret) + add + text.slice(caret), caret: caret + add.length }
}

// Admins: role Admin, or email listed in ADMIN_EMAILS (comma-separated).
export const isAdmin = (p) => {
  if (p?.role === 'Admin') return true
  const email = p?.email?.trim().toLowerCase()
  return !!email && (process.env.ADMIN_EMAILS ?? '').toLowerCase().split(',').map((s) => s.trim()).includes(email)
}

// ---- Release plans ----
// Keys match the Prisma enums; values are what people see. Object order = display order.
export const RELEASE_STATUS = { Planned: 'Planned', InProgress: 'In progress', AtRisk: 'At risk', Released: 'Released', Cancelled: 'Cancelled' }
export const ITEM_STATUS = { Todo: 'To do', InProgress: 'In progress', Review: 'In review', Blocked: 'Blocked', Done: 'Done' }

// Managers, Leaders and admins plan releases. Everyone else can move the status of items assigned to them.
export const canPlan = (p) => !!p && (p.role === 'Manager' || p.role === 'Leader' || isAdmin(p))

export function progress(items) {
  const done = items.filter((i) => i.status === 'Done').length
  return { done, total: items.length, pct: items.length ? Math.round((done / items.length) * 100) : 0 }
}

export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5)

// Days a release calendar shows: the Mon–Sun week holding `at`, or whole weeks covering its month.
export function calendarDays(view, at) {
  const monday = (d) => addDays(d, -((weekday(d) + 6) % 7))
  const first = view === 'week' ? monday(at) : monday(at.slice(0, 8) + '01')
  const end = view === 'week' ? addDays(first, 7) : addDays(at.slice(0, 8) + '01', 31).slice(0, 8) + '01'
  return Array.from({ length: Math.ceil(daysBetween(first, end) / 7) * 7 }, (_, i) => addDays(first, i))
}

// Countdown to a 'YYYY-MM-DD' day. tone: 'late' | 'soon' (within 3 days) | ''. Null when there is nothing to show.
export function dueIn(day, today, finished = false) {
  if (!day || finished) return null
  const d = daysBetween(today, day)
  if (d < 0) return { text: `${-d}d overdue`, tone: 'late' }
  if (d === 0) return { text: 'Due today', tone: 'soon' }
  return { text: d === 1 ? 'Tomorrow' : `${d} days left`, tone: d <= 3 ? 'soon' : '' }
}

// Open work first, soonest due first; done items sink to the bottom.
export const sortItems = (items) => [...items].sort((a, b) =>
  (a.status === 'Done') - (b.status === 'Done') || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.id - b.id)

// Calendar rows: each span ({ id, start, end }) gets the lowest free lane, so a release keeps the
// same row across the days it covers and its bar stays straight. Returns { id: lane }.
export function lanes(spans) {
  const ends = [], out = {}
  for (const s of [...spans].sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id)) {
    let l = ends.findIndex((e) => e < s.start)
    if (l < 0) l = ends.length
    ends[l] = s.end
    out[s.id] = l
  }
  return out
}

// Markdown release notes, ready to paste into Slack, GitHub or an email.
export function releaseNotes(r, items) {
  const name = [r.name, r.version].filter(Boolean).join(' ')
  const line = (i) => `- ${i.title}${i.assignee ? ` (${i.assignee})` : ''}`
  const done = items.filter((i) => i.status === 'Done')
  const open = items.filter((i) => i.status !== 'Done')
  return [
    `# ${name}`,
    [RELEASE_STATUS[r.status], r.target && `target ${fmtDay(r.target, { day: 'numeric', month: 'short', year: 'numeric' })}`, `${done.length}/${items.length} done`].filter(Boolean).join(' · '),
    r.goal && `\n${r.goal}`,
    done.length && `\n## Shipped\n${done.map(line).join('\n')}`,
    open.length && `\n## Still open\n${open.map((i) => `${line(i)} — ${ITEM_STATUS[i.status]}`).join('\n')}`,
  ].filter(Boolean).join('\n') + '\n'
}
