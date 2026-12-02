import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../test/render.jsx'
import { sampleManga, signInAs, customer } from '../test/fixtures.js'
import { ApiError } from '../lib/api.js'
import { getManga } from '../lib/manga.js'
import { addCartItem } from '../lib/cart.js'
import { listFlashSales } from '../lib/flashSale.js'

vi.mock('../lib/manga.js', () => ({ listManga: vi.fn(), getManga: vi.fn(), createManga: vi.fn() }))
vi.mock('../lib/cart.js', () => ({ getCart: vi.fn(async () => ({ id: 1, items: [], subTotal: 0 })), addCartItem: vi.fn(), removeCartItem: vi.fn() }))
vi.mock('../lib/flashSale.js', () => ({ listFlashSales: vi.fn(async () => []) }))

// Shapes mirror GET /api/flash-sale (checked against the live backend 2026-12-01).
const saleItem = (o) => ({ id: 11, mangaId: 'm1', mangaTitle: 'Đảo Hải Tặc', flashSaleId: 7, originalPrice: 25000, discountedPrice: 19000, stockQuantity: 5, availableStock: 3, ...o })
const activeSale = (id, items) => ({ id, name: `Sale ${id}`, startDate: '2026-12-01', endDate: '2026-12-08', status: 'ACTIVE', userId: 9, items })

const saleFor = (mangaId, discountedPrice) => activeSale(7, [saleItem({ mangaId, discountedPrice })])

// One ACTIVE sale holding a single m1 item; the item id doubles as the sale id.
const liveSale = (itemId, discountedPrice, availableStock) =>
  activeSale(itemId, [saleItem({ id: itemId, flashSaleId: itemId, discountedPrice, availableStock })])

describe('MangaDetail', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows title, author, price and description', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    renderApp('/manga/m1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Đảo Hải Tặc' })).toBeTruthy()
    expect(getManga).toHaveBeenCalledWith('m1')
    expect(screen.getByText('Eiichiro Oda')).toBeTruthy()
    expect(screen.getAllByText('25.000 ₫')).toHaveLength(1)
    expect(screen.getByText('Pirates.')).toBeTruthy()
  })

  it('says so when there is no description', async () => {
    getManga.mockResolvedValue(sampleManga[1])
    renderApp('/manga/m2')
    expect(await screen.findByText('No description yet.')).toBeTruthy()
  })

  it('shows a not-found notice for MANGA_NOT_FOUND', async () => {
    getManga.mockRejectedValue(new ApiError(404, 'Manga not found', 404))
    renderApp('/manga/missing')
    expect(await screen.findByText("This volume isn't in the catalog.")).toBeTruthy()
  })

  it('sends guests to sign in from Add to cart', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect(screen.getByTestId('location').textContent).toBe('/login?next=%2Fmanga%2Fm1')
    expect(listFlashSales).toHaveBeenCalledTimes(1)
  })

  it('adds the live sale item to the cart for signed-in users', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await screen.findByText('19.000 ₫')
    await userEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    expect(addCartItem).toHaveBeenCalledWith('m1', 1, 11)
    expect(await screen.findByText('Added to your cart.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'View cart' }).getAttribute('href')).toBe('/cart')
  })

  it('refreshes the sale stock after a successful add', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValueOnce([liveSale(11, 19000, 3)]).mockResolvedValueOnce([liveSale(11, 19000, 2)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect(await screen.findByText('Only 2 left')).toBeTruthy()
    expect(screen.queryByText('Only 3 left')).toBeNull()
  })

  it('shows Out of stock once the add took the last copy', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValueOnce([liveSale(11, 19000, 1)]).mockResolvedValueOnce([liveSale(11, 19000, 0)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect((await screen.findByRole('button', { name: 'Out of stock' })).disabled).toBe(true)
    expect(screen.getByText('Added to your cart.')).toBeTruthy()
  })

  it('refreshes the sale stock after a rejected add too', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValueOnce([liveSale(11, 19000, 1)]).mockResolvedValueOnce([liveSale(11, 19000, 0)])
    addCartItem.mockRejectedValue(new ApiError(409, 'This flash sale item is out of stock.', 409))
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect((await screen.findByRole('alert')).textContent).toContain('This flash sale item is out of stock.')
    expect((await screen.findByRole('button', { name: 'Out of stock' })).disabled).toBe(true)
  })

  it('keeps the price, stock line and button on screen while the refresh is in flight', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValueOnce([liveSale(11, 19000, 3)]).mockReturnValueOnce(new Promise(() => {}))
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    await screen.findByText('Added to your cart.')
    expect(screen.getByText('Only 3 left')).toBeTruthy()
    expect(screen.getByText('19.000 ₫')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeTruthy()
  })

  it('says sale prices failed to load when the refresh after an add fails', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValueOnce([liveSale(11, 19000, 3)]).mockRejectedValueOnce(new Error('down'))
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load sale prices")
    expect(screen.getByText('Added to your cart.')).toBeTruthy()
  })

  it('clears the sale-price error once a later refresh succeeds', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales
      .mockResolvedValueOnce([liveSale(11, 19000, 3)])
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce([liveSale(11, 19000, 1)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    await screen.findByText("Couldn't load sale prices")
    await userEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    expect(await screen.findByText('Only 1 left')).toBeTruthy()
    expect(screen.queryByText("Couldn't load sale prices")).toBeNull()
  })

  it('disables Add to cart while the add is pending', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    addCartItem.mockReturnValue(new Promise(() => {}))
    renderApp('/manga/m1')
    const button = await screen.findByRole('button', { name: 'Add to cart' })
    await userEvent.click(button)
    expect(button.disabled).toBe(true)
  })

  it('shows the server message when the add fails', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    addCartItem.mockRejectedValue(new ApiError(409, 'Out of stock', 409))
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Out of stock')
    expect(screen.queryByText('Added to your cart.')).toBeNull()
  })

  it('shows the flash sale price with the regular price struck through', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    renderApp('/manga/m1')
    expect(await screen.findByText('19.000 ₫')).toBeTruthy()
    expect(screen.getByText('Flash sale')).toBeTruthy()
    expect(screen.getByText('25.000 ₫').closest('s')).toBeTruthy()
    expect(screen.getByText('Regular price', { exact: false }).className).toContain('visually-hidden')
    expect(screen.queryByText('Printed volume')).toBeNull()
  })

  it('adds the sale item the page shows even when the URL id differs in form', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0]) // backend normalises /manga/007 to id m1
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/007')
    await screen.findByText('19.000 ₫')
    await userEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    expect(addCartItem).toHaveBeenCalledWith('007', 1, 11)
  })

  it('adds the cheapest live sale item', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([liveSale(11, 19000, 4), liveSale(12, 15000, 4)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await screen.findByText('15.000 ₫')
    await userEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    expect(addCartItem).toHaveBeenCalledWith('m1', 1, 12)
  })

  it('skips a sold-out cheaper sale for an in-stock pricier one', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([liveSale(12, 15000, 0), liveSale(11, 19000, 4)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    expect(await screen.findByText('19.000 ₫')).toBeTruthy()
    expect(screen.getByText('Only 4 left')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    expect(addCartItem).toHaveBeenCalledWith('m1', 1, 11)
  })

  it('shows Only N left at the threshold of 5', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([liveSale(11, 19000, 5)])
    renderApp('/manga/m1')
    expect(await screen.findByText('Only 5 left')).toBeTruthy()
  })

  it('shows no stock line above the threshold', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([liveSale(11, 19000, 6)])
    renderApp('/manga/m1')
    await screen.findByRole('button', { name: 'Add to cart' })
    expect(screen.queryByText(/left$/)).toBeNull()
  })

  it('shows Not on sale yet and no buy button when no sale is live', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    renderApp('/manga/m1')
    expect(await screen.findByText('Not on sale yet')).toBeTruthy()
    expect(screen.getByText('25.000 ₫')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add to cart' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Out of stock' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Back to catalog' })).toBeTruthy()
  })

  it('shows a disabled Out of stock when the live sale item is sold out', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([liveSale(11, 19000, 0)])
    renderApp('/manga/m1')
    const button = await screen.findByRole('button', { name: 'Out of stock' })
    expect(button.disabled).toBe(true)
    await userEvent.click(button)
    expect(addCartItem).not.toHaveBeenCalled()
    expect(screen.queryByText('Not on sale yet')).toBeNull()
  })

  it('does not send guests to login from Out of stock', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([liveSale(11, 19000, 0)])
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Out of stock' }))
    expect(screen.getByTestId('location').textContent).toBe('/manga/m1')
  })

  it('does not claim Not on sale yet while sales are still loading', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockReturnValue(new Promise(() => {}))
    renderApp('/manga/m1')
    await screen.findByRole('heading', { level: 1, name: 'Đảo Hải Tặc' })
    expect(screen.queryByText('Not on sale yet')).toBeNull()
  })

  it('says sale prices failed to load, without claiming Not on sale yet, and retries', async () => {
    signInAs(customer)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([saleFor('m1', 19000)])
    renderApp('/manga/m1')
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load sale prices")
    expect(screen.queryByText('Not on sale yet')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add to cart' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Add to cart' })).toBeTruthy()
    expect(screen.getByText('19.000 ₫')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(listFlashSales).toHaveBeenCalledTimes(2)
  })

  it('ignores sales that do not include this volume', async () => {
    getManga.mockResolvedValue(sampleManga[1])
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    renderApp('/manga/m2')
    expect(await screen.findByText('22.000 ₫')).toBeTruthy()
    expect(listFlashSales).toHaveBeenCalled()
    expect(screen.queryByText('Flash sale')).toBeNull()
    expect(await screen.findByText('Not on sale yet')).toBeTruthy()
  })
})
