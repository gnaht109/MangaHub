import { request } from './api.js'

export const listManga = () => request('/api/manga')
export const getManga = (id) => request(`/api/manga/${encodeURIComponent(id)}`)
// The backend takes multipart: a JSON "manga" part plus an optional "image" file.
export function createManga(input, image) {
  const form = new FormData()
  form.append('manga', new Blob([JSON.stringify(input)], { type: 'application/json' }))
  if (image) form.append('image', image)
  return request('/api/manga', { method: 'POST', body: form })
}
