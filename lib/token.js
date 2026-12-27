import { createHash, randomBytes } from 'node:crypto'

// API tokens are 256 random bits, so a plain SHA-256 is enough. Only the hash is stored.
export const newToken = () => `tm_${randomBytes(32).toString('base64url')}`
export const hashToken = (token) => createHash('sha256').update(token).digest('hex')

// The token in an "Authorization: Bearer <token>" header, or null if it can't be one of ours.
export const bearer = (header) => /^Bearer +(tm_[\w-]{43})$/i.exec(header ?? '')?.[1] ?? null

// Reads a request's JSON, giving up once it is over `max` bytes. Returns undefined when too big, null when not JSON.
export async function readJson(request, max) {
  const chunks = []
  let size = 0
  for await (const chunk of request.body ?? []) {
    if ((size += chunk.length) > max) return undefined
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()) } catch { return null }
}
