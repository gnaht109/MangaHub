import { request } from './api.js'

export const listFlashSales = () => request('/api/flash-sale')
export const createFlashSale = (input) => request('/api/flash-sale', { method: 'POST', body: input })
export const updateFlashSale = (id, input) => request(`/api/flash-sale/${encodeURIComponent(id)}`, { method: 'PUT', body: input })
export const addFlashSaleItems = (id, items) => request(`/api/flash-sale/${encodeURIComponent(id)}/items`, { method: 'POST', body: items })
export const updateFlashSaleItem = (id, itemId, input) => request(`/api/flash-sale/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}`, { method: 'PUT', body: input })
export const removeFlashSaleItem = (id, itemId) => request(`/api/flash-sale/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' })
export const cancelFlashSale = (id) => request(`/api/flash-sale/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
