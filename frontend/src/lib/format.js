const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })

export function formatPrice(value) {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string' && value.trim() === '') return '—'
  const amount = Number(value)
  return Number.isFinite(amount) ? vnd.format(amount) : '—'
}

// Backend LocalDate "YYYY-MM-DD" → "DD/MM/YYYY". Split, not new Date(): that reads UTC midnight and can shift a day.
export function formatDate(iso) {
  const match = typeof iso === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '—'
}
