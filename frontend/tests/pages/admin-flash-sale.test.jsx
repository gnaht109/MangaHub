import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { signInAs, customer, admin } from '../support/fixtures.js'
import { listFlashSales } from '../../src/lib/flashSale.js'
import { listManga } from '../../src/lib/manga.js'

vi.mock('../../src/lib/flashSale.js', () => ({ listFlashSales: vi.fn() }))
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
