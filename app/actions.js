'use server'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { prisma, toDate } from '../lib/db.js'
import { canEditPeople, getMe, signId } from '../lib/me.js'
import { ITEM_STATUS, MAX_ENTRY, REACTIONS, RELEASE_STATUS, ROLES, canPlan, fmtDay, isAdmin, isBlank, isDay } from '../lib/logic.js'
import { send } from '../lib/cron.js'
import { hashToken, newToken } from '../lib/token.js'

const done = () => revalidatePath('/', 'layout')

export async function signOut() {
  ;(await cookies()).delete('me')
  done()
}

// Local development only: sign in as anyone without Google. `next start` (production) refuses it.
export async function devSignIn(id) {
  if (process.env.NODE_ENV !== 'development') throw new Error('Dev sign-in is off in production')
  const p = await prisma.person.findFirst({ where: { id: Number(id), active: true } })
  if (!p) throw new Error('No such person')
  ;(await cookies()).set('me', signId(p.id), { httpOnly: true, sameSite: 'lax' })
  done()
}

export async function saveEntry(day, body) {
  const me = await getMe()
  if (!me) throw new Error('Sign in first')
  if (!isDay(day) || typeof body !== 'string') throw new Error('Bad entry')
  body = body.slice(0, MAX_ENTRY)
  const key = { person_id: me.id, day: toDate(day) }
  if (isBlank(body)) await prisma.entry.deleteMany({ where: key })
  else await prisma.entry.upsert({ where: { person_id_day: key }, create: { ...key, body }, update: { body } })
  done()
}

export async function addComment(personId, day, formData) {
  const me = await getMe()
  const body = String(formData.get('body') ?? '').trim().slice(0, 2000)
  if (!me) throw new Error('Sign in first')
  if (!isDay(day) || !body) return
  const c = await prisma.comment.create({ data: { person_id: Number(personId), day: toDate(day), author_id: me.id, body }, include: { person: true } })
  if (isAdmin(me)) {
    // Not awaited: the comment shouldn't wait on mail.
    const about = c.person.id === me.id ? 'their own' : `${c.person.name}'s`
    emailTeam(
      `${me.name} commented on ${about} update (${fmtDay(day, { day: 'numeric', month: 'short' })})`,
      `${me.name} left a comment on ${c.person.name}'s update for ${fmtDay(day)}:\n\n  "${body}"\n\nView it and reply: ${APP_URL()}/?d=${day}#p-${c.person.id}`,
    )
  }
  done()
}

// Only the author can edit or delete their comment (the where clause enforces it). Reactions cascade on delete.
export async function editComment(id, formData) {
  const me = await getMe()
  if (!me) throw new Error('Sign in first')
  const body = String(formData.get('body') ?? '').trim().slice(0, 2000)
  if (!body) return
  await prisma.comment.updateMany({ where: { id: Number(id), author_id: me.id }, data: { body } })
  done()
}

export async function deleteComment(id) {
  const me = await getMe()
  if (!me) throw new Error('Sign in first')
  await prisma.comment.deleteMany({ where: { id: Number(id), author_id: me.id } })
  done()
}

// Add your reaction, or remove it if you already gave that one.
export async function toggleReaction(commentId, emoji) {
  const me = await getMe()
  if (!me) throw new Error('Sign in first')
  if (!REACTIONS.includes(emoji)) throw new Error('Bad reaction')
  const key = { comment_id: Number(commentId), person_id: me.id, emoji }
  const { count } = await prisma.reaction.deleteMany({ where: key })
  if (!count) await prisma.reaction.create({ data: key }).catch(() => {}) // double tap: already there
  done()
}

// Same, on someone's entry for a day.
export async function toggleEntryReaction(ownerId, day, emoji) {
  const me = await getMe()
  if (!me) throw new Error('Sign in first')
  if (!REACTIONS.includes(emoji) || !isDay(day)) throw new Error('Bad reaction')
  const key = { owner_id: Number(ownerId), day: toDate(day), person_id: me.id, emoji }
  const { count } = await prisma.entryReaction.deleteMany({ where: key })
  if (!count) await prisma.entryReaction.create({ data: key }).catch(() => {}) // double tap, or entry just deleted
  done()
}

const APP_URL = () => process.env.APP_URL || 'http://localhost:3000'

// Plain-text email to everyone on the team who has an address (admins included). Returns { sent, of }.
async function emailTeam(subject, message) {
  if (!process.env.RESEND_API_KEY) return { sent: 0, of: 0 }
  const people = await prisma.person.findMany({ where: { active: true, email: { not: '' } } })
  let sent = 0
  // ponytail: one send per person, sequential. Switch to Resend's batch endpoint if the team grows large.
  for (const p of people) {
    await send({ to: p.email, subject, text: `Hi ${p.name},\n\n${message}\n\nTrackMe · ${APP_URL()}\n` })
      .then(() => sent++, (err) => console.error(`[trackme] team email to ${p.email} failed:`, err.message))
  }
  return { sent, of: people.length }
}

// Admin-only: email the admin's text to everyone on the team (admins included).
// Returns a status line for the button instead of throwing.
export async function emailEveryone(text) {
  const me = await getMe()
  if (!isAdmin(me)) return 'Only admins can email everyone'
  const body = String(text ?? '').trim().slice(0, 5000)
  if (!body) return 'Write a message first'
  if (!process.env.RESEND_API_KEY) return 'Email is off: RESEND_API_KEY is not set'
  const { sent, of } = await emailTeam(`Message from ${me.name}`, `${body}\n\n${me.name}`)
  return sent === of ? `Sent to all ${sent}` : `Sent to ${sent} of ${of}. Check the server log for the failures.`
}

export async function savePerson(formData) {
  if (!canEditPeople(await getMe())) throw new Error('Only admins can edit people')
  const id = Number(formData.get('id')) || null
  const name = String(formData.get('name') ?? '').trim().slice(0, 80)
  const role = String(formData.get('role'))
  const email = String(formData.get('email') ?? '').trim().slice(0, 200)
  if (!name || !ROLES.includes(role) || (email && !/^\S+@\S+\.\S+$/.test(email))) throw new Error('Check the name, role and email')
  if (id) {
    await prisma.person.update({ where: { id }, data: { name, role, email, active: formData.get('active') === 'on' } })
  } else {
    await prisma.person.create({ data: { name, role, email } })
  }
  done()
}

// Deletes the person and everything they wrote or got commented on. Untick "On the team" to keep history instead.
export async function deletePerson(formData) {
  const me = await getMe()
  if (!canEditPeople(me)) throw new Error('Only admins can delete people')
  const id = Number(formData.get('id'))
  if (!id || id === me.id) throw new Error("You can't delete yourself")
  await prisma.$transaction([
    prisma.comment.deleteMany({ where: { OR: [{ person_id: id }, { author_id: id }] } }),
    prisma.entry.deleteMany({ where: { person_id: id } }),
    prisma.person.delete({ where: { id } }),
  ])
  done()
}

// ---- API tokens ----
// Everyone manages their own. Returns { token } once (only the hash is stored) or { error } for the form.
export async function createToken(name) {
  const me = await getMe()
  if (!me) return { error: 'Sign in first' }
  name = String(name ?? '').replaceAll('\0', '').trim().slice(0, 60) // Postgres can't store NUL
  if (!name) return { error: 'Give the token a name' }
  const token = newToken()
  const created = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM people WHERE id = ${me.id} FOR UPDATE` // one at a time, so the limit holds
    if (await tx.apiToken.count({ where: { person_id: me.id } }) >= 10) return false
    await tx.apiToken.create({ data: { person_id: me.id, name, hash: hashToken(token) } })
    return true
  })
  if (!created) return { error: 'You have 10 tokens. Revoke one first.' }
  done()
  return { token }
}

export async function revokeToken(id) {
  const me = await getMe()
  if (!me) throw new Error('Sign in first')
  await prisma.apiToken.deleteMany({ where: { id: Number(id), person_id: me.id } }) // only your own
  done()
}

// ---- Release plans ----
// Planners (Manager, Leader, admin) change anything. An assignee can only move the status of items they're on.
async function planner() {
  const me = await getMe()
  if (!canPlan(me)) throw new Error('Only managers, leaders and admins can plan releases')
  return me
}

const text = (f, k, max) => String(f.get(k) ?? '').trim().slice(0, max)
const day = (f, k) => (isDay(f.get(k)) ? toDate(f.get(k)) : null)
const pick = (f, k, allowed) => (Object.hasOwn(allowed, f.get(k)) ? f.get(k) : undefined)
const personId = (f, k) => Number(f.get(k)) || null
const personIds = (f, k) => [...new Set(f.getAll(k).map(Number).filter(Boolean))]

function releaseData(f) {
  const name = text(f, 'name', 120)
  if (!name) throw new Error('A release needs a name')
  return {
    name, version: text(f, 'version', 40), goal: text(f, 'goal', 5000),
    status: pick(f, 'status', RELEASE_STATUS), owner_id: personId(f, 'owner_id'),
    start_day: day(f, 'start_day'), target_day: day(f, 'target_day'),
  }
}

export async function createRelease(formData) {
  const me = await planner()
  const data = releaseData(formData)
  const r = await prisma.release.create({ data: { ...data, owner_id: data.owner_id ?? me.id } }) // creator owns it unless someone is picked
  done()
  redirect(`/releases/${r.id}`)
}

export async function updateRelease(id, formData) {
  await planner()
  await prisma.release.update({ where: { id: Number(id) }, data: releaseData(formData) })
  done()
}

export async function deleteRelease(id) {
  await planner()
  await prisma.release.delete({ where: { id: Number(id) } }) // items cascade
  done()
  redirect('/releases')
}

// One item per non-empty line, so a whole feature list can be pasted in at once.
export async function addItems(releaseId, formData) {
  const me = await planner()
  const titles = String(formData.get('titles') ?? '').split('\n').map((t) => t.replace(/^\s*([-*•]|\d+\.)\s*/, '').trim().slice(0, 200)).filter(Boolean).slice(0, 100)
  if (!titles.length) return
  const ids = personIds(formData, 'assignee_ids')
  const shared = { release_id: Number(releaseId), due_day: day(formData, 'due_day'), assignees: { connect: ids.map((id) => ({ id })) } }
  await prisma.$transaction(titles.map((title) => prisma.releaseItem.create({ data: { ...shared, title } })))
  notifyAssignees(me, ids, titles, Number(releaseId))
  done()
}

export async function updateItem(id, formData) {
  const me = await getMe()
  if (!me) throw new Error('Sign in first')
  const item = await prisma.releaseItem.findUniqueOrThrow({ where: { id: Number(id) }, include: { assignees: { select: { id: true } } } })
  const before = item.assignees.map((a) => a.id)
  const status = pick(formData, 'status', ITEM_STATUS)
  if (!canPlan(me)) {
    if (!before.includes(me.id)) throw new Error('You can only update items assigned to you')
    if (status) await prisma.releaseItem.update({ where: { id: item.id }, data: { status } })
    return done()
  }
  const title = text(formData, 'title', 200)
  const ids = personIds(formData, 'assignee_ids')
  await prisma.releaseItem.update({ where: { id: item.id }, data: {
    status, title: title || undefined, due_day: day(formData, 'due_day'),
    assignees: { set: ids.map((id) => ({ id })) },
  } })
  notifyAssignees(me, ids.filter((id) => !before.includes(id)), [title || item.title], item.release_id)
  done()
}

export async function deleteItem(id) {
  await planner()
  await prisma.releaseItem.deleteMany({ where: { id: Number(id) } })
  done()
}

// Tell people they were given work. Not awaited: saving shouldn't wait on mail. Skipped for self-assignment.
function notifyAssignees(me, assigneeIds, titles, releaseId) {
  const ids = assigneeIds.filter((id) => id !== me.id)
  if (!ids.length || !process.env.RESEND_API_KEY) return
  ;(async () => {
    const [people, r] = await Promise.all([prisma.person.findMany({ where: { id: { in: ids } } }), prisma.release.findUnique({ where: { id: releaseId } })])
    if (!r) return
    const list = titles.map((t) => `  - ${t}`).join('\n')
    for (const p of people) if (p.email) await send({ to: p.email, subject: `${me.name} assigned you ${titles.length === 1 ? `"${titles[0]}"` : `${titles.length} items`} in ${r.name}`,
      text: `Hi ${p.name},\n\n${me.name} assigned you in the release ${r.name}${r.version ? ` ${r.version}` : ''}:\n\n${list}\n\nOpen it: ${APP_URL()}/releases/${r.id}\n` })
  })().catch((err) => console.error('[trackme] assignment email failed:', err.message))
}
