import { describe, it, expect, vi, afterEach } from 'vitest'
import * as fs from '../../src/lib/flashSale.js'

afterEach(() => vi.restoreAllMocks())

function call(fn, ...args) {
  const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ code: 1000, data: { ok: true } })))
  return fn(...args).then((data) => {
    const [url, init] = spy.mock.calls[0]
    return { data, got: [init?.method, url, init?.body && JSON.parse(init.body)] }
  })
}

const sale = { name: 'S', startDate: '2026-12-10', endDate: '2026-12-12' }
const items = [{ mangaId: 1, discountedPrice: 30000, stockQuantity: 5 }]
const patch = { discountedPrice: 25000, stockQuantity: 0 }

describe('flash-sale admin helpers', () => {
  it.each([
    ['createFlashSale', [sale], ['POST', '/api/flash-sale', sale]],
    ['updateFlashSale', [7, { name: 'T' }], ['PUT', '/api/flash-sale/7', { name: 'T' }]],
    ['addFlashSaleItems', [7, items], ['POST', '/api/flash-sale/7/items', items]],
    ['updateFlashSaleItem', [7, 8, patch], ['PUT', '/api/flash-sale/7/items/8', patch]],
    ['removeFlashSaleItem', [7, 8], ['DELETE', '/api/flash-sale/7/items/8', undefined]],
    ['cancelFlashSale', [7], ['POST', '/api/flash-sale/7/cancel', undefined]],
  ])('%s', async (name, args, expected) => {
    const { data, got } = await call(fs[name], ...args)
    expect(got).toEqual(expected)
    expect(data).toEqual({ ok: true })
  })
})
