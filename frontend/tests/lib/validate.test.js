import { describe, it, expect } from 'vitest'
import { validateLogin, validateSignup, validateTitle, validateFlashSale, validateFlashSaleItem, localToday } from '../../src/lib/validate.js'
import { formatPrice } from '../../src/lib/format.js'

describe('validate', () => {
  it('checks login fields', () => {
    expect(validateLogin({ email: '', password: '' })).toEqual({ email: 'Email is required', password: 'Password is required' })
    expect(validateLogin({ email: 'nope', password: 'x' })).toEqual({ email: 'Email must be valid' })
    expect(validateLogin({ email: 'a@b.co', password: 'x' })).toEqual({})
  })
  it('checks signup name', () => {
    expect(validateSignup({ fullName: ' ', email: 'a@b.co', password: 'password1' })).toEqual({ fullName: 'Full name is required' })
  })
  it('checks the signup password length the backend enforces (8-72)', () => {
    const v = (password) => validateSignup({ fullName: 'A', email: 'a@b.co', password }).password
    expect(v('')).toBe('Password is required')
    expect(v('1234567')).toBe('Password must be at least 8 characters')
    expect(v('12345678')).toBeUndefined()
    expect(v('x'.repeat(72))).toBeUndefined()
    expect(v('x'.repeat(73))).toBe('Password must be 72 characters or fewer')
  })
  it('does not apply the signup length rule to login', () => {
    expect(validateLogin({ email: 'a@b.co', password: 'x' })).toEqual({})
  })
  it('checks title fields and whole-number VND price', () => {
    expect(validateTitle({ title: '', author: '', basePrice: '' })).toEqual({
      title: 'Title is required', author: 'Author is required', basePrice: 'Base price is required',
    })
    expect(validateTitle({ title: 'T', author: 'A', basePrice: '12.5' }).basePrice).toBe('Enter a whole number of đồng, e.g. 45000')
    expect(validateTitle({ title: 'T', author: 'A', basePrice: '-1' }).basePrice).toBe('Enter a whole number of đồng, e.g. 45000')
    expect(validateTitle({ title: 'T', author: 'A', basePrice: ' 45000 ' })).toEqual({})
  })
  it('checks flash sale fields', () => {
    const today = '2026-12-10'
    const ok = { name: 'S', startDate: '2026-12-10', endDate: '2026-12-10' }
    expect(validateFlashSale(ok, today)).toEqual({})
    expect(validateFlashSale({ name: '', startDate: '', endDate: '' }, today)).toEqual({
      name: 'Name is required', startDate: 'Start date is required', endDate: 'End date is required',
    })
    expect(validateFlashSale({ ...ok, name: '   ' }, today).name).toBe('Name is required')
    expect(validateFlashSale({ ...ok, name: 'x'.repeat(51) }, today).name).toBe('Name must be 50 characters or fewer')
    expect(validateFlashSale({ ...ok, startDate: '2026-12-12', endDate: '2026-12-11' }, today).endDate)
      .toBe('End date must be on or after the start date')
    expect(validateFlashSale({ ...ok, startDate: '2026-12-01', endDate: '2026-12-09' }, today).endDate)
      .toBe('End date cannot be in the past')
  })
  it('checks flash sale item fields', () => {
    const ok = { mangaId: '1', discountedPrice: '1000', stockQuantity: '5' }
    const opts = { basePrice: 42000, saved: false }
    expect(validateFlashSaleItem(ok, opts)).toEqual({})
    expect(validateFlashSaleItem({ ...ok, mangaId: '' }, opts).mangaId).toBe('Choose a title')
    expect(validateFlashSaleItem({ ...ok, discountedPrice: '' }, opts).discountedPrice).toBe('Price is required')
    expect(validateFlashSaleItem({ ...ok, discountedPrice: '0' }, opts).discountedPrice).toBe('Price must be greater than 0')
    expect(validateFlashSaleItem({ ...ok, discountedPrice: '1.234' }, opts).discountedPrice).toBe('Use at most 2 decimal places')
    expect(validateFlashSaleItem({ ...ok, discountedPrice: '0.00' }, opts).discountedPrice).toBe('Price must be greater than 0')
    expect(validateFlashSaleItem({ ...ok, discountedPrice: 'abc' }, opts).discountedPrice).toBe('Enter a price like 30000')
    expect(validateFlashSaleItem({ ...ok, discountedPrice: '1e3' }, opts).discountedPrice).toBe('Enter a price like 30000')
    expect(validateFlashSaleItem({ ...ok, discountedPrice: '42000' }, opts).discountedPrice)
      .toBe(`Price must be below the base price (${formatPrice(42000)})`)
    expect(validateFlashSaleItem({ ...ok, stockQuantity: '0' }, opts).stockQuantity).toBe('Quantity must be at least 1')
    expect(validateFlashSaleItem({ ...ok, stockQuantity: '0' }, { ...opts, saved: true })).toEqual({})
    expect(validateFlashSaleItem({ ...ok, stockQuantity: '1.5' }, opts).stockQuantity).toBe('Enter a whole number')
    expect(validateFlashSaleItem({ ...ok, stockQuantity: '-1' }, opts).stockQuantity).toBe('Enter a whole number')
  })
  it('localToday is the local YYYY-MM-DD', () => {
    expect(localToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const d = new Date()
    expect(localToday()).toBe(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  })
})
