import { revalidatePath } from 'next/cache'
import { prisma, toDate } from '../../../lib/db.js'
import { MAX_ENTRY, config, isBlank, isDay, nowParts } from '../../../lib/logic.js'
import { bearer, hashToken, readJson } from '../../../lib/token.js'

const fail = (status, error) => Response.json({ error }, { status })

// Write your entry for a day from a script or automation. The API token (People screen) says who you are.
export async function POST(request) {
  const token = bearer(request.headers.get('authorization'))
  const found = token && await prisma.apiToken.findFirst({ where: { hash: hashToken(token), person: { active: true } } })
  if (!found) return fail(401, 'Missing, wrong or revoked token')

  const input = await readJson(request, 200_000) // room for MAX_ENTRY characters, even all \u-escaped
  if (input === undefined) return fail(413, 'Request is too big')
  const { day = nowParts(config().tz).day, body, overwrite = false } = input ?? {}
  if (!isDay(day)) return fail(400, 'day must be a real date, YYYY-MM-DD')
  if (typeof body !== 'string' || isBlank(body)) return fail(400, 'body must be non-empty text')
  if (body.includes('\0')) return fail(400, 'body has a NUL character') // Postgres can't store it
  if (body.length > MAX_ENTRY) return fail(400, `body is over ${MAX_ENTRY} characters`)
  if (typeof overwrite !== 'boolean') return fail(400, 'overwrite must be true or false')

  // updateMany: no error if the token was revoked a moment ago
  await prisma.apiToken.updateMany({ where: { id: found.id }, data: { last_used_at: new Date() } })
  const key = { person_id: found.person_id, day: toDate(day) }
  if (overwrite) {
    await prisma.entry.upsert({ where: { person_id_day: key }, create: { ...key, body }, update: { body } })
  } else {
    // One insert, not check-then-write, so an entry saved at the same moment is never replaced.
    const { count } = await prisma.entry.createMany({ data: [{ ...key, body }], skipDuplicates: true })
    if (!count) return fail(409, 'You already have an entry for this day. Send "overwrite": true to replace it.')
  }
  revalidatePath('/', 'layout')
  return Response.json({ day, saved: true })
}
