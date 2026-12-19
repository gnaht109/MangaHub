import { describe, it, expect, vi, afterEach } from 'vitest'
import { checkout, payOrder, getOrder, getOrders, placeOrder, confirmedOrder, PAYMENT_METHODS } from '../../src/lib/order.js'
import { ApiError } from '../../src/lib/api.js'

const reply = (status, body) => async () => new Response(JSON.stringify(body), { status })
const ok = (data) => reply(200, { data })
const fail = (status, message) => reply(status, { code: status, message })

// Each call to fetch takes the next queued answer.
function queueFetch(...answers) {
  const spy = vi.spyOn(globalThis, 'fetch')
  for (const answer of answers) spy.mockImplementationOnce(answer)
  return spy
}

const input = { shippingAddress: '12 Lê Lợi', paymentMethod: 'COD' }
const pending = { id: 7, status: 'PENDING' }
const confirmed = { id: 7, status: 'CONFIRMED' }

describe('order api', () => {
  afterEach(() => vi.restoreAllMocks())

  it('lists my orders', async () => {
    const spy = queueFetch(ok([confirmed]))
    expect(await getOrders()).toEqual([confirmed])
    const [[url, init]] = spy.mock.calls
    expect([url, init.method]).toEqual(['/api/order', 'GET'])
  })

  it('calls the three order endpoints', async () => {
    const spy = queueFetch(ok(pending), ok(confirmed), ok(confirmed))
    await checkout()
    await payOrder(7, input)
    await getOrder(7)
    const [[url1, init1], [url2, init2], [url3, init3]] = spy.mock.calls
    expect([url1, init1.method, init1.body]).toEqual(['/api/order/checkout', 'POST', undefined])
    expect([url2, init2.method]).toEqual(['/api/order/7/pay', 'PATCH'])
    expect(JSON.parse(init2.body)).toEqual(input)
    expect([url3, init3.method]).toEqual(['/api/order/7', 'GET'])
  })

  it('lists the three payment methods the backend accepts', () => {
    expect(PAYMENT_METHODS).toEqual([
      { value: 'COD', label: 'Cash on delivery' },
      { value: 'CREDIT_CARD', label: 'Credit card' },
      { value: 'MOMO', label: 'MoMo' },
    ])
  })
})

describe('placeOrder', () => {
  afterEach(() => vi.restoreAllMocks())

  it('places an order with checkout then pay, and looks nothing up', async () => {
    const spy = queueFetch(ok(pending), ok(confirmed))
    expect(await placeOrder(input)).toEqual(confirmed)
    expect(spy.mock.calls.map(([url]) => url)).toEqual(['/api/order/checkout', '/api/order/7/pay'])
  })

  it("returns the order when pay's answer was lost but it confirmed", async () => {
    const spy = queueFetch(ok(pending), async () => { throw new TypeError('Failed to fetch') }, ok(confirmed))
    expect(await placeOrder(input)).toEqual(confirmed)
    expect(spy.mock.calls[2][0]).toBe('/api/order/7')
  })

  it('returns the order when a retried pay says it is no longer pending but it confirmed', async () => {
    queueFetch(ok(pending), fail(400, 'This order is invalid (must be pending)'), ok(confirmed))
    expect(await placeOrder(input)).toEqual(confirmed)
  })

  it.each([
    ['still pending', { id: 7, status: 'PENDING' }],
    ['cancelled', { id: 7, status: 'CANCELLED' }],
  ])('rethrows the pay error when the order is %s', async (_, latest) => {
    queueFetch(ok(pending), fail(409, 'This flash sale item is out of stock.'), ok(latest))
    const error = await placeOrder(input).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect([error.status, error.message]).toEqual([409, 'This flash sale item is out of stock.'])
  })

  it('rethrows the pay error when the lookup fails too', async () => {
    queueFetch(ok(pending), fail(409, 'This flash sale item is out of stock.'), fail(500, 'An unexpected error occurred.'))
    const error = await placeOrder(input).catch((e) => e)
    expect([error.status, error.message]).toEqual([409, 'This flash sale item is out of stock.'])
  })

  it('does not pay when checkout fails', async () => {
    const spy = queueFetch(fail(410, 'This cart has expired items.'))
    const error = await placeOrder(input).catch((e) => e)
    expect([error.status, error.message]).toEqual([410, 'This cart has expired items.'])
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('when the pay outcome is unknown', () => {
  afterEach(() => vi.restoreAllMocks())

  it('marks an unanswered pay as uncertain with its order id', async () => {
    // The pay may still be committing when the lookup reads PENDING.
    queueFetch(ok(pending), async () => { throw new TypeError('Failed to fetch') }, ok(pending))
    const error = await placeOrder(input).catch((e) => e)
    expect([error.status, error.uncertain, error.orderId]).toEqual([0, true, 7])
  })

  it('marks a server error on pay as uncertain', async () => {
    queueFetch(ok(pending), fail(500, 'An unexpected error occurred.'), ok(pending))
    const error = await placeOrder(input).catch((e) => e)
    expect([error.status, error.uncertain, error.orderId]).toEqual([500, true, 7])
  })

  it('does not mark a lost race as uncertain', async () => {
    queueFetch(ok(pending), fail(409, 'This flash sale item is out of stock.'), ok(pending))
    const error = await placeOrder(input).catch((e) => e)
    expect([error.uncertain, error.orderId]).toEqual([false, 7])
  })

  it.each([
    ['confirmed', ok(confirmed), confirmed],
    ['still pending', ok(pending), null],
    ['unreachable', fail(500, 'An unexpected error occurred.'), null],
  ])('confirmedOrder returns the order only when %s is CONFIRMED', async (_, answer, expected) => {
    const spy = queueFetch(answer)
    expect(await confirmedOrder(7)).toEqual(expected)
    expect(spy.mock.calls[0][0]).toBe('/api/order/7')
  })
})

