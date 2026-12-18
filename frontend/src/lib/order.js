import { request } from './api.js'

export const PAYMENT_METHODS = [
  { value: 'COD', label: 'Cash on delivery' },
  { value: 'CREDIT_CARD', label: 'Credit card' },
  { value: 'MOMO', label: 'MoMo' },
]

// Builds a PENDING order from the signed-in user's cart; takes no stock.
export const checkout = () => request('/api/order/checkout', { method: 'POST' })
// PENDING → CONFIRMED: the backend deducts stock atomically and clears the cart.
export const payOrder = (id, { shippingAddress, paymentMethod }) =>
  request(`/api/order/${encodeURIComponent(id)}/pay`, { method: 'PATCH', body: { shippingAddress, paymentMethod } })
export const getOrder = (id) => request(`/api/order/${encodeURIComponent(id)}`)

// Checkout and pay back to back: pay re-checks nothing but stock (backend issue #19), so the
// order must not sit PENDING. The server decides who wins a race; this only reports its answer.
export async function placeOrder(input) {
  const order = await checkout()
  try {
    return await payOrder(order.id, input)
  } catch (error) {
    // The pay may have committed even though we got no answer (lost response, retried pay → INVALID_ORDER).
    const latest = await getOrder(order.id).catch(() => null)
    if (latest?.status === 'CONFIRMED') return latest
    throw error
  }
}
