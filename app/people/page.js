import { prisma } from '../../lib/db.js'
import { config, fmtDay, nowParts } from '../../lib/logic.js'
import { canEditPeople, getMe } from '../../lib/me.js'
import { deletePerson, revokeToken, savePerson } from '../actions.js'
import { isAdmin } from '../../lib/logic.js'
import { ConfirmButton, NewToken } from '../ui.js'
import Shell, { Icon, PersonFields, Tile } from '../shell.js'

const SHORT = { day: 'numeric', month: 'short', year: 'numeric' }

export default async function People() {
  const cfg = config()
  const me = await getMe()
  const canEdit = canEditPeople(me)
  const people = await prisma.person.findMany({ orderBy: [{ active: 'desc' }, { name: 'asc' }] })
  const tokens = me ? await prisma.apiToken.findMany({ where: { person_id: me.id }, orderBy: { id: 'asc' } }) : []
  const on = (date) => fmtDay(nowParts(cfg.tz, date).day, SHORT)
  return (
    <Shell active="people">
      <header className="top">
        <div>
          <h1>People</h1>
          <p className="count">
            Anyone without an entry gets a reminder email at {cfg.remindAt}. Admins get the list of who wrote at {cfg.summaryAt}.
            {!canEdit && ' Only admins can change this list.'}
          </p>
        </div>
      </header>
      <fieldset className="people" disabled={!canEdit}>
        {people.map((p) => (
          <form key={p.id} action={savePerson} data-role={p.role} className={`row ${p.active ? '' : 'inactive'}`}>
            <input type="hidden" name="id" value={p.id} />
            <PersonFields person={p} />
            {isAdmin(p) && <span title="Role Admin, or listed in ADMIN_EMAILS in .env">Admin</span>}
            <label title="Untick when someone leaves. Their history is kept."><input type="checkbox" name="active" defaultChecked={p.active} /> On the team</label>
            <button><Icon name="check" />Save</button>
            {canEdit && p.id !== me.id && (
              <ConfirmButton formAction={deletePerson} message={`Delete ${p.name} and all their entries and comments? This can't be undone.`}>
                Delete
              </ConfirmButton>
            )}
          </form>
        ))}
        <h2 className="group"><Tile icon="plus" tint="var(--sun)" />Add someone</h2>
        <form action={savePerson} className="row">
          <PersonFields />
          <button className="primary"><Icon name="plus" />Add person</button>
        </form>
      </fieldset>
      <section className="people">
        <h2 className="group"><Tile icon="copy" tint="#7fd1ff" />Your API tokens</h2>
        <p className="count">Let a script or tool like n8n write your daily entry. Anyone with a token can write entries as you, so keep it secret.</p>
        {tokens.map((t) => (
          <form key={t.id} action={revokeToken.bind(null, t.id)} className="row">
            <b>{t.name}</b>
            <small>Created {on(t.created_at)} · {t.last_used_at ? `last used ${on(t.last_used_at)}` : 'never used'}</small>
            <ConfirmButton message={`Revoke "${t.name}"? Anything using it stops working.`}>Revoke</ConfirmButton>
          </form>
        ))}
        <NewToken />
      </section>
    </Shell>
  )
}
