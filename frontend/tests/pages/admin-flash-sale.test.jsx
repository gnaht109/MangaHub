import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter, Link, useLocation, useNavigate } from 'react-router'
import { AuthProvider } from '../../src/auth/AuthContext.jsx'
import { CartProvider } from '../../src/cart/CartContext.jsx'
import AppRoutes from '../../src/routes.jsx'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { signInAs, customer, admin } from '../support/fixtures.js'
import { listFlashSales, createFlashSale, addFlashSaleItems, updateFlashSale, updateFlashSaleItem, removeFlashSaleItem, cancelFlashSale } from '../../src/lib/flashSale.js'
import { listManga } from '../../src/lib/manga.js'
import { ApiError } from '../../src/lib/api.js'

vi.mock('../../src/lib/flashSale.js', () => ({ listFlashSales: vi.fn(), createFlashSale: vi.fn(), addFlashSaleItems: vi.fn(), updateFlashSale: vi.fn(), updateFlashSaleItem: vi.fn(), removeFlashSaleItem: vi.fn(), cancelFlashSale: vi.fn() }))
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

  it('labels a cancelled sale and offers no Edit', async () => {
    listFlashSales.mockResolvedValue([{ id: 10, name: 'Pulled drop', startDate: '2026-12-01', endDate: '2026-12-20', status: 'CANCELLED', items: [item(4, 2)] }])
    signInAs(admin)
    renderApp('/admin/flash-sales')
    const row = within(await screen.findByRole('table')).getAllByRole('row')[1]
    expect(within(row).getByText('Cancelled')).toBeTruthy()
    expect(within(row).queryByRole('link', { name: /Edit/ })).toBeNull()
  })

  it('blocks customers', () => {
    signInAs(customer)
    renderApp('/admin/flash-sales')
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy()
  })

  it.each(['/admin/flash-sales/new', '/admin/flash-sales/7'])('blocks customers on %s', (path) => {
    signInAs(customer)
    renderApp(path)
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy()
  })

  it('says so when there are no sales yet', async () => {
    listFlashSales.mockResolvedValue([])
    signInAs(admin)
    renderApp('/admin/flash-sales')
    expect(await screen.findByText('No flash sales yet.')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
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

  it('does not create the sale while an item row is invalid', async () => {
    renderApp('/admin/flash-sales/new')
    await fillSale()
    await screen.findByRole('option', { name: 'One Piece' })
    await userEvent.selectOptions(screen.getByLabelText('Title'), 'One Piece')
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    expect(screen.getByText('Price is required')).toBeTruthy()
    expect(createFlashSale).not.toHaveBeenCalled()
  })

  it('replaces the new-sale page in history, so Back goes to the list', async () => {
    createFlashSale.mockResolvedValue({ id: 7, items: [] })
    addFlashSaleItems.mockResolvedValue({ id: 7, items: [] })
    function Back() { const navigate = useNavigate(); return <button type="button" onClick={() => navigate(-1)}>back</button> }
    function Where() { return <p data-testid="where">{useLocation().pathname}</p> }
    render(
      <AuthProvider>
        <CartProvider>
          <MemoryRouter initialEntries={['/admin/flash-sales', '/admin/flash-sales/new']} initialIndex={1}>
            <AppRoutes />
            <Back />
            <Where />
          </MemoryRouter>
        </CartProvider>
      </AuthProvider>,
    )
    await fillSale()
    await fillRow()
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/admin/flash-sales/7'))
    await userEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(screen.getByTestId('where').textContent).toBe('/admin/flash-sales')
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

  it('consumes the handoff from history so Back/reload cannot re-seed rows', async () => {
    const State = () => <p data-testid="state">{JSON.stringify(useLocation().state)}</p>
    const entry = { pathname: '/admin/flash-sales/7', state: { itemsError: 'x', pendingRows: [{ mangaId: '1', discountedPrice: '30000', stockQuantity: '5' }] } }
    render(
      <AuthProvider><CartProvider>
        <MemoryRouter initialEntries={[entry]}><AppRoutes /><State /></MemoryRouter>
      </CartProvider></AuthProvider>,
    )
    expect(await screen.findByLabelText('Title')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('null'))
    expect(screen.getAllByLabelText('Title')).toHaveLength(1)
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

describe('Admin flash sale edit flow', () => {
  const MANGA = [
    { id: 1, title: 'One Piece', author: 'Oda', description: '', basePrice: 42000 },
    { id: 2, title: 'Naruto', author: 'K', description: '', basePrice: 40000 },
  ]
  const saved = { id: 8, mangaId: 1, mangaTitle: 'One Piece', originalPrice: 42000, discountedPrice: 30000, stockQuantity: 5, availableStock: 5 }
  const sale = (over) => ({ id: 7, name: 'Winter', startDate: '2026-12-02', endDate: '2027-12-09', status: 'UPCOMING', items: [saved], ...over })
  const location = () => screen.getByTestId('location').textContent

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 12))
    vi.clearAllMocks()
    listManga.mockResolvedValue(MANGA)
    listFlashSales.mockResolvedValue([sale()])
    signInAs(admin)
  })
  afterEach(() => { vi.useRealTimers() })

  it('shows a Saved status on a saved row until its inputs change', async () => {
    updateFlashSaleItem.mockResolvedValue(sale())
    renderApp('/admin/flash-sales/7')
    await screen.findByText('One Piece')
    await userEvent.click(screen.getByRole('button', { name: 'Save One Piece' }))
    expect((await screen.findByRole('status')).textContent).toBe('Saved.')
    await userEvent.type(screen.getByLabelText('Quantity'), '1')
    expect(screen.queryByRole('status')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Save One Piece' }))
    await screen.findByRole('status')
    await userEvent.type(screen.getByLabelText('Sale price (VND)'), '0')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('stops Enter in a row input from reaching the sale form', async () => {
    updateFlashSaleItem.mockResolvedValue(sale())
    renderApp('/admin/flash-sales/7')
    const price = await screen.findByLabelText('Sale price (VND)')
    // false = the keydown was default-prevented, so the browser will not submit the form
    expect(fireEvent.keyDown(price, { key: 'Enter' })).toBe(false)
  })

  it('links back to the flash sale list', async () => {
    renderApp('/admin/flash-sales/7')
    await screen.findByText('One Piece')
    await userEvent.click(screen.getByRole('link', { name: 'Flash sales' }))
    expect(location()).toBe('/admin/flash-sales')
  })

  it('reports a failed title load and disables Add item until retried', async () => {
    listManga.mockRejectedValueOnce(new ApiError(500, 'boom'))
    renderApp('/admin/flash-sales/7')
    await screen.findByText("Couldn't load titles")
    expect(screen.getByRole('button', { name: 'Add item' }).disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText("Couldn't load titles")).toBeNull())
    expect(screen.getByRole('button', { name: 'Add item' }).disabled).toBe(false)
  })

  it('drops the handoff banner once the handed-off rows are saved and does not replay it', async () => {
    createFlashSale.mockResolvedValue({ id: 7, items: [] })
    addFlashSaleItems.mockRejectedValueOnce(new ApiError(500, 'Items failed.'))
    listFlashSales.mockResolvedValue([sale({ items: [], startDate: '2026-12-02', endDate: '2026-12-09' })])
    renderApp('/admin/flash-sales/new')
    await userEvent.type(await screen.findByLabelText('Name'), 'Winter')
    await userEvent.type(screen.getByLabelText('Start date'), '2026-12-02')
    await userEvent.type(screen.getByLabelText('End date'), '2026-12-09')
    await screen.findByRole('option', { name: 'One Piece' })
    await userEvent.selectOptions(screen.getByLabelText('Title'), 'One Piece')
    await userEvent.type(screen.getByLabelText('Sale price (VND)'), '30000')
    await userEvent.type(screen.getByLabelText('Quantity'), '5')
    await userEvent.click(screen.getByRole('button', { name: 'Create sale' }))
    expect(await screen.findByText('The sale was created, but its items were not added')).toBeTruthy()
    addFlashSaleItems.mockResolvedValue(sale())
    await userEvent.click(screen.getByRole('button', { name: 'Save item 1' }))
    await waitFor(() => expect(screen.queryByText('The sale was created, but its items were not added')).toBeNull())
    expect(screen.queryByLabelText('Title')).toBeNull()
  })

  it('loads the sale, shows saved titles as text', async () => {
    renderApp('/admin/flash-sales/7')
    expect((await screen.findByLabelText('Name')).value).toBe('Winter')
    expect(screen.getByLabelText('Start date').value).toBe('2026-12-02')
    expect(screen.getByText('One Piece')).toBeTruthy()
    expect(screen.queryByLabelText('Title')).toBeNull()
    expect(screen.getByLabelText('Sale price (VND)').value).toBe('30000')
    expect(screen.getByLabelText('Quantity').value).toBe('5')
  })

  it('saves the sale fields', async () => {
    updateFlashSale.mockResolvedValue(sale())
    renderApp('/admin/flash-sales/7')
    const name = await screen.findByLabelText('Name')
    await userEvent.clear(name)
    await userEvent.type(name, ' Summer ')
    await userEvent.click(screen.getByRole('button', { name: 'Save sale' }))
    expect(await screen.findByText('Sale saved.')).toBeTruthy()
    expect(updateFlashSale).toHaveBeenCalledWith(7, { name: 'Summer', startDate: '2026-12-02', endDate: '2027-12-09' })
  })

  it('saves a changed saved item and shows a rejection on that row only', async () => {
    listFlashSales.mockResolvedValue([sale({ items: [saved, { ...saved, id: 9, mangaId: 2, mangaTitle: 'Naruto', originalPrice: 40000 }] })])
    updateFlashSaleItem.mockResolvedValueOnce(sale()).mockRejectedValueOnce(new ApiError(409, 'Cannot go below sold units.'))
    renderApp('/admin/flash-sales/7')
    await screen.findByText('Naruto')
    const prices = screen.getAllByLabelText('Sale price (VND)')
    await userEvent.clear(prices[0])
    await userEvent.type(prices[0], '25000')
    await userEvent.click(screen.getByRole('button', { name: 'Save One Piece' }))
    await waitFor(() => expect(updateFlashSaleItem).toHaveBeenCalledWith(7, 8, { discountedPrice: 25000, stockQuantity: 5 }))
    await userEvent.click(screen.getByRole('button', { name: 'Save Naruto' }))
    expect(await screen.findByText('Cannot go below sold units.')).toBeTruthy()
    expect(screen.getAllByText('Cannot go below sold units.')).toHaveLength(1)
    expect(screen.getAllByLabelText('Sale price (VND)')[0].value).toBe('25000')
  })

  it('validates a saved item before the request (quantity 0 is allowed)', async () => {
    renderApp('/admin/flash-sales/7')
    const price = await screen.findByLabelText('Sale price (VND)')
    await userEvent.clear(price)
    await userEvent.click(screen.getByRole('button', { name: 'Save One Piece' }))
    expect(screen.getByText('Price is required')).toBeTruthy()
    expect(updateFlashSaleItem).not.toHaveBeenCalled()
    await userEvent.type(price, '25000')
    const qty = screen.getByLabelText('Quantity')
    await userEvent.clear(qty)
    await userEvent.type(qty, '0')
    updateFlashSaleItem.mockResolvedValue(sale())
    await userEvent.click(screen.getByRole('button', { name: 'Save One Piece' }))
    await waitFor(() => expect(updateFlashSaleItem).toHaveBeenCalledWith(7, 8, { discountedPrice: 25000, stockQuantity: 0 }))
  })

  it('ignores a second click while a row is saving', async () => {
    updateFlashSaleItem.mockReturnValue(new Promise(() => {}))
    renderApp('/admin/flash-sales/7')
    await screen.findByLabelText('Name')
    const save = screen.getByRole('button', { name: 'Save One Piece' })
    await userEvent.click(save)
    await userEvent.click(save)
    expect(updateFlashSaleItem).toHaveBeenCalledTimes(1)
    expect(save.disabled).toBe(true)
  })

  it('Enter in a saved row saves that row, not the sale', async () => {
    updateFlashSaleItem.mockResolvedValue(sale())
    renderApp('/admin/flash-sales/7')
    const price = await screen.findByLabelText('Sale price (VND)')
    await userEvent.clear(price)
    await userEvent.type(price, '25000{enter}')
    await waitFor(() => expect(updateFlashSaleItem).toHaveBeenCalledWith(7, 8, { discountedPrice: 25000, stockQuantity: 5 }))
    expect(updateFlashSale).not.toHaveBeenCalled()
    expect(screen.queryByText('Sale saved.')).toBeNull()
  })

  it('Enter in a new row adds that row, not the sale', async () => {
    addFlashSaleItems.mockResolvedValue(sale({ items: [saved, { id: 9, mangaId: 2, mangaTitle: 'Naruto', originalPrice: 40000, discountedPrice: 20000, stockQuantity: 3, availableStock: 3 }] }))
    renderApp('/admin/flash-sales/7')
    await screen.findByLabelText('Name')
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await userEvent.selectOptions(await screen.findByLabelText('Title'), 'Naruto')
    await userEvent.type(screen.getAllByLabelText('Sale price (VND)')[1], '20000')
    await userEvent.type(screen.getAllByLabelText('Quantity')[1], '3{enter}')
    await waitFor(() => expect(addFlashSaleItems).toHaveBeenCalledWith(7, [{ mangaId: 2, discountedPrice: 20000, stockQuantity: 3 }]))
    expect(updateFlashSale).not.toHaveBeenCalled()
  })

  it('adds a new row and turns it into a saved row', async () => {
    addFlashSaleItems.mockResolvedValue(sale({ items: [saved, { id: 9, mangaId: 2, mangaTitle: 'Naruto', originalPrice: 40000, discountedPrice: 20000, stockQuantity: 3, availableStock: 3 }] }))
    renderApp('/admin/flash-sales/7')
    await screen.findByLabelText('Name')
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await screen.findByRole('option', { name: 'Naruto' })
    await userEvent.selectOptions(screen.getByLabelText('Title'), 'Naruto')
    await userEvent.type(screen.getAllByLabelText('Sale price (VND)')[1], '20000')
    await userEvent.type(screen.getAllByLabelText('Quantity')[1], '3')
    await userEvent.click(screen.getByRole('button', { name: 'Save item 1' }))
    expect(await screen.findByRole('button', { name: 'Save Naruto' })).toBeTruthy()
    expect(addFlashSaleItems).toHaveBeenCalledWith(7, [{ mangaId: 2, discountedPrice: 20000, stockQuantity: 3 }])
    expect(screen.queryByLabelText('Title')).toBeNull()
    // saved row now keeps its server id
    updateFlashSaleItem.mockResolvedValue(sale())
    await userEvent.click(screen.getByRole('button', { name: 'Save Naruto' }))
    await waitFor(() => expect(updateFlashSaleItem).toHaveBeenCalledWith(7, 9, { discountedPrice: 20000, stockQuantity: 3 }))
  })

  it('shows an add failure on the new row and keeps it', async () => {
    addFlashSaleItems.mockRejectedValue(new ApiError(409, 'This item has already been added.'))
    renderApp('/admin/flash-sales/7')
    await screen.findByLabelText('Name')
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await userEvent.selectOptions(await screen.findByLabelText('Title'), 'Naruto')
    await userEvent.type(screen.getAllByLabelText('Sale price (VND)')[1], '20000')
    await userEvent.type(screen.getAllByLabelText('Quantity')[1], '3')
    await userEvent.click(screen.getByRole('button', { name: 'Save item 1' }))
    expect(await screen.findByText('This item has already been added.')).toBeTruthy()
    expect(screen.getByLabelText('Title').value).toBe('2')
  })

  it('removes a saved row through the API and an unsaved row locally', async () => {
    removeFlashSaleItem.mockResolvedValue(sale({ items: [] }))
    renderApp('/admin/flash-sales/7')
    await screen.findByLabelText('Name')
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove item 1' }))
    expect(removeFlashSaleItem).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Remove One Piece' }))
    await waitFor(() => expect(screen.queryByText('One Piece')).toBeNull())
    expect(removeFlashSaleItem).toHaveBeenCalledWith(7, 8)
  })

  it('keeps a saved row when removing it fails', async () => {
    removeFlashSaleItem.mockRejectedValue(new ApiError(409, 'Item already has orders.'))
    renderApp('/admin/flash-sales/7')
    await userEvent.click(await screen.findByRole('button', { name: 'Remove One Piece' }))
    expect(await screen.findByText('Item already has orders.')).toBeTruthy()
    expect(screen.getByText('One Piece')).toBeTruthy()
  })

  it('excludes saved titles from the new row picker', async () => {
    renderApp('/admin/flash-sales/7')
    await screen.findByLabelText('Name')
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    const select = await screen.findByLabelText('Title')
    await screen.findByRole('option', { name: 'Naruto' })
    expect(within(select).queryByRole('option', { name: 'One Piece' })).toBeNull()
  })

  describe('cancel', () => {
    let confirm
    beforeEach(() => { confirm = vi.spyOn(window, 'confirm') })
    afterEach(() => confirm.mockRestore())

    it('does nothing when the confirmation is declined', async () => {
      confirm.mockReturnValue(false)
      renderApp('/admin/flash-sales/7')
      await userEvent.click(await screen.findByRole('button', { name: 'Cancel sale' }))
      expect(cancelFlashSale).not.toHaveBeenCalled()
      expect(location()).toBe('/admin/flash-sales/7')
    })

    it('cancels, goes to the list and confirms it', async () => {
      confirm.mockReturnValue(true)
      cancelFlashSale.mockResolvedValue(sale())
      renderApp('/admin/flash-sales/7')
      await userEvent.click(await screen.findByRole('button', { name: 'Cancel sale' }))
      expect(await screen.findByRole('heading', { level: 1, name: 'Admin · Flash sales' })).toBeTruthy()
      expect(cancelFlashSale).toHaveBeenCalledWith(7)
      expect(location()).toBe('/admin/flash-sales')
      expect(screen.getByText('"Winter" was cancelled.')).toBeTruthy()
      expect(screen.queryByText(/backend/)).toBeNull()
    })

    it('shows a cancel failure on the page', async () => {
      confirm.mockReturnValue(true)
      cancelFlashSale.mockRejectedValue(new ApiError(409, 'Cannot cancel.'))
      renderApp('/admin/flash-sales/7')
      await userEvent.click(await screen.findByRole('button', { name: 'Cancel sale' }))
      expect(await screen.findByText('Cannot cancel.')).toBeTruthy()
      expect(location()).toBe('/admin/flash-sales/7')
    })
  })

  it.each(['ENDED', 'CANCELLED'])('is read-only for a %s sale', async (status) => {
    listFlashSales.mockResolvedValue([sale({ status })])
    renderApp('/admin/flash-sales/7')
    await screen.findByText(/One Piece/)
    for (const name of ['Save sale', 'Add item', 'Cancel sale']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.queryByRole('button', { name: /^(Save|Remove)/ })).toBeNull()
  })

  it('reports an unknown sale', async () => {
    renderApp('/admin/flash-sales/999')
    expect(await screen.findByText('Flash sale not found')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Flash sales/ }).getAttribute('href')).toBe('/admin/flash-sales')
    expect(screen.queryByLabelText('Name')).toBeNull()
  })

  it('offers only Try again when the sale cannot be loaded', async () => {
    listFlashSales.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce([sale()])
    renderApp('/admin/flash-sales/7')
    expect(await screen.findByText('boom')).toBeTruthy()
    expect(screen.queryByLabelText('Name')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add item' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect((await screen.findByLabelText('Name')).value).toBe('Winter')
  })

  it('reloads when the route id changes', async () => {
    listFlashSales.mockResolvedValue([sale(), sale({ id: 8, name: 'Spring', items: [] })])
    render(
      <AuthProvider>
        <CartProvider>
          <MemoryRouter initialEntries={['/admin/flash-sales/7']}>
            <AppRoutes />
            <Link to="/admin/flash-sales/8">go to 8</Link>
          </MemoryRouter>
        </CartProvider>
      </AuthProvider>,
    )
    expect((await screen.findByLabelText('Name')).value).toBe('Winter')
    await userEvent.type(screen.getByLabelText('Name'), ' edited')
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    expect(screen.getByLabelText('Title')).toBeTruthy()
    await userEvent.click(screen.getByRole('link', { name: 'go to 8' }))
    await waitFor(() => expect(screen.getByLabelText('Name').value).toBe('Spring'))
    expect(screen.queryByText('One Piece')).toBeNull()
    expect(screen.queryByLabelText('Title')).toBeNull()
  })
})
