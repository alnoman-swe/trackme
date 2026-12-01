import Link from 'next/link'
import { RELEASE_STATUS, daysBetween, fmtDay, lanes } from '../../lib/logic.js'
import { Avatar } from '../shell.js'
import { Bar, Dates, Due, ReleaseBadge } from './parts.js'

// Each release arrives pre-computed by the page: { ...r, p, start, target, blocked, late, finished }.
const label = (r) => [r.name, r.version].filter(Boolean).join(' ')
const short = (d) => fmtDay(d, { day: 'numeric', month: 'short' })

// One row per release. Long names are cut with … and shown in full on hover.
export function List({ releases, today }) {
  return (
    <ul className="rel-list">
      {releases.map((r) => (
        <li key={r.id} data-s={r.status}>
          <Link href={`/releases/${r.id}`} className="rel-name" data-tip={label(r)}>
            <b>{r.name}</b>{r.version && <span className="ver">{r.version}</span>}
          </Link>
          <ReleaseBadge s={r.status} />
          <span className="rel-prog"><Bar p={r.p} /><small>{r.p.total ? `${r.p.done}/${r.p.total}` : '—'}</small></span>
          <span className="rel-when"><Dates start={r.start} target={r.target} /><Due day={r.target} today={today} finished={r.finished} /></span>
          <span className="rel-flags">
            {r.blocked > 0 && <span className="due" data-tone="late">{r.blocked} blocked</span>}
            {r.late > 0 && <span className="due" data-tone="late">{r.late} late</span>}
          </span>
          <span className="rel-owner">{r.owner && <span data-tip={r.owner.name}><Avatar person={r.owner} /></span>}</span>
        </li>
      ))}
    </ul>
  )
}

// Month or week grid. Each release is one bar from start to target; it keeps the same row
// (lane) on every day it covers, so bars stay straight. A release with one date is a one-day mark.
export function Calendar({ releases, days, today, at, week, nav, weekHref }) {
  const month = at.slice(0, 7)
  const [first, last] = [days[0], days.at(-1)]
  const spans = releases
    .map((r) => {
      const [a, b] = [r.start ?? r.target, r.target ?? r.start].sort()
      return { r, start: a, end: b }
    })
    .filter((s) => s.start && s.start <= last && s.end >= first)
  // Rows are packed per week row: bars only run inside a week anyway, and it leaves fewer gaps.
  const weeks = Array.from({ length: days.length / 7 }, (_, w) => {
    const [a, b] = [days[w * 7], days[w * 7 + 6]]
    const here = spans.filter((s) => s.start <= b && s.end >= a).map((s) => ({ ...s, from: s.start < a ? a : s.start, to: s.end > b ? b : s.end }))
    const lane = lanes(here.map((s) => ({ id: s.r.id, start: s.from, end: s.to })))
    const rows = here.length ? Math.max(...Object.values(lane)) + 1 : 0
    return { days: days.slice(w * 7, w * 7 + 7), here, lane, shown: week ? rows : Math.min(rows, 4) } // month cells stay a fixed height
  })
  const undated = releases.filter((r) => !r.start && !r.target).length

  return (
    <>
      <div className="cal-nav">
        <span className="seg">
          <Link href={nav.prev} aria-label={week ? 'Previous week' : 'Previous month'}>‹</Link>
          <Link href={nav.today}>Today</Link>
          <Link href={nav.next} aria-label={week ? 'Next week' : 'Next month'}>›</Link>
        </span>
        <b>{week ? `${short(days[0])} – ${fmtDay(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}` : fmtDay(at, { month: 'long', year: 'numeric' })}</b>
      </div>

      <div className={`cal${week ? ' cal-week' : ''}`}>
        {days.slice(0, 7).map((d) => <div key={d} className="cal-dow">{fmtDay(d, { weekday: 'short' })}</div>)}
        {weeks.flatMap(({ days: row, here, lane, shown }) => row.map((d) => {
          const onDay = here.filter((s) => s.from <= d && d <= s.to)
          const more = onDay.filter((s) => lane[s.r.id] >= shown).length
          return (
            <div key={d} className="cal-day" data-today={d === today || undefined} data-out={(!week && d.slice(0, 7) !== month) || undefined}>
              <span className="cal-num">{week && <small>{fmtDay(d, { weekday: 'short' })} </small>}{fmtDay(d, { day: 'numeric' })}</span>
              {Array.from({ length: shown }, (_, l) => {
                const s = onDay.find((x) => lane[x.r.id] === l)
                if (!s) return <span key={l} className="cal-gap" />
                const head = d === s.from // where the bar starts in this week row: the name runs along its whole length
                return (
                  <Link key={l} href={`/releases/${s.r.id}`} className="cal-bar" data-s={s.r.status} data-head={head || undefined} data-tail={d === s.to || undefined}
                    data-cut-l={(head && s.from !== s.start) || undefined} data-cut-r={(d === s.to && s.to !== s.end) || undefined}
                    style={head ? { '--n': daysBetween(s.from, s.to) + 1 } : undefined}
                    data-tip={`${label(s.r)} · ${RELEASE_STATUS[s.r.status]} · ${short(s.start)}${s.start !== s.end ? ` → ${short(s.end)}` : ''}`}>
                    <span>{s.r.name}</span>
                  </Link>
                )
              })}
              {more > 0 && <Link href={weekHref(d)} className="cal-more">+{more} more</Link>}
            </div>
          )
        }))}
      </div>

      {/* Phones: bars are too thin to read, so the same releases follow as a list */}
      <ul className="cal-agenda">
        {spans.sort((a, b) => a.start.localeCompare(b.start)).map((s) => (
          <li key={s.r.id} data-s={s.r.status}>
            <Link href={`/releases/${s.r.id}`}>{label(s.r)}</Link>
            <span className="muted">{short(s.start)}{s.start !== s.end && ` → ${short(s.end)}`}</span>
            <ReleaseBadge s={s.r.status} />
          </li>
        ))}
      </ul>
      {!spans.length && <p className="empty">No releases {week ? 'this week' : 'this month'}.</p>}
      {undated > 0 && <p className="muted cal-note">{undated} release{undated > 1 ? 's have' : ' has'} no dates yet, so {undated > 1 ? 'they are' : 'it is'} only in the List view.</p>}
    </>
  )
}
