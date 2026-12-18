import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { signInAs, customer, admin } from '../support/fixtures.js'

// Real pages, real lib/* and request(); only fetch is stubbed. Bodies follow the backend
// contract (live on 2026-12-01; MangaResponse.imageUrl and multipart manga writes from 71a3fec), so a wrong path or field name fails here even when the
// page tests (which mock lib/*) stay green.

const ok = (data) => ({ code: 1000, data })

const MANGA_1 = { id: 1, title: 'One Piece, Vol. 1', author: 'Eiichiro Oda', description: 'Monkey D. Luffy sets out to sea…', basePrice: 42000, imageUrl: 'https://res.cloudinary.com/demo/one-piece-1.jpg' }
const MANGA_2 = { id: 2, title: 'Naruto, Vol. 1', author: 'Masashi Kishimoto', description: 'A troublemaking young ninja…', basePrice: 40000, imageUrl: null }
const saleItem = (over) => ({ id: 5, mangaId: 1, mangaTitle: 'One Piece, Vol. 1', flashSaleId: 5, originalPrice: 42000, discountedPrice: 30000, stockQuantity: 5, availableStock: 5, ...over })
const saleWith = (items, over) => ({ id: 5, name: 'Phase1 Sale', startDate: '2026-12-01', endDate: '2026-12-08', status: 'ACTIVE', userId: 9, items, ...over })
const EMPTY_CART = { id: 8, items: [], subTotal: 0 }
const CART_AFTER_ADD = { id: 8, items: [{ id: 19, mangaId: 1, flashSaleItemId: 5, title: 'One Piece, Vol. 1', quantity: 1, unitPrice: 30000, lineTotal: 30000 }], subTotal: 30000 }

let backend

// routes: { 'GET /api/manga/1': { status?, body } }. Unknown requests are recorded and fail the test.
function stubBackend(routes) {
  const calls = []
  const unmatched = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const method = init?.method ?? 'GET'
    const route = routes[`${method} ${url}`]
    if (!route) {
      unmatched.push(`${method} ${url}`)
      return new Response('', { status: 599 })
    }
    calls.push({ method, url, headers: init?.headers, body: init?.body instanceof FormData ? init.body : init?.body && JSON.parse(init.body) })
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200 })
  })
  return { calls, unmatched }
}

beforeEach(() => { backend = null })
afterEach(() => { if (backend) expect(backend.unmatched).toEqual([]) })

describe('MangaDetail against the backend contract', () => {
  const detail = (manga, sales, extra = {}) => ({
    [`GET /api/manga/${manga.id}`]: { body: ok(manga) },
    'GET /api/flash-sale': { body: ok(sales) },
    'GET /api/cart': { body: ok(EMPTY_CART) },
    ...extra,
  })

  beforeEach(() => signInAs(customer))

  it('detail: live sale shows the sale price and adds that sale item', async () => {
    backend = stubBackend(detail(MANGA_1, [saleWith([saleItem({ availableStock: 3 })])], {
      'POST /api/cart/items': { status: 201, body: ok(CART_AFTER_ADD) },
    }))
    renderApp('/manga/1')
    expect(await screen.findByText('30.000 ₫')).toBeTruthy()
    expect(screen.getByText('Only 3 left')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    expect(await screen.findByText('Added to your cart.')).toBeTruthy()
    const post = backend.calls.find((c) => c.method === 'POST')
    expect(post.url).toBe('/api/cart/items')
    expect(post.body).toEqual({ mangaId: '1', quantity: 1, flashSaleItemId: 5 })
  })

  it('detail: shows the cover from imageUrl', async () => {
    backend = stubBackend(detail(MANGA_1, []))
    renderApp('/manga/1')
    await screen.findByRole('heading', { level: 1, name: /One Piece/i })
    expect(document.querySelector('article img').getAttribute('src')).toBe(MANGA_1.imageUrl)
  })

  it('detail: no sale means view-only', async () => {
    backend = stubBackend(detail(MANGA_1, []))
    renderApp('/manga/1')
    expect(await screen.findByText('Not on sale yet')).toBeTruthy()
    expect(screen.getByText('42.000 ₫')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add to cart' })).toBeNull()
    expect(backend.calls.filter((c) => c.method === 'POST')).toEqual([])
  })

  it('detail: an upcoming sale is not buyable', async () => {
    backend = stubBackend(detail(MANGA_1, [saleWith([saleItem()], { status: 'UPCOMING', startDate: '2026-12-05' })]))
    renderApp('/manga/1')
    expect(await screen.findByText('Not on sale yet')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add to cart' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Out of stock' })).toBeNull()
  })

  it('detail: sold-out sale item shows a disabled Out of stock', async () => {
    backend = stubBackend(detail(MANGA_1, [saleWith([saleItem({ availableStock: 0 })])]))
    renderApp('/manga/1')
    expect((await screen.findByRole('button', { name: 'Out of stock' })).disabled).toBe(true)
    expect(screen.queryByText('Not on sale yet')).toBeNull()
  })

  it('detail: a backend rejection shows its message', async () => {
    backend = stubBackend(detail(MANGA_1, [saleWith([saleItem()])], {
      'POST /api/cart/items': { status: 400, body: { code: 400, message: 'Invalid input.' } },
    }))
    renderApp('/manga/1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Invalid input.')
    expect(screen.queryByText('Added to your cart.')).toBeNull()
  })

  it('detail: a failed sales request is reported, not shown as Not on sale yet', async () => {
    backend = stubBackend({
      ...detail(MANGA_1, []),
      'GET /api/flash-sale': { status: 500, body: { code: 500, message: 'An unexpected error occurred.' } },
    })
    renderApp('/manga/1')
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load sale prices")
    expect(screen.queryByText('Not on sale yet')).toBeNull()
  })

  it('detail: sale for another volume does not leak', async () => {
    backend = stubBackend(detail(MANGA_2, [saleWith([saleItem()])]))
    renderApp('/manga/2')
    expect(await screen.findByText('40.000 ₫')).toBeTruthy()
    expect(await screen.findByText('Not on sale yet')).toBeTruthy()
  })
})

describe('Catalog and Flash Sale against the backend contract', () => {
  beforeEach(() => signInAs(customer))

  const shelf = () => ({
    'GET /api/cart': { body: ok(EMPTY_CART) },
    'GET /api/manga': { body: ok([MANGA_1, MANGA_2]) },
    'GET /api/flash-sale': { body: ok([saleWith([saleItem({ availableStock: 4 })])]) },
  })

  it('catalog: the sale price lands on the matching card only', async () => {
    backend = stubBackend(shelf())
    renderApp('/')
    expect(await screen.findByRole('link', { name: /flash sales — live now/i })).toBeTruthy()
    const onSale = screen.getByRole('link', { name: /One Piece/ })
    expect(within(onSale).getByText('30.000 ₫')).toBeTruthy()
    expect(within(onSale).getByText(/42\.000/).tagName).toBe('S')
    const regular = screen.getByRole('link', { name: /Naruto/ })
    expect(within(regular).getByText('40.000 ₫')).toBeTruthy()
    expect(within(regular).getByText('Printed volume')).toBeTruthy()
  })

  it('catalog: a volume with imageUrl shows its cover, one without shows the title proof', async () => {
    backend = stubBackend(shelf())
    renderApp('/')
    const onePiece = await screen.findByRole('link', { name: /One Piece/ })
    expect(onePiece.querySelector('img').getAttribute('src')).toBe(MANGA_1.imageUrl)
    expect(screen.getByRole('link', { name: /Naruto/ }).querySelector('img')).toBeNull()
  })

  describe('flash sale page', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 11, 1, 12))
    })
    afterEach(() => vi.useRealTimers())

    it('flash sale page: shows the sale with remaining stock', async () => {
      backend = stubBackend(shelf())
      renderApp('/flash-sale')
      expect(await screen.findByRole('heading', { name: 'Phase1 Sale' })).toBeTruthy()
      expect(screen.getByText('1 Dec – 8 Dec')).toBeTruthy()
      expect(screen.getByText('7 days left')).toBeTruthy()
      expect(within(screen.getByRole('link', { name: /One Piece/ })).getByText('4 left')).toBeTruthy()
      expect(screen.getByRole('link', { name: /One Piece/ }).querySelector('img').getAttribute('src')).toBe(MANGA_1.imageUrl)
    })
  })
})

describe('Admin add title against the backend contract', () => {
  beforeEach(() => signInAs(admin))
  afterEach(() => vi.restoreAllMocks())

  const created = { id: 3, title: 'Monster', author: 'Naoki Urasawa', description: null, basePrice: 45000, imageUrl: null }
  const routes = () => ({
    'GET /api/cart': { body: ok(EMPTY_CART) },
    'POST /api/manga': { body: ok(created) },
  })
  async function fill() {
    await userEvent.type(screen.getByLabelText('Title'), 'Monster')
    await userEvent.type(screen.getByLabelText('Author'), 'Naoki Urasawa')
    await userEvent.type(screen.getByLabelText('Base price (VND)'), '45000')
  }

  it('POSTs multipart: a JSON "manga" part and no hand-set Content-Type', async () => {
    backend = stubBackend(routes())
    renderApp('/admin/titles/new')
    await fill()
    await userEvent.click(screen.getByRole('button', { name: 'Add title' }))
    expect(await screen.findByText('Title added')).toBeTruthy()
    const post = backend.calls.find((c) => c.method === 'POST')
    expect(post.body).toBeInstanceOf(FormData)
    const part = post.body.get('manga')
    expect(part.type).toBe('application/json')
    expect(JSON.parse(await part.text())).toEqual({ title: 'Monster', author: 'Naoki Urasawa', description: null, basePrice: 45000 })
    expect(post.body.has('image')).toBe(false)
    expect(post.headers['Content-Type']).toBeUndefined()
    expect(post.headers.Authorization).toMatch(/^Bearer /)
  })

  it('sends the chosen cover as the "image" part', async () => {
    backend = stubBackend(routes())
    renderApp('/admin/titles/new')
    await fill()
    const cover = new File(['jpg-bytes'], 'monster.jpg', { type: 'image/jpeg' })
    await userEvent.upload(screen.getByLabelText('Cover image (optional)'), cover)
    await userEvent.click(screen.getByRole('button', { name: 'Add title' }))
    await screen.findByText('Title added')
    const post = backend.calls.find((c) => c.method === 'POST')
    expect(post.body.get('image').name).toBe('monster.jpg')
  })
})

describe('Admin flash sale create flow against the backend contract', () => {
  beforeEach(() => {
    signInAs(admin)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 12))
  })
  afterEach(() => vi.useRealTimers())

  it('create: POSTs the sale, then its items, then lands on the edit page', async () => {
    const created = saleWith([], { id: 7, name: 'Winter', startDate: '2026-12-02', endDate: '2026-12-09', status: 'UPCOMING' })
    const withItem = { ...created, items: [saleItem({ id: 11, flashSaleId: 7 })] }
    backend = stubBackend({
      'GET /api/manga': { body: ok([MANGA_1, MANGA_2]) },
      'GET /api/cart': { body: ok(EMPTY_CART) },
      'GET /api/flash-sale': { body: ok([withItem]) },
      'POST /api/flash-sale': { status: 201, body: ok(created) },
      'POST /api/flash-sale/7/items': { status: 201, body: ok(withItem) },
    })
    renderApp('/admin/flash-sales/new')
    await userEvent.type(await screen.findByLabelText('Name'), ' Winter ')
    await userEvent.type(screen.getByLabelText('Start date'), '2026-12-02')
    await userEvent.type(screen.getByLabelText('End date'), '2026-12-09')
    await screen.findByRole('option', { name: 'One Piece, Vol. 1' })
    await userEvent.selectOptions(screen.getByLabelText('Title'), 'One Piece, Vol. 1')
    await userEvent.type(screen.getByLabelText('Sale price (VND)'), '30000')
    await userEvent.type(screen.getByLabelText('Quantity'), '5')
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Admin · Edit flash sale' })).toBeTruthy()
    const posts = backend.calls.filter((c) => c.method === 'POST')
    expect(posts.map((c) => c.url)).toEqual(['/api/flash-sale', '/api/flash-sale/7/items'])
    expect(posts[0].body).toEqual({ name: 'Winter', startDate: '2026-12-02', endDate: '2026-12-09' })
    expect(posts[1].body).toEqual([{ mangaId: 1, discountedPrice: 30000, stockQuantity: 5 }])
  })
})

describe('Admin flash sale edit flow against the backend contract', () => {
  beforeEach(() => {
    signInAs(admin)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 12))
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  const sale = saleWith([saleItem({ id: 11, flashSaleId: 7 })], { id: 7, name: 'Winter', startDate: '2026-12-02', endDate: '2026-12-09', status: 'UPCOMING' })
  const base = () => ({
    'GET /api/manga': { body: ok([MANGA_1, MANGA_2]) },
    'GET /api/cart': { body: ok(EMPTY_CART) },
    'GET /api/flash-sale': { body: ok([sale]) },
  })

  it('PUTs and DELETEs an item', async () => {
    backend = stubBackend({
      ...base(),
      'PUT /api/flash-sale/7/items/11': { body: ok(sale) },
      'DELETE /api/flash-sale/7/items/11': { body: ok({ ...sale, items: [] }) },
    })
    renderApp('/admin/flash-sales/7')
    const price = await screen.findByLabelText('Sale price (VND)')
    await userEvent.clear(price)
    await userEvent.type(price, '25000')
    await userEvent.click(screen.getByRole('button', { name: 'Save One Piece, Vol. 1' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Remove One Piece, Vol. 1' }))
    await waitFor(() => expect(backend.calls.some((c) => c.method === 'DELETE')).toBe(true))
    const put = backend.calls.find((c) => c.method === 'PUT')
    expect(put.url).toBe('/api/flash-sale/7/items/11')
    expect(put.body).toEqual({ discountedPrice: 25000, stockQuantity: 5 })
    expect(backend.calls.find((c) => c.method === 'DELETE').url).toBe('/api/flash-sale/7/items/11')
  })

  it('POSTs a cancel without a body', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    backend = stubBackend({ ...base(), 'POST /api/flash-sale/7/cancel': { body: ok(sale) } })
    renderApp('/admin/flash-sales/7')
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel sale' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Admin · Flash sales' })).toBeTruthy()
    const post = backend.calls.find((c) => c.method === 'POST')
    expect(post.url).toBe('/api/flash-sale/7/cancel')
    expect(post.body).toBeFalsy()
  })
})
