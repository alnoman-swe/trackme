import { ITEM_STATUS, RELEASE_STATUS, dueIn, fmtDay } from '../../lib/logic.js'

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

export function Options({ labels }) {
  return Object.entries(labels).map(([k, v]) => <option key={k} value={k}>{v}</option>)
}
