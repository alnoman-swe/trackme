import test from 'node:test'
import assert from 'node:assert/strict'
import { bearer, hashToken, newToken, readJson } from './token.js'

test('tokens are random and stored only as a hash', () => {
  const t = newToken()
  assert.match(t, /^tm_[\w-]{43}$/)
  assert.notEqual(t, newToken())
  assert.equal(hashToken(t), hashToken(t))
  assert.match(hashToken(t), /^[0-9a-f]{64}$/)
})

test('bearer reads the Authorization header', () => {
  const t = newToken()
  assert.equal(bearer(`Bearer ${t}`), t)
  assert.equal(bearer(`bearer ${t}`), t)
  for (const bad of [null, undefined, '', 'Bearer', 'Bearer ', `Basic ${t}`, `Bearer ${t} x`, 'Bearer tm_short', `Bearer ${hashToken(t)}`]) assert.equal(bearer(bad), null)
})

test('readJson stops at the size limit', async () => {
  const req = (body) => new Request('http://x', { method: 'POST', body })
  assert.deepEqual(await readJson(req('{"a":"é"}'), 10), { a: 'é' }) // exactly 10 bytes
  assert.equal(await readJson(req('{"a":"é"}'), 9), undefined)
  assert.equal(await readJson(req('{oops'), 100), null)
  assert.equal(await readJson(new Request('http://x', { method: 'POST' }), 100), null)
})
