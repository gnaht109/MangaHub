import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { sampleManga, signInAs, customer, admin } from '../support/fixtures.js'
import { clearSession } from '../../src/lib/session.js'
import { ApiError } from '../../src/lib/api.js'
import { getManga, listManga } from '../../src/lib/manga.js'
import { addCartItem } from '../../src/lib/cart.js'
import { listFlashSales } from '../../src/lib/flashSale.js'

vi.mock('../../src/lib/manga.js', () => ({ listManga: vi.fn(), getManga: vi.fn(), createManga: vi.fn() }))
vi.mock('../../src/lib/cart.js', () => ({ getCart: vi.fn(async () => ({ id: 1, items: [], subTotal: 0 })), addCartItem: vi.fn(), removeCartItem: vi.fn() }))
vi.mock('../../src/lib/flashSale.js', () => ({ listFlashSales: vi.fn(async () => []) }))

// Shapes mirror GET /api/flash-sale (checked against the live backend 2026-12-01).
const saleItem = (o) => ({ id: 11, mangaId: 'm1', mangaTitle: 'Đảo Hải Tặc', flashSaleId: 7, originalPrice: 25000, discountedPrice: 19000, stockQuantity: 5, availableStock: 3, ...o })
const activeSale = (id, items) => ({ id, name: `Sale ${id}`, startDate: '2026-12-01', endDate: '2026-12-08', status: 'ACTIVE', userId: 9, items })

const saleFor = (mangaId, discountedPrice) => activeSale(7, [saleItem({ mangaId, discountedPrice })])

// One ACTIVE sale holding a single m1 item; the item id doubles as the sale id.
const liveSale = (itemId, discountedPrice, availableStock) =>
  activeSale(itemId, [saleItem({ id: itemId, flashSaleId: itemId, discountedPrice, availableStock })])

describe('MangaDetail', () => {
  beforeEach(() => { vi.clearAllMocks(); signInAs(customer) })

  // Manga and flash-sale GETs are public (6918f80); only the cart needs a sign-in.
  it('shows the volume and its sale price to guests', async () => {
    clearSession()
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    renderApp('/manga/m1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Đảo Hải Tặc' })).toBeTruthy()
    expect(await screen.findByText('19.000 ₫')).toBeTruthy()
    expect(screen.getByTestId('location').textContent).toBe('/manga/m1')
  })

  it('sends a guest who clicks Add to cart to sign in and back', async () => {
    clearSession()
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect((await screen.findByTestId('location')).textContent).toBe('/login?next=%2Fmanga%2Fm1')
    expect(addCartItem).not.toHaveBeenCalled()
  })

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

  it('adds the live sale item to the cart for signed-in users', async () => {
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
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValueOnce([liveSale(11, 19000, 3)]).mockResolvedValueOnce([liveSale(11, 19000, 2)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect(await screen.findByText('Only 2 left')).toBeTruthy()
    expect(screen.queryByText('Only 3 left')).toBeNull()
  })

  it('shows Out of stock once the add took the last copy', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValueOnce([liveSale(11, 19000, 1)]).mockResolvedValueOnce([liveSale(11, 19000, 0)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect((await screen.findByRole('button', { name: 'Out of stock' })).disabled).toBe(true)
    expect(screen.getByText('Added to your cart.')).toBeTruthy()
  })

  it('refreshes the sale stock after a rejected add too', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValueOnce([liveSale(11, 19000, 1)]).mockResolvedValueOnce([liveSale(11, 19000, 0)])
    addCartItem.mockRejectedValue(new ApiError(409, 'This flash sale item is out of stock.', 409))
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect((await screen.findByRole('alert')).textContent).toContain('This flash sale item is out of stock.')
    expect((await screen.findByRole('button', { name: 'Out of stock' })).disabled).toBe(true)
  })

  it('keeps the price, stock line and button on screen while the refresh is in flight', async () => {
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
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValueOnce([liveSale(11, 19000, 3)]).mockRejectedValueOnce(new Error('down'))
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load sale prices")
    expect(screen.getByText('Added to your cart.')).toBeTruthy()
  })

  it('clears the sale-price error once a later refresh succeeds', async () => {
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
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    addCartItem.mockReturnValue(new Promise(() => {}))
    renderApp('/manga/m1')
    const button = await screen.findByRole('button', { name: 'Add to cart' })
    await userEvent.click(button)
    expect(button.disabled).toBe(true)
  })

  it('shows the server message when the add fails', async () => {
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
    getManga.mockResolvedValue(sampleManga[0]) // backend normalises /manga/007 to id m1
    listFlashSales.mockResolvedValue([saleFor('m1', 19000)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/007')
    await screen.findByText('19.000 ₫')
    await userEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    expect(addCartItem).toHaveBeenCalledWith('007', 1, 11)
  })

  it('adds the cheapest live sale item', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([liveSale(11, 19000, 4), liveSale(12, 15000, 4)])
    addCartItem.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/manga/m1')
    await screen.findByText('15.000 ₫')
    await userEvent.click(screen.getByRole('button', { name: 'Add to cart' }))
    expect(addCartItem).toHaveBeenCalledWith('m1', 1, 12)
  })

  it('skips a sold-out cheaper sale for an in-stock pricier one', async () => {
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
    getManga.mockResolvedValue(sampleManga[0])
    renderApp('/manga/m1')
    expect(await screen.findByText('Not on sale yet')).toBeTruthy()
    expect(screen.getByText('25.000 ₫')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add to cart' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Out of stock' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Back to catalog' })).toBeTruthy()
  })

  it('shows a disabled Out of stock when the live sale item is sold out', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([liveSale(11, 19000, 0)])
    renderApp('/manga/m1')
    const button = await screen.findByRole('button', { name: 'Out of stock' })
    expect(button.disabled).toBe(true)
    await userEvent.click(button)
    expect(addCartItem).not.toHaveBeenCalled()
    expect(screen.queryByText('Not on sale yet')).toBeNull()
  })

  it.each([
    ['in stock', 3],
    ['sold out', 0],
  ])('shows admins no cart button when %s', async (_, availableStock) => {
    signInAs(admin)
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockResolvedValue([liveSale(11, 19000, availableStock)])
    renderApp('/manga/m1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Đảo Hải Tặc' })).toBeTruthy()
    await waitFor(() => expect(listFlashSales).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByRole('button', { name: 'Add to cart' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Out of stock' })).toBeNull()
  })

  it('does not claim Not on sale yet while sales are still loading', async () => {
    getManga.mockResolvedValue(sampleManga[0])
    listFlashSales.mockReturnValue(new Promise(() => {}))
    renderApp('/manga/m1')
    await screen.findByRole('heading', { level: 1, name: 'Đảo Hải Tặc' })
    expect(screen.queryByText('Not on sale yet')).toBeNull()
  })

  it('says sale prices failed to load, without claiming Not on sale yet, and retries', async () => {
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

  // Bug 8: one crashed page used to take the header with it and stayed until a full reload.
  it('keeps the header when the page crashes and recovers on the next page', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    onTestFinished(() => quiet.mockRestore())
    getManga.mockResolvedValueOnce(null) // a 200 with no body: MangaDetail reads manga.id and throws
    listManga.mockResolvedValueOnce([])
    renderApp('/manga/m1')
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy()
    await userEvent.click(screen.getByRole('link', { name: 'MangaHub' }))
    expect(await screen.findByRole('heading', { name: 'Printed manga, volume by volume.' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Something went wrong' })).toBeNull()
  })
})
