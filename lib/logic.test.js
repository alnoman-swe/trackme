import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, calendarDays, config, continueList, dueEmails, isAdmin, isBlank, isDay, isOff, nowParts, weekday } from './logic.js'

const cfg = config({}) // Mon-Fri, 18:00, 20:00

test('dates', () => {
  assert.equal(weekday('2026-11-14'), 6) // Saturday
  assert.equal(addDays('2026-03-01', -1), '2026-02-28')
  assert.ok(isDay('2026-11-14'))
  assert.ok(!isDay('2026-13-45') && !isDay('2026-02-31') && !isDay('x') && !isDay(undefined))
  assert.deepEqual(nowParts('Asia/Dhaka', new Date('2026-11-13T19:30:00Z')), { day: '2026-11-14', hhmm: '01:30' })
})

test('emails are due only on working days, after their time', () => {
  assert.deepEqual(dueEmails('2026-11-13', '17:59', cfg), [])
  assert.deepEqual(dueEmails('2026-11-13', '18:00', cfg), ['remind'])
  assert.deepEqual(dueEmails('2026-11-13', '20:05', cfg), ['remind', 'summary'])
  assert.deepEqual(dueEmails('2026-11-14', '23:00', cfg), []) // Saturday
  assert.deepEqual(dueEmails('2026-11-13', '09:30', config({ REMIND_AT: '9:00' })), ['remind']) // unpadded time
})

test('day off: weekend, or a past day nobody wrote', () => {
  assert.ok(isOff('2026-11-14', '2026-11-16', 3, cfg.workDays)) // Saturday
  assert.ok(isOff('2026-11-12', '2026-11-16', 0, cfg.workDays)) // holiday
  assert.ok(!isOff('2026-11-12', '2026-11-16', 1, cfg.workDays))
  assert.ok(!isOff('2026-11-16', '2026-11-16', 0, cfg.workDays)) // today, nobody yet
})

test('numbered lists continue on Enter', () => {
  assert.deepEqual(continueList('1. fixed login', 14), { text: '1. fixed login\n2. ', caret: 18 })
  assert.deepEqual(continueList('a\n9. x', 6), { text: 'a\n9. x\n10. ', caret: 11 })
  assert.deepEqual(continueList('1. a\n2. ', 8), { text: '1. a\n', caret: 5 }) // empty item ends the list
  assert.deepEqual(continueList('1.test done', 11), { text: '1.test done\n2.', caret: 14 }) // no space: keep the style
  assert.equal(continueList('1.5 hours', 9), null) // decimals are not lists
  assert.equal(continueList('just text', 9), null)
})

test('empty list numbers count as not written', () => {
  assert.ok(isBlank('') && isBlank(' \n') && isBlank('1. \n2.'))
  assert.ok(!isBlank('1. fixed login') && !isBlank('1.\n2. x'))
})

test('isAdmin reads ADMIN_EMAILS', () => {
  process.env.ADMIN_EMAILS = 'a@x.com, B@x.com'
  assert.ok(isAdmin({ email: 'b@X.com ' }))
  assert.ok(!isAdmin({ email: 'c@x.com' }))
  assert.ok(!isAdmin({ email: '' }))
  assert.ok(!isAdmin(null))
})

test('role Admin is an admin', () => {
  process.env.ADMIN_EMAILS = ''
  assert.ok(isAdmin({ role: 'Admin', email: '' }))
  assert.ok(!isAdmin({ role: 'QA', email: 'x@x.com' }))
})

test('release plans', async () => {
  const { canPlan, dueIn, lanes, progress, releaseNotes, sortItems } = await import('./logic.js')
  assert.ok(canPlan({ role: 'Manager' }) && canPlan({ role: 'Leader' }) && canPlan({ role: 'Admin' }))
  assert.ok(!canPlan({ role: 'Dev' }) && !canPlan({ role: 'QA' }) && !canPlan(null))

  assert.deepEqual(progress([]), { done: 0, total: 0, pct: 0 })
  assert.deepEqual(progress([{ status: 'Done' }, { status: 'Todo' }, { status: 'Blocked' }]), { done: 1, total: 3, pct: 33 })

  const today = '2026-12-01'
  assert.equal(dueIn(null, today), null)
  assert.equal(dueIn('2026-11-28', today, true), null) // finished: no nagging
  assert.deepEqual(dueIn('2026-11-28', today), { text: '3d overdue', tone: 'late' })
  assert.deepEqual(dueIn('2026-12-01', today), { text: 'Due today', tone: 'soon' })
  assert.deepEqual(dueIn('2026-12-02', today), { text: 'Tomorrow', tone: 'soon' })
  assert.deepEqual(dueIn('2026-12-11', today), { text: '10 days left', tone: '' })
  assert.deepEqual(dueIn('2027-01-01', '2026-12-31'), { text: 'Tomorrow', tone: 'soon' }) // across a year

  const items = [
    { id: 1, status: 'Done', due: '2026-11-01' },
    { id: 2, status: 'Todo', due: '2026-12-05' },
    { id: 3, status: 'Todo', due: null },
    { id: 4, status: 'Blocked', due: '2026-12-02' },
  ]
  assert.deepEqual(sortItems(items).map((i) => i.id), [4, 2, 3, 1]) // open by due date, undated last, done at the end

  const notes = releaseNotes(
    { name: 'Checkout', version: 'v2.1', status: 'InProgress', target: '2026-12-20', goal: 'Faster pay' },
    [{ title: 'Apple Pay', status: 'Done', assignee: 'Ana' }, { title: 'Receipts', status: 'Review' }],
  )
  assert.equal(notes, '# Checkout v2.1\nIn progress · target 20 Dec 2026 · 1/2 done\n\nFaster pay\n\n## Shipped\n- Apple Pay (Ana)\n\n## Still open\n- Receipts — In review\n')
})

test('release calendar ranges', () => {
  const w = calendarDays('week', '2026-12-03') // Thursday
  assert.deepEqual([w[0], w.at(-1), w.length], ['2026-11-30', '2026-12-06', 7])
  const m = calendarDays('month', '2026-02-14') // Feb 2026 starts Sunday
  assert.deepEqual([m[0], m.at(-1), m.length], ['2026-01-26', '2026-03-01', 35])
  assert.equal(calendarDays('month', '2026-06-30').length, 35) // Jun 1 is a Monday
})

test('calendar lanes keep each release on one row', async () => {
  const { lanes } = await import('./logic.js')
  assert.deepEqual(lanes([]), {})
  assert.deepEqual(lanes([
    { id: 1, start: '2026-12-01', end: '2026-12-10' },
    { id: 2, start: '2026-12-05', end: '2026-12-06' }, // overlaps 1: next lane
    { id: 3, start: '2026-12-11', end: '2026-12-12' }, // 1 is over: reuses lane 0
    { id: 4, start: '2026-12-06', end: '2026-12-08' }, // 2 still runs on the 6th: lane 2
  ]), { 1: 0, 2: 1, 4: 2, 3: 0 })
})
