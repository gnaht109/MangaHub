import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { signInAs, customer } from '../support/fixtures.js'
import { ApiError } from '../../src/lib/api.js'
import { clearSession } from '../../src/lib/session.js'
import { getCart } from '../../src/lib/cart.js'
import { placeOrder, confirmedOrder } from '../../src/lib/order.js'

vi.mock('../../src/lib/cart.js', () => ({ getCart: vi.fn(), addCartItem: vi.fn(), removeCartItem: vi.fn(), setCartItemQuantity: vi.fn() }))
vi.mock('../../src/lib/order.js', async (importActual) => ({ ...(await importActual()), placeOrder: vi.fn(), confirmedOrder: vi.fn() }))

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

const placed = {
  id: 42,
  status: 'CONFIRMED',
  totalAmount: 72000,
  shippingAddress: '12 Lê Lợi, Q1',
  paymentMethod: 'MOMO',
  items: [
    { id: 1, mangaTitle: 'Đảo Hải Tặc', quantity: 2, unitPrice: 25000, subtotal: 50000 },
    { id: 2, mangaTitle: 'Naruto', quantity: 1, unitPrice: 22000, subtotal: 22000 },
  ],
}
const empty = { id: 1, items: [], subTotal: 0 }

async function fillForm(text = '12 Lê Lợi, Q1', payment = 'MoMo') {
  await screen.findByRole('complementary', { name: 'Order summary' })
  await userEvent.click(address())
  await userEvent.paste(text)
  await userEvent.click(method(payment))
}

describe('Placing the order', () => {
  beforeEach(() => {
    signInAs(customer)
    getCart.mockResolvedValue(full)
  })

  it('places the order once and shows the confirmation', async () => {
    let resolve
    placeOrder.mockReturnValue(new Promise((r) => { resolve = r }))
    renderApp('/checkout')
    await fillForm('  12 Lê Lợi, Q1  ')
    await userEvent.click(placeButton())
    const pendingButton = screen.getByRole('button', { name: 'Placing order…' })
    expect(pendingButton.disabled).toBe(true)
    await userEvent.click(pendingButton)
    expect(placeOrder).toHaveBeenCalledTimes(1)
    expect(placeOrder).toHaveBeenCalledWith({ shippingAddress: '12 Lê Lợi, Q1', paymentMethod: 'MOMO' })

    const calls = getCart.mock.calls.length
    getCart.mockResolvedValue(empty) // the backend cleared the cart on pay
    resolve(placed)
    expect(await screen.findByRole('heading', { level: 1, name: 'Order confirmed' })).toBeTruthy()
    expect(screen.getByText('Order #42 confirmed')).toBeTruthy()
    expect(screen.getByText('Đảo Hải Tặc × 2')).toBeTruthy()
    expect(screen.getByText('50.000 ₫')).toBeTruthy()
    expect(screen.getByText('72.000 ₫')).toBeTruthy()
    expect(screen.getByText('12 Lê Lợi, Q1')).toBeTruthy()
    expect(screen.getByText('MoMo')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to catalog' }).getAttribute('href')).toBe('/')
    await waitFor(() => expect(getCart.mock.calls.length).toBeGreaterThan(calls))
    // The refreshed (now empty) cart must not replace the confirmation.
    expect(screen.queryByText('Your cart is empty.')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Place order' })).toBeNull()
  })

  it('reports a lost race and keeps the address', async () => {
    placeOrder.mockRejectedValue(new ApiError(409, 'This flash sale item is out of stock.', 409))
    renderApp('/checkout')
    await fillForm()
    const calls = getCart.mock.calls.length
    await userEvent.click(placeButton())
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText("Couldn't place your order")).toBeTruthy()
    expect(within(alert).getByText('This flash sale item is out of stock.')).toBeTruthy()
    expect(within(alert).getByRole('link', { name: 'Back to cart' }).getAttribute('href')).toBe('/cart')
    await waitFor(() => expect(getCart.mock.calls.length).toBeGreaterThan(calls))
    expect(address().value).toBe('12 Lê Lợi, Q1')
    expect(method('MoMo').getAttribute('aria-pressed')).toBe('true')
    expect(placeButton().disabled).toBe(false)
  })

  it('keeps the error when the refreshed cart comes back empty', async () => {
    placeOrder.mockRejectedValue(new ApiError(410, 'This cart has expired items.', 410))
    renderApp('/checkout')
    await fillForm()
    getCart.mockResolvedValue(empty) // the backend dropped the expired items
    await userEvent.click(placeButton())
    expect(await screen.findByText('Your cart is empty.')).toBeTruthy()
    const alert = screen.getByRole('alert')
    expect(within(alert).getByText('This cart has expired items.')).toBeTruthy()
  })

  it('hides the old error while retrying, then confirms', async () => {
    let resolve
    placeOrder
      .mockRejectedValueOnce(new ApiError(0, "Can't reach the server."))
      .mockReturnValueOnce(new Promise((r) => { resolve = r }))
    renderApp('/checkout')
    await fillForm()
    await userEvent.click(placeButton())
    expect(await screen.findByText("Can't reach the server.")).toBeTruthy()
    await userEvent.click(placeButton())
    expect(screen.getByRole('button', { name: 'Placing order…' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    resolve(placed)
    expect(await screen.findByRole('heading', { level: 1, name: 'Order confirmed' })).toBeTruthy()
  })
})

const uncertain = () => Object.assign(new ApiError(0, "Can't reach the server."), { uncertain: true, orderId: 42 })

describe('An uncertain order', () => {
  beforeEach(() => {
    signInAs(customer)
    getCart.mockResolvedValue(full)
  })

  it('says the outcome is unknown and finds the order on Check order', async () => {
    placeOrder.mockRejectedValue(uncertain())
    confirmedOrder.mockResolvedValue(placed)
    renderApp('/checkout')
    await fillForm()
    getCart.mockResolvedValue(empty) // the pay committed after all and cleared the cart
    await userEvent.click(placeButton())
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText("We couldn't confirm your order")).toBeTruthy()
    expect(within(alert).getByText(/Check it before you try again/)).toBeTruthy()
    await userEvent.click(within(alert).getByRole('button', { name: 'Check order' }))
    expect(confirmedOrder).toHaveBeenCalledWith(42)
    expect(await screen.findByRole('heading', { level: 1, name: 'Order confirmed' })).toBeTruthy()
  })

  it('checks the earlier order before placing again', async () => {
    placeOrder.mockRejectedValue(uncertain())
    confirmedOrder.mockResolvedValue(placed)
    renderApp('/checkout')
    await fillForm()
    await userEvent.click(placeButton())
    await screen.findByRole('alert')
    await userEvent.click(placeButton())
    expect(await screen.findByRole('heading', { level: 1, name: 'Order confirmed' })).toBeTruthy()
    expect(placeOrder).toHaveBeenCalledTimes(1)
  })

  it('lets the buyer place it again when the earlier order did not confirm', async () => {
    placeOrder.mockRejectedValueOnce(uncertain()).mockResolvedValueOnce(placed)
    confirmedOrder.mockResolvedValue(null)
    renderApp('/checkout')
    await fillForm()
    await userEvent.click(placeButton())
    const alert = await screen.findByRole('alert')
    await userEvent.click(within(alert).getByRole('button', { name: 'Check order' }))
    expect(await screen.findByText("Order #42 isn't confirmed. You can place it again.")).toBeTruthy()
    await userEvent.click(placeButton())
    expect(await screen.findByRole('heading', { level: 1, name: 'Order confirmed' })).toBeTruthy()
    expect(placeOrder).toHaveBeenCalledTimes(2)
  })

  it('moves focus to the confirmation heading', async () => {
    placeOrder.mockResolvedValue(placed)
    renderApp('/checkout')
    await fillForm()
    await userEvent.click(placeButton())
    const heading = await screen.findByRole('heading', { level: 1, name: 'Order confirmed' })
    expect(document.activeElement).toBe(heading)
  })
})


