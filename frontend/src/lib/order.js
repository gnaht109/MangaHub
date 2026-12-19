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
// The signed-in customer's orders, every status.
export const getOrders = () => request('/api/order')
export const getOrder = (id) => request(`/api/order/${encodeURIComponent(id)}`)
// The order when the server says it is CONFIRMED; null when it is not (or can't be read).
export const confirmedOrder = (id) => getOrder(id).then((order) => (order?.status === 'CONFIRMED' ? order : null), () => null)

// Checkout and pay back to back: pay re-checks nothing but stock (backend issue #19), so the
// order must not sit PENDING. The server decides who wins a race; this only reports its answer.
export async function placeOrder(input) {
  const order = await checkout()
  try {
    return await payOrder(order.id, input)
  } catch (error) {
    // The pay may have committed even though we got no answer (lost response, retried pay → INVALID_ORDER).
    const latest = await confirmedOrder(order.id)
    if (latest) return latest
    // No answer or a server error: the pay may still be committing, so a PENDING read proves nothing.
    error.uncertain = !(error.status > 0 && error.status < 500)
    error.orderId = order.id
    throw error
  }
}
