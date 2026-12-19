import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { sampleManga, signInAs, admin } from '../support/fixtures.js'
import { ApiError } from '../../src/lib/api.js'
import { getManga, listManga, updateManga } from '../../src/lib/manga.js'
import { listFlashSales } from '../../src/lib/flashSale.js'

vi.mock('../../src/lib/manga.js', () => ({ listManga: vi.fn(), getManga: vi.fn(), createManga: vi.fn(), updateManga: vi.fn() }))
vi.mock('../../src/lib/cart.js', () => ({ getCart: vi.fn(async () => ({ id: 1, items: [], subTotal: 0 })), addCartItem: vi.fn(), removeCartItem: vi.fn() }))
vi.mock('../../src/lib/flashSale.js', () => ({ listFlashSales: vi.fn(async () => []) }))

const manga = { ...sampleManga[0], imageUrl: 'https://res.cloudinary.com/x/c.png' }

async function openEdit(loaded = manga) {
  getManga.mockResolvedValue(loaded)
  renderApp(`/admin/titles/${loaded.id}`)
  await screen.findByDisplayValue(loaded.title)
}

const field = (label) => screen.getByLabelText(label)

describe('Admin edit title', () => {
  beforeEach(() => { vi.clearAllMocks(); signInAs(admin) })

  it('prefills the form and shows the current cover', async () => {
    await openEdit()
    expect(screen.getByRole('heading', { level: 1, name: 'Admin · Edit title' })).toBeTruthy()
    expect(getManga).toHaveBeenCalledWith('m1')
    expect(field('Title').value).toBe('Đảo Hải Tặc')
    expect(field('Author').value).toBe('Eiichiro Oda')
    expect(field('Description').value).toBe('Pirates.')
    expect(field('Base price (VND)').value).toBe('25000')
    expect(screen.getByRole('img', { name: 'Current cover' }).getAttribute('src')).toBe(manga.imageUrl)
  })

  it('saves trimmed values and the new cover once', async () => {
    let resolve
    updateManga.mockReturnValue(new Promise((r) => { resolve = r }))
    await openEdit()
    await userEvent.clear(field('Title'))
    await userEvent.type(field('Title'), '  One Piece  ')
    const cover = new File(['0123456789'], 'new.png', { type: 'image/png' })
    await userEvent.upload(field('Replace cover (optional)'), cover)
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saving…' }))
    expect(updateManga).toHaveBeenCalledTimes(1)
    expect(updateManga).toHaveBeenCalledWith('m1', { title: 'One Piece', author: 'Eiichiro Oda', description: 'Pirates.', basePrice: 25000 }, cover)

    resolve({ ...manga, title: 'One Piece', imageUrl: 'https://res.cloudinary.com/x/new.png' })
    expect(await screen.findByText('Changes saved')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'View on store' }).getAttribute('href')).toBe('/manga/m1')
    expect(field('Title').value).toBe('One Piece')
    expect(screen.getByRole('img', { name: 'Current cover' }).getAttribute('src')).toBe('https://res.cloudinary.com/x/new.png')
  })

  it.each([
    ['Title', '', 'Title is required'],
    ['Base price (VND)', '-5', 'Enter a whole number of đồng, e.g. 45000'],
    ['Base price (VND)', '12.99', 'Enter a whole number of đồng, e.g. 45000'],
    ['Description', '', "Description can't be removed once set"],
  ])('blocks %s = "%s" without calling the API', async (label, value, message) => {
    await openEdit()
    await userEvent.clear(field(label))
    if (value) await userEvent.type(field(label), value)
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByText(message)).toBeTruthy()
    expect(updateManga).not.toHaveBeenCalled()
  })

  it('saves a title that has no description', async () => {
    updateManga.mockResolvedValue(sampleManga[1])
    await openEdit(sampleManga[1])
    expect(field('Description').value).toBe('')
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(updateManga).toHaveBeenCalledWith('m2', { title: 'Naruto', author: 'Masashi Kishimoto', description: null, basePrice: 22000 }, null)
    expect(await screen.findByText('Changes saved')).toBeTruthy()
  })

  it('shows the server error and keeps the values', async () => {
    updateManga.mockRejectedValue(new ApiError(500, 'An unexpected error occurred.', 500))
    await openEdit()
    await userEvent.clear(field('Title'))
    await userEvent.type(field('Title'), 'One Piece')
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain("Couldn't save the changes")
    expect(alert.textContent).toContain('An unexpected error occurred.')
    expect(field('Title').value).toBe('One Piece')
  })

  it('shows not-found for a missing title', async () => {
    getManga.mockRejectedValue(new ApiError(404, 'Manga not found', 404))
    renderApp('/admin/titles/m404')
    expect(await screen.findByText("This title isn't in the catalog.")).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to titles' }).getAttribute('href')).toBe('/admin')
  })

  it('retries after a load error', async () => {
    getManga.mockRejectedValueOnce(new ApiError(500, 'x', 500)).mockResolvedValueOnce(manga)
    renderApp('/admin/titles/m1')
    expect(await screen.findByText("Couldn't load this title")).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByDisplayValue('Đảo Hải Tặc')).toBeTruthy()
  })

  it('opens an empty add form after editing', async () => {
    listManga.mockResolvedValue([])
    await openEdit()
    await userEvent.click(screen.getByRole('link', { name: 'Admin' }))
    await userEvent.click(await screen.findByRole('link', { name: 'Add title' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Admin · New title' })).toBeTruthy()
    expect(field('Title').value).toBe('')
  })

  describe('flash-sale price warning', () => {
    const sale = (o = {}) => ({ id: 7, status: 'ACTIVE', items: [{ id: 11, mangaId: 'm1', discountedPrice: 19000 }], ...o })
    const warning = /at or below its flash sale price/

    async function setPrice(price) {
      await userEvent.clear(field('Base price (VND)'))
      await userEvent.type(field('Base price (VND)'), price)
    }

    it('warns when the price is at or below an active sale price', async () => {
      listFlashSales.mockResolvedValue([sale()])
      updateManga.mockResolvedValue(manga)
      await openEdit()
      await setPrice('19000')
      expect((await screen.findByText(warning)).textContent).toBe('This is at or below its flash sale price of 19.000\u00a0₫')
      await setPrice('19001')
      expect(screen.queryByText(warning)).toBeNull()
      await setPrice('19000')
      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(updateManga).toHaveBeenCalledTimes(1)
    })

    it('ignores ended sales and other titles', async () => {
      listFlashSales.mockResolvedValue([
        sale({ status: 'ENDED' }),
        sale({ id: 8, items: [{ id: 12, mangaId: 'm2', discountedPrice: 19000 }] }),
      ])
      await openEdit()
      await setPrice('1000')
      await new Promise((r) => setTimeout(r, 0))
      expect(screen.queryByText(warning)).toBeNull()
    })

    it('shows no warning when sales fail to load', async () => {
      listFlashSales.mockRejectedValue(new Error('down'))
      updateManga.mockResolvedValue(manga)
      await openEdit()
      await setPrice('1000')
      await new Promise((r) => setTimeout(r, 0))
      expect(screen.queryByText(warning)).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(updateManga).toHaveBeenCalledTimes(1)
    })

    it('does not load sales in add mode', async () => {
      renderApp('/admin/titles/new')
      await new Promise((r) => setTimeout(r, 0))
      expect(listFlashSales).not.toHaveBeenCalled()
    })
  })
})
