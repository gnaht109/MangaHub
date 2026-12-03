import { describe, it, expect, vi, beforeEach } from 'vitest'
import { request } from '../../src/lib/api.js'
import { getCart, addCartItem, removeCartItem, setCartItemQuantity } from '../../src/lib/cart.js'

vi.mock('../../src/lib/api.js', () => ({ request: vi.fn() }))

describe('cart endpoints', () => {
  beforeEach(() => request.mockResolvedValue({}))

  it('gets the cart', async () => {
    await getCart()
    expect(request).toHaveBeenCalledWith('/api/cart')
  })

  it('posts a flash-sale item with its sale item id', async () => {
    await addCartItem(7, 2, 11)
    expect(request).toHaveBeenCalledWith('/api/cart/items', { method: 'POST', body: { mangaId: 7, quantity: 2, flashSaleItemId: 11 } })
  })

  it('deletes an item with an encoded id', async () => {
    await removeCartItem('a/b')
    expect(request).toHaveBeenCalledWith('/api/cart/items/a%2Fb', { method: 'DELETE' })
  })

  it('puts a quantity with an encoded id', async () => {
    await setCartItemQuantity('a/b', 3)
    expect(request).toHaveBeenCalledWith('/api/cart/items/a%2Fb', { method: 'PUT', body: { quantity: 3 } })
  })
})
