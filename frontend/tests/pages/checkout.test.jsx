import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { signInAs, customer } from '../support/fixtures.js'
import { ApiError } from '../../src/lib/api.js'
import { clearSession } from '../../src/lib/session.js'
import { getCart } from '../../src/lib/cart.js'
import { placeOrder } from '../../src/lib/order.js'

vi.mock('../../src/lib/cart.js', () => ({ getCart: vi.fn(), addCartItem: vi.fn(), removeCartItem: vi.fn(), setCartItemQuantity: vi.fn() }))
vi.mock('../../src/lib/order.js', async (importActual) => ({ ...(await importActual()), placeOrder: vi.fn() }))

const item = (mangaId, title, quantity, unitPrice) => ({ id: `c-${mangaId}`, mangaId, title, quantity, unitPrice, lineTotal: quantity * unitPrice })
const full = {
  id: 1,
  items: [item('m1', 'Đảo Hải Tặc', 2, 25000), item('m2', 'Naruto', 1, 22000)],
  subTotal: 72000,
}

const address = () => screen.getByLabelText('Shipping address')
const method = (name) => screen.getByRole('button', { name })
const placeButton = () => screen.getByRole('button', { name: 'Place order' })

describe('Checkout page', () => {
  beforeEach(() => {
    signInAs(customer)
    getCart.mockResolvedValue(full)
  })

  it('lists the cart and the total read-only', async () => {
    renderApp('/checkout')
    const summary = await screen.findByRole('complementary', { name: 'Order summary' })
    expect(within(summary).getByText('Đảo Hải Tặc × 2')).toBeTruthy()
    expect(within(summary).getByText('50.000 ₫')).toBeTruthy()
    expect(within(summary).getByText('Naruto × 1')).toBeTruthy()
    expect(within(summary).getByText('72.000 ₫')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Increase|Decrease|Remove/ })).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Checkout' })).toBeTruthy()
  })

  it('marks one payment method at a time, none at first', async () => {
    renderApp('/checkout')
    await screen.findByRole('complementary', { name: 'Order summary' })
    const names = ['Cash on delivery', 'Credit card', 'MoMo']
    const pressed = () => names.filter((name) => method(name).getAttribute('aria-pressed') === 'true')
    expect(pressed()).toEqual([])
    await userEvent.click(method('Credit card'))
    expect(pressed()).toEqual(['Credit card'])
    await userEvent.click(method('MoMo'))
    expect(pressed()).toEqual(['MoMo'])
  })

  it('blocks Place order until address and method are valid', async () => {
    renderApp('/checkout')
    await screen.findByRole('complementary', { name: 'Order summary' })
    await userEvent.click(placeButton())
    expect(screen.getByText('Shipping address is required')).toBeTruthy()
    expect(screen.getByText('Choose a payment method')).toBeTruthy()
    expect(address().getAttribute('aria-invalid')).toBe('true')

    await userEvent.type(address(), '   ')
    await userEvent.click(method('MoMo'))
    await userEvent.click(placeButton())
    expect(screen.getByText('Shipping address is required')).toBeTruthy()
    expect(screen.queryByText('Choose a payment method')).toBeNull()
    expect(placeOrder).not.toHaveBeenCalled()
  })

  it('rejects an address over 255 characters', async () => {
    renderApp('/checkout')
    await screen.findByRole('complementary', { name: 'Order summary' })
    await userEvent.click(address())
    await userEvent.paste('x'.repeat(256))
    await userEvent.click(method('Cash on delivery'))
    await userEvent.click(placeButton())
    expect(screen.getByText('Address must be 255 characters or fewer')).toBeTruthy()
    expect(placeOrder).not.toHaveBeenCalled()
  })

  it('ties the payment error to the payment group', async () => {
    renderApp('/checkout')
    await screen.findByRole('complementary', { name: 'Order summary' })
    await userEvent.click(placeButton())
    const group = screen.getByRole('group', { name: 'Payment method' })
    const errorId = group.getAttribute('aria-describedby')
    expect(document.getElementById(errorId).textContent).toBe('Choose a payment method')
  })

  it('shows the empty state for an empty cart', async () => {
    getCart.mockResolvedValue({ id: 1, items: [], subTotal: 0 })
    renderApp('/checkout')
    expect(await screen.findByText('Your cart is empty.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to cart' }).getAttribute('href')).toBe('/cart')
    expect(screen.queryByRole('button', { name: 'Place order' })).toBeNull()
  })

  it('shows a load error and refetches on Try again', async () => {
    getCart.mockRejectedValueOnce(new ApiError(500, 'An unexpected error occurred.'))
    renderApp('/checkout')
    expect(await screen.findByText("We couldn't load your cart.")).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Place order' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('complementary', { name: 'Order summary' })).toBeTruthy()
  })

  it('reloads the cart when the page is opened', async () => {
    renderApp('/cart')
    await screen.findByRole('link', { name: 'Đảo Hải Tặc' })
    const calls = getCart.mock.calls.length
    await userEvent.click(screen.getByRole('link', { name: 'Checkout' }))
    await screen.findByRole('complementary', { name: 'Order summary' })
    await waitFor(() => expect(getCart.mock.calls.length).toBeGreaterThan(calls))
  })

  it('requires sign in', () => {
    clearSession()
    renderApp('/checkout')
    expect(screen.getByTestId('location').textContent).toBe('/login?next=%2Fcheckout')
  })
})
