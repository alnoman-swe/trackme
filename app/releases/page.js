import Link from 'next/link'
import { prisma, toDay } from '../../lib/db.js'
import { getMe } from '../../lib/me.js'
import { addDays, calendarDays, canPlan, config, isDay, nowParts, progress } from '../../lib/logic.js'
import { createRelease } from '../actions.js'
import Shell, { Icon } from '../shell.js'
import { Badge, Due } from './parts.js'
import { Calendar, List } from './views.js'

const SHIPPED = ['Released', 'Cancelled']
const VIEWS = { list: 'List', month: 'Month', week: 'Week' }

export default async function Releases({ searchParams }) {
  const me = await getMe()
  if (!me) return <Shell />
  const sp = await searchParams
  const view = VIEWS[sp.view] ? sp.view : 'list'
  const today = nowParts(config().tz).day
  const at = isDay(sp.at) ? sp.at : today
  const href = (v, d) => `/releases${v === 'list' ? '' : `?view=${v}${d && d !== today ? `&at=${d}` : ''}`}`
  const day = (d) => d && toDay(d)

  const all = (await prisma.release.findMany({
    include: { owner: true, items: { include: { assignees: { select: { id: true } } } } },
    orderBy: [{ target_day: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }],
  })).map((r) => {
    const finished = SHIPPED.includes(r.status)
    const open = finished ? [] : r.items.filter((i) => i.status !== 'Done') // finished: no blocked/late nagging
    return {
      ...r, finished, p: progress(r.items), start: day(r.start_day), target: day(r.target_day),
      blocked: open.filter((i) => i.status === 'Blocked').length,
      late: open.filter((i) => i.due_day && day(i.due_day) < today).length,
    }
  })
  const active = all.filter((r) => !r.finished)
  const shipped = all.filter((r) => r.finished).reverse()
  const mine = active
    .flatMap((r) => r.items.filter((i) => i.assignees.some((a) => a.id === me.id) && i.status !== 'Done').map((i) => ({ ...i, release: r, due: day(i.due_day) })))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))

  return (
    <Shell active="releases">
      <header className="top">
        <div>
          <h1>Releases</h1>
          <p className="count">{active.length} active · {shipped.length} shipped</p>
        </div>
        {canPlan(me) && (
          <>
            <button className="primary big" popoverTarget="new-release"><Icon name="plus" />New release</button>
            {/* Native popover: closes on Esc or a click outside, no JS needed */}
            <form id="new-release" popover="auto" action={createRelease} className="sheet">
              <h2><Icon name="rocket" />New release</h2>
              <label className="full">Name <input name="name" placeholder="e.g. Checkout revamp" required maxLength={120} /></label>
              <label>Version <input name="version" placeholder="e.g. v2.4" maxLength={40} /></label>
              <label>Start <input type="date" name="start_day" /></label>
              <label>Target <input type="date" name="target_day" /></label>
              <label className="full">Goal <textarea name="goal" placeholder="What this release is for (optional)" maxLength={5000} rows={3} /></label>
              <div className="full sheet-foot">
                <button type="button" popoverTarget="new-release" popoverTargetAction="hide">Cancel</button>
                <button className="primary">Create release</button>
              </div>
            </form>
          </>
        )}
      </header>

      {mine.length > 0 && (
        <section className="plate" aria-label="Assigned to you">
          <h2>Assigned to you <span className="muted">{mine.length}</span></h2>
          <ul>
            {mine.slice(0, 5).map((i) => (
              <li key={i.id}>
                <Badge s={i.status} />
                <Link href={`/releases/${i.release.id}?show=mine`} data-tip={`${i.title} · ${i.release.name}`}>{i.title}</Link>
                <span className="muted">{i.release.name}</span>
                <Due day={i.due} today={today} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="toolbar-row">
        <span className="seg" role="group" aria-label="View">
          {Object.entries(VIEWS).map(([k, v]) => (
            <Link key={k} href={href(k, at)} aria-current={view === k ? 'page' : undefined}>{v}</Link>
          ))}
        </span>
      </div>

      {view === 'list' ? (
        <>
          {active.length ? <List releases={active} today={today} /> : (
            <p className="empty">No active releases. {canPlan(me) ? 'Hit “New release” to plan one.' : 'Managers and leaders can plan one.'}</p>
          )}
          {shipped.length > 0 && (
            <details className="shipped">
              <summary>Shipped and cancelled <span className="muted">{shipped.length}</span></summary>
              <List releases={shipped} today={today} />
            </details>
          )}
        </>
      ) : (() => {
        const week = view === 'week'
        const first = at.slice(0, 8) + '01'
        const step = (n) => week ? addDays(at, 7 * n) : (n < 0 ? addDays(first, -1) : addDays(first, 31)).slice(0, 8) + '01'
        return (
          <Calendar releases={all.filter((r) => r.status !== 'Cancelled')} days={calendarDays(view, at)} today={today} at={at} week={week}
            nav={{ prev: href(view, step(-1)), next: href(view, step(1)), today: href(view, today) }} weekHref={(d) => href('week', d)} />
        )
      })()}
    </Shell>
  )
}
