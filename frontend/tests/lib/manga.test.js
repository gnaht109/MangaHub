import { describe, it, expect, vi } from 'vitest'
import { listManga, getManga, createManga, updateManga } from '../../src/lib/manga.js'
import { login, signup } from '../../src/lib/auth.js'

function spyFetch(body) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body), { status: 200 }))
}

describe('manga and auth endpoints', () => {
  it('lists manga from /api/manga', async () => {
    const spy = spyFetch({ data: [] })
    await listManga()
    expect(spy.mock.calls[0][0]).toBe('/api/manga')
  })

  it('encodes the id when fetching one title', async () => {
    const spy = spyFetch({ data: {} })
    await getManga('a/b')
    expect(spy.mock.calls[0][0]).toBe('/api/manga/a%2Fb')
  })

  it('posts a new title as multipart with a JSON "manga" part', async () => {
    const spy = spyFetch({ data: { id: 'm9' } })
    await createManga({ title: 'T', author: 'A', description: null, basePrice: 45000 })
    const [url, init] = spy.mock.calls[0]
    expect(url).toBe('/api/manga')
    expect(init.method).toBe('POST')
    expect(init.body).toBeInstanceOf(FormData)
    expect(JSON.parse(await init.body.get('manga').text())).toEqual({ title: 'T', author: 'A', description: null, basePrice: 45000 })
    expect(init.body.has('image')).toBe(false)
    expect(init.headers['Content-Type']).toBeUndefined()
  })

  it('adds the cover file as the "image" part', async () => {
    const spy = spyFetch({ data: { id: 'm9' } })
    const cover = new File(['x'], 'c.png', { type: 'image/png' })
    await createManga({ title: 'T', author: 'A', description: null, basePrice: 45000 }, cover)
    expect(spy.mock.calls[0][1].body.get('image').name).toBe('c.png')
  })

  it('puts an edit as multipart to /api/manga/:id', async () => {
    const spy = spyFetch({ data: { id: 'm1' } })
    const input = { title: 'T', author: 'A', description: null, basePrice: 45000 }
    await updateManga('m1', input)
    const [url, init] = spy.mock.calls[0]
    expect(url).toBe('/api/manga/m1')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(await init.body.get('manga').text())).toEqual(input)
    expect(init.body.has('image')).toBe(false)
    await updateManga('m1', input, new File(['x'], 'c.png', { type: 'image/png' }))
    expect(spy.mock.calls[1][1].body.get('image').name).toBe('c.png')
  })

  it('posts credentials to the auth endpoints', async () => {
    const spy = spyFetch({ token: 't' })
    await login({ email: 'a@b.co', password: 'x' })
    await signup({ fullName: 'A', email: 'a@b.co', password: 'x' })
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['/api/auth/login', '/api/auth/signup'])
  })
})
