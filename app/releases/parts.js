import { ITEM_STATUS, RELEASE_STATUS, dueIn, fmtDay } from '../../lib/logic.js'
import { Avatar } from '../shell.js'

// Small pieces shared by the release list and a release's page.
const short = (d) => fmtDay(d, { day: 'numeric', month: 'short' })

export const Badge = ({ s, labels = ITEM_STATUS }) => <span className="badge" data-s={s}>{labels[s]}</span>
export const ReleaseBadge = ({ s }) => <Badge s={s} labels={RELEASE_STATUS} />

export const Bar = ({ p }) => (
  <div className="bar" title={`${p.done} of ${p.total} done`}>
    <span style={{ width: `${p.pct}%` }} />
  </div>
)

export function Due({ day, today, finished }) {
  const d = dueIn(day, today, finished)
  return d && <span className="due" data-tone={d.tone}>{d.text}</span>
}

export function Dates({ start, target }) {
  if (!start && !target) return <span className="muted">No dates yet</span>
  return <span className="dates">{start ? short(start) : '…'} → {target ? short(target) : '…'}</span>
}

// Inactive people stay listed only while something still points at them.
export function PersonSelect({ people, value, none = 'Unassigned', ...props }) {
  return (
    <select key={value ?? ''} defaultValue={value ?? ''} {...props}>
      <option value="">{none}</option>
      {people.filter((p) => p.active || p.id === value).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
}

// Pick any number of people: a native <details> dropdown of checkboxes, no JS.
export function PeoplePicker({ people, value = [], name = 'assignee_ids', disabled }) {
  const picked = people.filter((p) => value.includes(p.id))
  return (
    <details className="who-pick">
      <summary title="Assignees">
        {picked.length ? picked.slice(0, 3).map((p) => <Avatar key={p.id} person={p} />) : <span className="nobody" />}
        <span>{picked.length ? picked.map((p) => p.name).join(', ') : 'Unassigned'}</span>
      </summary>
      <div className="who-menu">
        {people.filter((p) => p.active || value.includes(p.id)).map((p) => (
          <label key={p.id}><input type="checkbox" name={name} value={p.id} defaultChecked={value.includes(p.id)} disabled={disabled} />{p.name}</label>
        ))}
      </div>
    </details>
  )
}

export function Options({ labels }) {
  return Object.entries(labels).map(([k, v]) => <option key={k} value={k}>{v}</option>)
}
