import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { sampleManga, signInAs, customer } from '../support/fixtures.js'
import { clearSession } from '../../src/lib/session.js'
import { listFlashSales } from '../../src/lib/flashSale.js'
import { listManga } from '../../src/lib/manga.js'

vi.mock('../../src/lib/flashSale.js', () => ({ listFlashSales: vi.fn() }))
vi.mock('../../src/lib/manga.js', () => ({ listManga: vi.fn(), getManga: vi.fn(), createManga: vi.fn() }))
vi.mock('../../src/lib/cart.js', () => ({ getCart: vi.fn(async () => ({ id: 1, items: [], subTotal: 0 })), addCartItem: vi.fn(), removeCartItem: vi.fn() }))

const item = (mangaId, discountedPrice, availableStock, id = mangaId) => ({ id, flashSaleId: 1, mangaId, discountedPrice, stockQuantity: 10, availableStock })
const sale = (over) => ({ id: 1, name: 'Autumn drop', status: 'ACTIVE', startDate: '2026-10-30', endDate: '2026-11-03', items: [], ...over })

beforeEach(() => {
  signInAs(customer)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 31, 12))
  listManga.mockResolvedValue(sampleManga)
})
afterEach(() => vi.useRealTimers())

describe('Flash Sale page', () => {
  it('shows sales to guests without asking them to sign in', async () => {
    clearSession()
    listFlashSales.mockResolvedValue([sale({ items: [item('m1', 15000, 6)] })])
    renderApp('/flash-sale')
    expect(await screen.findByRole('heading', { name: 'Autumn drop' })).toBeTruthy()
    expect(screen.getByTestId('location').textContent).toBe('/flash-sale')
  })

  it('shows a running sale with its items', async () => {
    listFlashSales.mockResolvedValue([sale({ items: [item('m1', 15000, 6), item('m2', 12000, 0)] })])
    renderApp('/flash-sale')
    expect(await screen.findByRole('heading', { name: 'Autumn drop' })).toBeTruthy()
    expect(screen.getByText('30 Oct – 3 Nov')).toBeTruthy()
    expect(screen.getByText('3 days left')).toBeTruthy()
    const link = screen.getByRole('link', { name: /Đảo Hải Tặc/ })
    expect(link.getAttribute('href')).toBe('/manga/m1')
    expect(within(link).getByText(/15\.000/)).toBeTruthy()
    expect(within(link).getByText(/25\.000/).tagName).toBe('S')
    expect(within(link).getByText('Regular price', { exact: false }).className).toContain('visually-hidden')
    expect(within(link).getByText('6 left')).toBeTruthy()
    const gone = screen.getByRole('link', { name: /Naruto/ })
    expect(within(gone).getByText('Sold out')).toBeTruthy()
    expect(within(gone).queryByText(/left/)).toBeNull()
  })

  it("shows each item's cover, and the title proof when it has none", async () => {
    listManga.mockResolvedValue([{ ...sampleManga[0], imageUrl: 'https://res.cloudinary.com/demo/one-piece-1.jpg' }, sampleManga[1]])
    listFlashSales.mockResolvedValue([sale({ items: [item('m1', 15000, 6), item('m2', 12000, 0)] })])
    renderApp('/flash-sale')
    const withCover = await screen.findByRole('link', { name: /Đảo Hải Tặc/ })
    const img = withCover.querySelector('img')
    expect(img.getAttribute('src')).toBe('https://res.cloudinary.com/demo/one-piece-1.jpg')
    expect(img.getAttribute('alt')).toBe('') // the title below names the link
    expect(within(withCover).getAllByText('Đảo Hải Tặc')).toHaveLength(1) // no title proof over the cover
    const noCover = screen.getByRole('link', { name: /Naruto/ })
    expect(noCover.querySelector('img')).toBeNull()
    expect(within(noCover).getAllByText('Naruto')).toHaveLength(2) // proof on the jacket + title
  })

  it('shows an upcoming sale and hides ended ones', async () => {
    listFlashSales.mockResolvedValue([
      sale({ id: 2, name: 'Winter drop', status: 'UPCOMING', startDate: '2026-11-03', endDate: '2026-11-05', items: [item('m3', 30000, 5)] }),
      sale({ id: 3, name: 'Old drop', status: 'ENDED' }),
      sale({ id: 4, name: 'Pulled drop', status: 'CANCELLED' }),
    ])
    renderApp('/flash-sale')
    expect(await screen.findByRole('heading', { name: 'Winter drop' })).toBeTruthy()
    expect(screen.getByText('Starts in 3 days')).toBeTruthy()
    expect(screen.queryByText('Old drop')).toBeNull()
    expect(screen.queryByText('Pulled drop')).toBeNull()
  })

  it('keeps the header of a sale with no items', async () => {
    listFlashSales.mockResolvedValue([sale()])
    renderApp('/flash-sale')
    expect(await screen.findByRole('heading', { name: 'Autumn drop' })).toBeTruthy()
    expect(screen.getByText('No volumes in this sale yet.')).toBeTruthy()
  })

  it('says so when there are no sales', async () => {
    listFlashSales.mockResolvedValue([])
    renderApp('/flash-sale')
    expect(await screen.findByText('No flash sales right now.')).toBeTruthy()
  })

  it('offers Try again when loading fails', async () => {
    listFlashSales.mockRejectedValueOnce(new Error('boom'))
    renderApp('/flash-sale')
    expect(await screen.findByText('boom')).toBeTruthy()
    listFlashSales.mockResolvedValue([])
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No flash sales right now.')).toBeTruthy()
  })

  it('keeps the obi legend and Notify me', async () => {
    listFlashSales.mockResolvedValue([])
    renderApp('/flash-sale')
    expect(screen.getByRole('heading', { level: 1, name: 'Flash sales' })).toBeTruthy()
    const legend = screen.getByRole('list', { name: 'Obi states' })
    expect(legend.querySelectorAll('li')).toHaveLength(4)
    expect(legend.textContent).not.toMatch(/\d/)
    await userEvent.click(screen.getByRole('button', { name: 'Notify me' }))
    expect(screen.getByText("Notifications aren't available yet.")).toBeTruthy()
  })
})
