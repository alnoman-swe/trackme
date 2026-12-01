import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma, toDay } from '../../../lib/db.js'
import { getMe } from '../../../lib/me.js'
import { ITEM_STATUS, RELEASE_STATUS, canPlan, config, dueIn, nowParts, progress, releaseNotes, sortItems } from '../../../lib/logic.js'
import { addItems, deleteItem, deleteRelease, updateItem, updateRelease } from '../../actions.js'
import { AutoSave, ConfirmButton, CopyButton, EnterTextarea } from '../../ui.js'
import Shell, { Avatar, Icon } from '../../shell.js'
import { Bar, Due, Options, PersonSelect } from '../parts.js'

const SHOW = { all: 'All', open: 'Open', mine: 'Mine' }

export default async function ReleasePage({ params, searchParams }) {
  const me = await getMe()
  if (!me) return <Shell />
  const { id } = await params
  const q = await searchParams
  const r = /^\d+$/.test(id) && await prisma.release.findUnique({ where: { id: Number(id) }, include: { items: { include: { assignee: true } } } })
  if (!r) notFound()
  const people = await prisma.person.findMany({ orderBy: { name: 'asc' } })

  const today = nowParts(config().tz).day
  const planner = canPlan(me)
  const day = (d) => d && toDay(d)
  const items = sortItems(r.items.map((i) => ({ ...i, due: day(i.due_day) })))
  const p = progress(items)
  const finished = r.status === 'Released' || r.status === 'Cancelled'
  const open = items.filter((i) => i.status !== 'Done')
  const blocked = open.filter((i) => i.status === 'Blocked').length
  const late = open.filter((i) => i.due && i.due < today).length

  const show = SHOW[q.show] ? q.show : 'all'
  const shown = show === 'open' ? open : show === 'mine' ? items.filter((i) => i.assignee_id === me.id) : items
  const counts = { all: items.length, open: open.length, mine: items.filter((i) => i.assignee_id === me.id).length }
  const notes = releaseNotes({ ...r, target: day(r.target_day) }, items.map((i) => ({ ...i, assignee: i.assignee?.name })))

  return (
    <Shell active="releases">
      <p className="crumb"><Link href="/releases"><Icon name="left" />Releases</Link></p>

      <AutoSave action={updateRelease.bind(null, r.id)} className="rel-form">
        <fieldset disabled={!planner}>
          <div className="rel-title">
            <input name="name" defaultValue={r.name} title={r.name} aria-label="Release name" required maxLength={120} />
            <input name="version" defaultValue={r.version} placeholder="Version" aria-label="Version" maxLength={40} />
            <select key={r.status} name="status" defaultValue={r.status} data-s={r.status} className="pill" aria-label="Release status"><Options labels={RELEASE_STATUS} /></select>
          </div>
          <div className="props">
            <label><span>Owner</span><PersonSelect name="owner_id" people={people} value={r.owner_id} none="Nobody" /></label>
            <label><span>Start</span><input type="date" name="start_day" defaultValue={day(r.start_day) ?? ''} /></label>
            <label><span>Target</span><input type="date" name="target_day" defaultValue={day(r.target_day) ?? ''} /></label>
            <Due day={day(r.target_day)} today={today} finished={finished} />
          </div>
          <textarea name="goal" defaultValue={r.goal} placeholder={planner ? 'Add a goal: what this release is for…' : 'No goal written'} aria-label="Goal" maxLength={5000} />
        </fieldset>
        {planner && <p className="hint"><Icon name="pencil" />Click any field to edit. Changes save automatically. <span className="saving" aria-live="polite" /></p>}
      </AutoSave>

      <section className="stats">
        <b>{p.pct}%</b>
        <Bar p={p} />
        <span className="muted">{p.done} of {p.total} done</span>
        {blocked > 0 && <span className="due" data-tone="late">{blocked} blocked</span>}
        {late > 0 && !finished && <span className="due" data-tone="late">{late} late</span>}
        <span className="actions">
          <CopyButton text={notes}><Icon name="copy" />Copy notes</CopyButton>
          {planner && (
            <form action={deleteRelease.bind(null, r.id)}>
              <ConfirmButton className="ghost danger" message={`Delete “${r.name}” and its ${items.length} items? This can't be undone.`}><Icon name="trash" />Delete</ConfirmButton>
            </form>
          )}
        </span>
      </section>

      <div className="toolbar-row">
        <span className="seg" role="group" aria-label="Show">
          {Object.entries(SHOW).map(([k, v]) => (
            <Link key={k} href={k === 'all' ? `/releases/${r.id}` : `/releases/${r.id}?show=${k}`} aria-current={show === k ? 'page' : undefined} scroll={false}>
              {v} <small>{counts[k]}</small>
            </Link>
          ))}
        </span>
      </div>

      {planner && (
        <form action={addItems.bind(null, r.id)} className="add-row">
          <Icon name="plus" />
          <EnterTextarea name="titles" rows={1} required maxLength={20000} aria-label="New items"
            placeholder="Add an item and press Enter. Paste a list to add many." />
          <PersonSelect name="assignee_id" people={people} value={null} aria-label="Assignee" />
          <input type="date" name="due_day" aria-label="Due date" />
          <button className="primary">Add</button>
        </form>
      )}

      {!items.length ? (
        <p className="empty">{planner ? 'No items yet. Add what this release will ship above.' : 'No items planned yet.'}</p>
      ) : (
        <div className="items">
          <div className="items-head" aria-hidden="true"><span>Status</span><span>Item</span><span>Assignee</span><span>Due</span><span /></div>
          {shown.map((i) => <Item key={i.id} i={i} me={me} planner={planner} people={people} today={today} />)}
          {!shown.length && <p className="empty">Nothing here. <Link href={`/releases/${r.id}`}>Show all items</Link></p>}
        </div>
      )}
    </Shell>
  )
}

// One item. Planners edit every field; the assignee can move the status; everyone else reads.
// Fields look like plain text and become inputs on hover/focus, so the list stays calm.
function Item({ i, me, planner, people, today }) {
  const canMove = planner || i.assignee_id === me.id
  const due = dueIn(i.due, today, i.status === 'Done')
  return (
    <div className="item" data-s={i.status}>
      <AutoSave action={updateItem.bind(null, i.id)}>
        <select key={i.status} name="status" defaultValue={i.status} data-s={i.status} className="pill c-status" disabled={!canMove} aria-label="Status"><Options labels={ITEM_STATUS} /></select>
        <input name="title" defaultValue={i.title} title={i.title} className="c-title" disabled={!planner} required maxLength={200} aria-label="Title" />
        <span className="c-who">
          {i.assignee ? <Avatar person={i.assignee} /> : <span className="nobody" />}
          <PersonSelect name="assignee_id" people={people} value={i.assignee_id} disabled={!planner} aria-label="Assignee" />
        </span>
        <span className="c-due" data-tone={due?.tone || undefined}>
          <input type="date" name="due_day" defaultValue={i.due ?? ''} disabled={!planner} aria-label="Due date" />
          {due && <small>{due.text}</small>}
        </span>
      </AutoSave>
      <span className="c-del">
        {planner && (
          <form action={deleteItem.bind(null, i.id)}>
            <ConfirmButton className="x" message={`Delete “${i.title}”?`} aria-label={`Delete ${i.title}`} title="Delete item"><Icon name="trash" /></ConfirmButton>
          </form>
        )}
      </span>
    </div>
  )
}
