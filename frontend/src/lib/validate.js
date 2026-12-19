import { PAYMENT_METHODS } from './order.js'
import { formatPrice } from './format.js'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateLogin({ email, password }) {
  const errors = {}
  if (!email.trim()) errors.email = 'Email is required'
  else if (!EMAIL.test(email.trim())) errors.email = 'Email must be valid'
  if (!password) errors.password = 'Password is required'
  return errors
}

export function validateSignup(values) {
  const errors = {}
  if (!values.fullName.trim()) errors.fullName = 'Full name is required'
  const found = { ...errors, ...validateLogin(values) }
  // RegisterRequest: @Size(min = 8, max = 72); login stays lenient for existing accounts.
  if (!found.password && values.password.length < 8) found.password = 'Password must be at least 8 characters'
  else if (values.password.length > 72) found.password = 'Password must be 72 characters or fewer'
  return found
}

// Limits match the manga table (title/author VARCHAR(255), price DECIMAL(10,2)); past them the backend fails with a database error.
// keepDescription: the backend skips a blank description, so a set one can't be cleared.
export function validateTitle({ title, author, basePrice, description = '' }, { keepDescription = false } = {}) {
  const errors = {}
  if (!title.trim()) errors.title = 'Title is required'
  else if (title.trim().length > 255) errors.title = 'Title must be 255 characters or fewer'
  if (!author.trim()) errors.author = 'Author is required'
  else if (author.trim().length > 255) errors.author = 'Author must be 255 characters or fewer'
  if (!basePrice.trim()) errors.basePrice = 'Base price is required'
  else if (!/^\d+$/.test(basePrice.trim())) errors.basePrice = 'Enter a whole number of đồng, e.g. 45000'
  else if (Number(basePrice.trim()) > 99_999_999) errors.basePrice = 'Base price must be 99,999,999 or less'
  if (keepDescription && !description.trim()) errors.description = "Description can't be removed once set"
  return errors
}

// Exactly the types CloudinaryService accepts; Spring's default multipart limit is 1 MB (probed 2026-12-16).
export const COVER_ACCEPT = 'image/jpeg,image/png,image/webp,image/avif'
const MAX_COVER_BYTES = 1_048_576

export function validateCover(file) {
  if (!file) return null
  if (!COVER_ACCEPT.split(',').includes(file.type)) return 'Use a JPEG, PNG, WebP or AVIF image'
  if (file.size > MAX_COVER_BYTES) return 'Cover must be 1 MB or smaller'
  return null
}

export function localToday() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function validateFlashSale({ name, startDate, endDate }, today) {
  const errors = {}
  if (!name.trim()) errors.name = 'Name is required'
  else if (name.trim().length > 50) errors.name = 'Name must be 50 characters or fewer'
  if (!startDate) errors.startDate = 'Start date is required'
  if (!endDate) errors.endDate = 'End date is required'
  else if (startDate && endDate < startDate) errors.endDate = 'End date must be on or after the start date'
  else if (endDate < today) errors.endDate = 'End date cannot be in the past'
  return errors
}

export function validateFlashSaleItem({ mangaId, discountedPrice, stockQuantity }, { basePrice, saved }) {
  const errors = {}
  if (!mangaId) errors.mangaId = 'Choose a title'
  const price = discountedPrice.trim()
  if (!price) errors.discountedPrice = 'Price is required'
  else if (!/^\d+(\.\d+)?$/.test(price)) errors.discountedPrice = 'Enter a price like 30000'
  else if (!/^\d+(\.\d{1,2})?$/.test(price)) errors.discountedPrice = 'Use at most 2 decimal places'
  else if (!(Number(price) > 0)) errors.discountedPrice = 'Price must be greater than 0'
  else if (basePrice != null && Number(price) >= Number(basePrice)) {
    errors.discountedPrice = `Price must be below the base price (${formatPrice(basePrice)})`
  }
  const qty = stockQuantity.trim()
  if (!/^\d+$/.test(qty)) errors.stockQuantity = 'Enter a whole number'
  else if (!saved && Number(qty) < 1) errors.stockQuantity = 'Quantity must be at least 1'
  return errors
}

// shipping_address is VARCHAR(255); the backend only checks that it is not blank.
export function validateCheckout({ shippingAddress, paymentMethod }) {
  const errors = {}
  const address = shippingAddress.trim()
  if (!address) errors.shippingAddress = 'Shipping address is required'
  else if (address.length > 255) errors.shippingAddress = 'Address must be 255 characters or fewer'
  if (!PAYMENT_METHODS.some((method) => method.value === paymentMethod)) errors.paymentMethod = 'Choose a payment method'
  return errors
}
