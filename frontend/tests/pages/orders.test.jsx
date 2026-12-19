import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../support/render.jsx'
import { signInAs, customer } from '../support/fixtures.js'
import { ApiError } from '../../src/lib/api.js'
import { clearSession } from '../../src/lib/session.js'
import { getOrders } from '../../src/lib/order.js'

vi.mock('../../src/lib/cart.js', () => ({ getCart: vi.fn(async () => ({ id: 1, items: [], subTotal: 0 })), addCartItem: vi.fn(), removeCartItem: vi.fn(), setCartItemQuantity: vi.fn() }))
vi.mock('../../src/lib/order.js', async (importActual) => ({ ...(await importActual()), getOrders: vi.fn() }))

const line = (id, mangaTitle, quantity, subtotal) => ({ id, mangaTitle, quantity, originalPrice: subtotal / quantity, unitPrice: subtotal / quantity, subtotal })
// Deliberately not in id order; one total as a BigDecimal string.
const orders = [
  { id: 41, customerId: 1, status: 'CANCELLED', totalAmount: 22000, shippingAddress: '5 Hai Bà Trưng', paymentMethod: 'COD', orderDate: '2026-12-19', items: [line(3, 'Naruto', 1, 22000)] },
  { id: 42, customerId: 1, status: 'CONFIRMED', totalAmount: '72000.00', shippingAddress: '12 Lê Lợi\nQuận 1', paymentMethod: 'MOMO', orderDate: '2026-12-19', items: [line(1, 'Đảo Hải Tặc', 2, 50000), line(2, 'Naruto', 1, 22000)] },
  { id: 40, customerId: 1, status: 'PENDING', totalAmount: 25000, shippingAddress: null, paymentMethod: null, orderDate: '2026-12-18', items: [line(4, 'Bleach', 1, 25000)] },
]

const summaries = () => [...document.querySelectorAll('summary')]
const summaryOf = (id) => summaries().find((s) => s.textContent.includes(`Order #${id}`))
const detailsOf = (id) => summaryOf(id).closest('details')
// The dd that follows a dt with this label inside one order.
const field = (id, label) => within(detailsOf(id)).getByText(label, { selector: 'dt' }).nextElementSibling

describe('My orders page', () => {
  beforeEach(() => {
    signInAs(customer)
    getOrders.mockResolvedValue(orders)
  })

  it('shows a skeleton while loading', () => {
    getOrders.mockReturnValue(new Promise(() => {}))
    renderApp('/orders')
    expect(screen.getByRole('heading', { level: 1, name: 'My orders' })).toBeTruthy()
    expect(screen.getByRole('status', { name: 'Loading your orders' })).toBeTruthy()
  })

  it('lists orders newest first by id', async () => {
    renderApp('/orders')
    await screen.findByText('Order #42')
    expect(summaries().map((s) => s.textContent.match(/Order #\d+/)[0])).toEqual(['Order #42', 'Order #41', 'Order #40'])
  })

  it('summarises each order', async () => {
    renderApp('/orders')
    await screen.findByText('Order #42')
    const s42 = within(summaryOf(42))
    expect(s42.getByText('19/12/2026')).toBeTruthy()
    expect(s42.getByText('Confirmed')).toBeTruthy()
    expect(s42.getByText('72.000 ₫')).toBeTruthy()
    expect(within(summaryOf(41)).getByText('Cancelled')).toBeTruthy()
    expect(within(summaryOf(40)).getByText('18/12/2026')).toBeTruthy()
    expect(within(summaryOf(40)).getByText('Not paid')).toBeTruthy()
  })

  it('starts with every order closed and opens one on click', async () => {
    renderApp('/orders')
    await screen.findByText('Order #42')
    expect(summaries().map((s) => s.closest('details').open)).toEqual([false, false, false])
    await userEvent.click(summaryOf(42))
    expect(detailsOf(42).open).toBe(true)
    const body = within(detailsOf(42))
    expect(body.getByText('Đảo Hải Tặc × 2')).toBeTruthy()
    expect(body.getByText('50.000 ₫')).toBeTruthy()
    expect(body.getByText('Naruto × 1')).toBeTruthy()
    expect(field(42, 'Payment').textContent).toBe('MoMo')
  })

  it('marks every summary as something that opens', async () => {
    renderApp('/orders')
    await screen.findByText('Order #42')
    // <summary> loses its native triangle once styled as a grid, so each row draws its own, hidden from readers.
    for (const summary of summaries()) {
      const marker = summary.querySelector('[data-marker]')
      expect(marker).toBeTruthy()
      expect(marker.getAttribute('aria-hidden')).toBe('true')
      expect(marker.textContent).toBe('')
    }
  })

  it('shows — for the address and payment of an unpaid order', async () => {
    renderApp('/orders')
    await screen.findByText('Order #40')
    expect(field(40, 'Ship to').textContent).toBe('—')
    expect(field(40, 'Payment').textContent).toBe('—')
  })

  it('keeps the address line breaks', async () => {
    renderApp('/orders')
    await screen.findByText('Order #42')
    const address = field(42, 'Ship to')
    expect(address.textContent).toBe('12 Lê Lợi\nQuận 1')
    expect(address.className).toMatch(/address/)
  })

  it('shows an unknown status or payment method as sent', async () => {
    getOrders.mockResolvedValue([{ ...orders[1], status: 'REFUNDED', paymentMethod: 'PAYPAL' }])
    renderApp('/orders')
    await screen.findByText('Order #42')
    expect(within(summaryOf(42)).getByText('REFUNDED')).toBeTruthy()
    expect(field(42, 'Payment').textContent).toBe('PAYPAL')
  })

  it('says when there are no orders', async () => {
    getOrders.mockResolvedValue([])
    renderApp('/orders')
    expect(await screen.findByText("You haven't placed any orders yet.")).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Browse the catalog' }).getAttribute('href')).toBe('/')
  })

  it('reports a failed load and retries', async () => {
    getOrders.mockRejectedValueOnce(new ApiError(500, 'Boom')).mockResolvedValueOnce(orders)
    renderApp('/orders')
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText("We couldn't load your orders.")).toBeTruthy()
    expect(within(alert).getByText('Boom')).toBeTruthy()
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Order #42')).toBeTruthy()
    expect(getOrders).toHaveBeenCalledTimes(2)
  })

  it('needs sign-in', () => {
    clearSession()
    renderApp('/orders')
    expect(screen.getByTestId('location').textContent).toBe('/login?next=%2Forders')
  })
})

describe('My orders after a checkout', () => {
  beforeEach(() => {
    signInAs(customer)
    getOrders.mockResolvedValue(orders)
  })
  const placedRoute = (placed) => ({ pathname: '/orders', state: { placed } })

  it('announces the placed order and opens it', async () => {
    renderApp(placedRoute(42))
    expect(await screen.findByText('Order #42 confirmed')).toBeTruthy()
    await screen.findByText('Order #42')
    expect(detailsOf(42).open).toBe(true)
    expect(detailsOf(41).open).toBe(false)
    expect(detailsOf(40).open).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'My orders' }))
  })

  it('drops the placed state so a reload shows no notice', async () => {
    renderApp(placedRoute(42))
    await waitFor(() => expect(screen.getByTestId('location').dataset.state).toBe('null'))
    expect(screen.getByText('Order #42 confirmed')).toBeTruthy()
    expect(screen.getByTestId('location').textContent).toBe('/orders')
  })

  it('shows the notice while the list loads', () => {
    getOrders.mockReturnValue(new Promise(() => {}))
    renderApp(placedRoute(42))
    expect(screen.getByText('Order #42 confirmed')).toBeTruthy()
    expect(screen.getByRole('status', { name: 'Loading your orders' })).toBeTruthy()
  })

  it('shows the notice when the list fails', async () => {
    getOrders.mockRejectedValue(new ApiError(500, 'Boom'))
    renderApp(placedRoute(42))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Order #42 confirmed')).toBeTruthy()
  })

  it('opens nothing when the placed order is not in the list', async () => {
    renderApp(placedRoute(99))
    expect(await screen.findByText('Order #99 confirmed')).toBeTruthy()
    await screen.findByText('Order #42')
    expect(summaries().map((s) => s.closest('details').open)).toEqual([false, false, false])
  })

  it('shows no notice and keeps focus without placed state', async () => {
    renderApp('/orders')
    await screen.findByText('Order #42')
    expect(screen.queryByText(/Order #\d+ confirmed/)).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })
})
