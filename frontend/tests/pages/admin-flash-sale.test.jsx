import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { signInAs, customer, admin } from '../support/fixtures.js'
import { listFlashSales, createFlashSale, addFlashSaleItems } from '../../src/lib/flashSale.js'
import { listManga } from '../../src/lib/manga.js'
import { ApiError } from '../../src/lib/api.js'

vi.mock('../../src/lib/flashSale.js', () => ({ listFlashSales: vi.fn(), createFlashSale: vi.fn(), addFlashSaleItems: vi.fn() }))
vi.mock('../../src/lib/manga.js', () => ({ listManga: vi.fn(), getManga: vi.fn(), createManga: vi.fn() }))

const item = (id, availableStock) => ({ id, mangaId: 'm1', mangaTitle: 'Monster', originalPrice: 50000, discountedPrice: 40000, stockQuantity: 10, availableStock })
const sales = [
  { id: 7, name: 'Winter drop', startDate: '2026-12-01', endDate: '2026-12-20', status: 'ACTIVE', items: [item(1, 3), item(2, 5)] },
  { id: 8, name: 'Old sale', startDate: '2026-01-01', endDate: '2026-01-05', status: 'ENDED', items: [item(3, 0)] },
  { id: 9, name: 'Spring soon', startDate: '2027-03-01', endDate: '2027-03-09', status: 'UPCOMING', items: [] },
]

describe('Admin flash sales', () => {
  beforeEach(() => { vi.clearAllMocks(); listManga.mockResolvedValue([]) })

  it('adds flash sale links to the admin toolbar', async () => {
    signInAs(admin)
    renderApp('/admin')
    expect((await screen.findByRole('link', { name: 'New flash sale' })).getAttribute('href')).toBe('/admin/flash-sales/new')
    expect(screen.getByRole('link', { name: 'Flash sales' }).getAttribute('href')).toBe('/admin/flash-sales')
  })

  it('lists sales in API order with stock left', async () => {
    listFlashSales.mockResolvedValue(sales)
    signInAs(admin)
    renderApp('/admin/flash-sales')
    expect(screen.getByRole('heading', { level: 1, name: 'Admin · Flash sales' })).toBeTruthy()
    const table = await screen.findByRole('table')
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(4)
    expect(within(rows[1]).getAllByRole('cell')[0].textContent).toBe('Winter drop')
    expect(within(rows[1]).getByText('8')).toBeTruthy()
    expect(within(rows[1]).getByText(/Active/)).toBeTruthy()
    expect(within(rows[1]).getByText(/2026-12-01/)).toBeTruthy()
    expect(within(rows[2]).getByText('Old sale')).toBeTruthy()
    expect(within(rows[3]).getAllByRole('cell')[0].textContent).toBe('Spring soon')
    expect(screen.getByRole('link', { name: 'New flash sale' }).getAttribute('href')).toBe('/admin/flash-sales/new')
  })

  it('offers Edit only for sales that have not ended', async () => {
    listFlashSales.mockResolvedValue(sales)
    signInAs(admin)
    renderApp('/admin/flash-sales')
    const rows = within(await screen.findByRole('table')).getAllByRole('row')
    expect(within(rows[1]).getByRole('link', { name: /Edit/ }).getAttribute('href')).toBe('/admin/flash-sales/7')
    expect(within(rows[2]).queryByRole('link', { name: /Edit/ })).toBeNull()
    expect(within(rows[3]).getByRole('link', { name: /Edit/ }).getAttribute('href')).toBe('/admin/flash-sales/9')
  })

  it('blocks customers', () => {
    signInAs(customer)
    renderApp('/admin/flash-sales')
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy()
  })

  it('shows an error and retries', async () => {
    listFlashSales.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(sales)
    signInAs(admin)
    renderApp('/admin/flash-sales')
    expect(await screen.findByText('boom')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('table')).toBeTruthy()
    expect(listFlashSales).toHaveBeenCalledTimes(2)
  })
})

describe('Admin flash sale create flow', () => {
  const MANGA = [{ id: 1, title: 'One Piece', author: 'Oda', description: '', basePrice: 42000 }]
  const tomorrow = () => { const d = new Date(Date.now() + 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const later = () => { const d = new Date(Date.now() + 5 * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const location = () => screen.getByTestId('location').textContent

  beforeEach(() => {
    vi.clearAllMocks()
    listManga.mockResolvedValue(MANGA)
    listFlashSales.mockResolvedValue([{ id: 7, name: 'Winter', startDate: tomorrow(), endDate: later(), status: 'UPCOMING', items: [] }])
    signInAs(admin)
  })

  async function fillSale(name = 'Winter') {
    await userEvent.type(await screen.findByLabelText('Name'), name)
    await userEvent.type(screen.getByLabelText('Start date'), tomorrow())
    await userEvent.type(screen.getByLabelText('End date'), later())
  }
  async function fillRow() {
    await screen.findByRole('option', { name: 'One Piece' })
    await userEvent.selectOptions(screen.getByLabelText('Title'), 'One Piece')
    await userEvent.type(screen.getByLabelText('Sale price (VND)'), '30000')
    await userEvent.type(screen.getByLabelText('Quantity'), '5')
  }

  it('validates before any request', async () => {
    renderApp('/admin/flash-sales/new')
    expect(screen.getByRole('heading', { level: 1, name: 'Admin · New flash sale' })).toBeTruthy()
    await userEvent.click(await screen.findByRole('button', { name: 'Create sale' }))
    expect(screen.getByText('Name is required')).toBeTruthy()
    expect(createFlashSale).not.toHaveBeenCalled()
  })

  it('creates the sale, then adds the items, then opens the edit page', async () => {
    createFlashSale.mockResolvedValue({ id: 7, items: [] })
    addFlashSaleItems.mockResolvedValue({ id: 7, items: [] })
    renderApp('/admin/flash-sales/new')
    await fillSale()
    await fillRow()
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    await screen.findByRole('heading', { level: 1, name: 'Admin · Edit flash sale' })
    expect(createFlashSale).toHaveBeenCalledTimes(1)
    expect(createFlashSale).toHaveBeenCalledWith({ name: 'Winter', startDate: tomorrow(), endDate: later() })
    expect(addFlashSaleItems).toHaveBeenCalledWith(7, [{ mangaId: 1, discountedPrice: 30000, stockQuantity: 5 }])
    expect(location()).toBe('/admin/flash-sales/7')
  })

  it('creates a sale with no rows without calling the items endpoint', async () => {
    createFlashSale.mockResolvedValue({ id: 7, items: [] })
    renderApp('/admin/flash-sales/new')
    await fillSale()
    await userEvent.click(screen.getByRole('button', { name: 'Remove item 1' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    await screen.findByRole('heading', { name: 'Admin · Edit flash sale' })
    expect(addFlashSaleItems).not.toHaveBeenCalled()
    expect(location()).toBe('/admin/flash-sales/7')
  })

  it('ignores a second click while creating', async () => {
    createFlashSale.mockReturnValue(new Promise(() => {}))
    renderApp('/admin/flash-sales/new')
    await fillSale()
    await userEvent.click(screen.getByRole('button', { name: 'Remove item 1' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    const busy = screen.getByRole('button', { name: 'Creating…' })
    expect(busy.disabled).toBe(true)
    await userEvent.click(busy)
    expect(createFlashSale).toHaveBeenCalledTimes(1)
  })

  it('keeps the rows on the edit page when adding items fails', async () => {
    createFlashSale.mockResolvedValue({ id: 7, items: [] })
    addFlashSaleItems.mockRejectedValue(new ApiError(409, 'This item has already been added.'))
    renderApp('/admin/flash-sales/new')
    await fillSale()
    await fillRow()
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    expect(await screen.findByText('This item has already been added.')).toBeTruthy()
    expect(location()).toBe('/admin/flash-sales/7')
    expect(screen.getByLabelText('Title').value).toBe('1')
    expect(screen.getByLabelText('Sale price (VND)').value).toBe('30000')
    expect(screen.getByLabelText('Quantity').value).toBe('5')
    expect(createFlashSale).toHaveBeenCalledTimes(1)
  })

  it('shows a create failure and keeps what was typed', async () => {
    createFlashSale.mockRejectedValue(new ApiError(409, 'This flash sale already exists.'))
    renderApp('/admin/flash-sales/new')
    await fillSale()
    await userEvent.click(screen.getByRole('button', { name: 'Remove item 1' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    expect(within(await screen.findByRole('alert')).getByText('This flash sale already exists.')).toBeTruthy()
    expect(screen.getByLabelText('Name').value).toBe('Winter')
  })
  it('keeps handed-off rows independent of rows added afterwards', async () => {
    createFlashSale.mockResolvedValue({ id: 7, items: [] })
    addFlashSaleItems.mockRejectedValue(new ApiError(409, 'This item has already been added.'))
    renderApp('/admin/flash-sales/new')
    await fillSale()
    await fillRow()
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    await screen.findByText('This item has already been added.')
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    const prices = screen.getAllByLabelText('Sale price (VND)')
    expect(prices).toHaveLength(2)
    await userEvent.type(prices[1], '111')
    expect(screen.getAllByLabelText('Sale price (VND)')[0].value).toBe('30000')
    expect(screen.getAllByLabelText('Sale price (VND)')).toHaveLength(2)
  })

  it('shows the base price of the chosen title', async () => {
    renderApp('/admin/flash-sales/new')
    await fillRow()
    expect(screen.getByText(/Base price/).textContent).toContain('42.000')
  })

  it('excludes titles already used by other rows and saved items', async () => {
    listManga.mockResolvedValue([...MANGA, { id: 2, title: 'Naruto', author: 'K', description: '', basePrice: 40000 }])
    renderApp('/admin/flash-sales/new')
    await fillRow()
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    const [first, second] = screen.getAllByLabelText('Title')
    expect(within(first).getByRole('option', { name: 'One Piece' })).toBeTruthy()
    expect(within(second).queryByRole('option', { name: 'One Piece' })).toBeNull()
    expect(within(second).getByRole('option', { name: 'Naruto' })).toBeTruthy()
  })

  it('excludes titles already saved in the sale from pending rows', async () => {
    listFlashSales.mockResolvedValue([{ id: 7, name: 'Winter', startDate: tomorrow(), endDate: later(), status: 'UPCOMING', items: [{ id: 1, mangaId: 1, mangaTitle: 'One Piece', discountedPrice: 30000, stockQuantity: 5, availableStock: 5 }] }])
    renderApp('/admin/flash-sales/7')
    await screen.findByText(/One Piece/)
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    expect(within(screen.getByLabelText('Title')).queryByRole('option', { name: 'One Piece' })).toBeNull()
  })
  it('keeps keys unique when earlier rows were removed before the handoff', async () => {
    listManga.mockResolvedValue([...MANGA, { id: 2, title: 'Naruto', author: 'K', description: '', basePrice: 40000 }])
    createFlashSale.mockResolvedValue({ id: 7, items: [] })
    addFlashSaleItems.mockRejectedValue(new ApiError(409, 'This item has already been added.'))
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderApp('/admin/flash-sales/new')
    await fillSale()
    await screen.findByRole('option', { name: 'One Piece' })
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove item 1' }))
    const [t1, t2] = screen.getAllByLabelText('Title')
    await userEvent.selectOptions(t1, 'One Piece')
    await userEvent.selectOptions(t2, 'Naruto')
    const [p1, p2] = screen.getAllByLabelText('Sale price (VND)')
    await userEvent.type(p1, '30000')
    await userEvent.type(p2, '20000')
    const [q1, q2] = screen.getAllByLabelText('Quantity')
    await userEvent.type(q1, '5')
    await userEvent.type(q2, '6')
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    await screen.findByText('This item has already been added.')
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await userEvent.type(screen.getAllByLabelText('Sale price (VND)')[2], '111')
    expect(screen.getAllByLabelText('Sale price (VND)').map((e) => e.value)).toEqual(['30000', '20000', '111'])
    expect(errors.mock.calls.filter((c) => String(c[0]).includes('same key'))).toEqual([])
    errors.mockRestore()
  })
})
