import { request } from './api.js'

export const listManga = () => request('/api/manga')
export const getManga = (id) => request(`/api/manga/${encodeURIComponent(id)}`)
// The backend takes multipart: a JSON "manga" part plus an optional "image" file.
function mangaForm(input, image) {
  const form = new FormData()
  form.append('manga', new Blob([JSON.stringify(input)], { type: 'application/json' }))
  if (image) form.append('image', image)
  return form
}

export const createManga = (input, image) => request('/api/manga', { method: 'POST', body: mangaForm(input, image) })
// The backend keeps any field sent blank, and the cover when no image is sent.
export const updateManga = (id, input, image) =>
  request(`/api/manga/${encodeURIComponent(id)}`, { method: 'PUT', body: mangaForm(input, image) })
