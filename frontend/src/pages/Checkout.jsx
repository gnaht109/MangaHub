import { useEffect, useId, useRef, useState } from 'react'
import PageTitle from '../components/PageTitle.jsx'
import Button from '../components/Button.jsx'
import Field from '../components/Field.jsx'
import Notice from '../components/Notice.jsx'
import { useCart } from '../cart/CartContext.jsx'
import { formatPrice } from '../lib/format.js'
import { PAYMENT_METHODS, placeOrder, confirmedOrder } from '../lib/order.js'
import { validateCheckout } from '../lib/validate.js'
import shells from './Shells.module.css'
import styles from './Checkout.module.css'

export default function Checkout() {
  const { cart, status, error, refresh } = useCart()
  const [values, setValues] = useState({ shippingAddress: '', paymentMethod: null })
  const [errors, setErrors] = useState({})
  const paymentErrorId = useId()
  const [pending, setPending] = useState(false)
  const [order, setOrder] = useState(null)
  const [placeError, setPlaceError] = useState(null)
  // Id of an order whose pay got no clear answer: check it before creating another.
  const [unsureId, setUnsureId] = useState(null)
  const inFlight = useRef(false)

  // Place order works from the server's cart, so show the latest one (expired reservations, other tabs).
  useEffect(() => { if (status === 'ready') refresh() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(event) {
    event.preventDefault()
    if (inFlight.current) return
    const found = validateCheckout(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    await run(async () => {
      const earlier = unsureId && (await confirmedOrder(unsureId))
      if (earlier) return earlier
      setUnsureId(null)
      return placeOrder({ shippingAddress: values.shippingAddress.trim(), paymentMethod: values.paymentMethod })
    })
  }

  async function checkOrder() {
    if (inFlight.current) return
    const id = unsureId
    await run(async () => {
      const earlier = await confirmedOrder(id)
      if (earlier) return earlier
      setUnsureId(null)
      throw new Error(`Order #${id} isn't confirmed. You can place it again.`)
    })
  }

  async function run(attempt) {
    inFlight.current = true
    setPending(true)
    setPlaceError(null)
    try {
      setOrder(await attempt())
    } catch (failure) {
      // Lost races (sold out, sale ended, reservation expired) land here with the server's message.
      setPlaceError(failure)
      if (failure.uncertain) setUnsureId(failure.orderId)
    } finally {
      inFlight.current = false
      setPending(false)
      refresh()
    }
  }

  if (order) return <Confirmation order={order} />

  let body
  if (!cart && status === 'error') {
    body = (
      <Notice tone="error" title="We couldn't load your cart." action={<Button onClick={refresh}>Try again</Button>}>
        {error?.message}
      </Notice>
    )
  } else if (!cart) {
    body = <div role="status" aria-label="Loading your cart" className={shells.skeleton} />
  } else if (cart.items.length === 0) {
    body = <Notice title="Your cart is empty." action={<Button to="/cart">Back to cart</Button>} />
  } else {
    body = (
      <div className={styles.layout}>
        <form className={styles.form} onSubmit={submit} noValidate>
          <Field
            label="Shipping address"
            multiline
            value={values.shippingAddress}
            error={errors.shippingAddress}
            onChange={(event) => setValues({ ...values, shippingAddress: event.target.value })}
          />
          <fieldset className={styles.methods} aria-describedby={errors.paymentMethod ? paymentErrorId : undefined}>
            <legend className={styles.legend}>Payment method</legend>
            <div className={styles.options}>
              {PAYMENT_METHODS.map((method) => (
                <Button
                  key={method.value}
                  type="button"
                  variant="secondary"
                  className={styles.option}
                  aria-pressed={values.paymentMethod === method.value}
                  onClick={() => setValues({ ...values, paymentMethod: method.value })}
                >
                  {method.label}
                </Button>
              ))}
            </div>
            {errors.paymentMethod && <p id={paymentErrorId} className={styles.error}>{errors.paymentMethod}</p>}
          </fieldset>
          <Button type="submit" className={styles.place} disabled={pending}>{pending ? 'Placing order…' : 'Place order'}</Button>
        </form>
        <aside className={shells.summary} aria-label="Order summary">
          <h2 className="condensed">Order summary</h2>
          <ul className={styles.lines}>
            {cart.items.map((item) => (
              <li key={item.id} className={styles.line}>
                <span className={styles.lineTitle}>{`${item.title} × ${item.quantity}`}</span>
                <span className={styles.amount}>{formatPrice(item.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className={shells.totals}>
            <dt>Total</dt><dd>{formatPrice(cart.subTotal)}</dd>
          </dl>
        </aside>
      </div>
    )
  }

  return (
    <>
      <PageTitle>Checkout</PageTitle>
      <div className={`page ${shells.body}`}>
        {placeError && unsureId && (
          <Notice tone="error" title="We couldn't confirm your order" action={<Button variant="secondary" disabled={pending} onClick={checkOrder}>Check order</Button>}>
            {`${placeError.message} The order may still have gone through. Check it before you try again.`}
          </Notice>
        )}
        {placeError && !unsureId && (
          <Notice tone="error" title="Couldn't place your order" action={<Button to="/cart" variant="secondary">Back to cart</Button>}>
            {placeError.message}
          </Notice>
        )}
        {body}
      </div>
    </>
  )
}

function Confirmation({ order }) {
  const payment = PAYMENT_METHODS.find((method) => method.value === order.paymentMethod)?.label ?? order.paymentMethod
  return (
    <>
      <PageTitle focusOnMount>Order confirmed</PageTitle>
      <div className={`page ${shells.body}`}>
        <Notice title={`Order #${order.id} confirmed`} action={<Button to="/">Back to catalog</Button>} />
        <dl className={styles.receipt}>
          <dt>Items</dt>
          <dd>
            <ul className={styles.lines}>
              {order.items.map((item) => (
                <li key={item.id} className={styles.line}>
                  <span className={styles.lineTitle}>{`${item.mangaTitle} × ${item.quantity}`}</span>
                  <span className={styles.amount}>{formatPrice(item.subtotal)}</span>
                </li>
              ))}
            </ul>
          </dd>
          <dt>Total</dt><dd className={styles.amount}>{formatPrice(order.totalAmount)}</dd>
          <dt>Ship to</dt><dd className={styles.lineTitle}>{order.shippingAddress}</dd>
          <dt>Payment</dt><dd>{payment}</dd>
        </dl>
      </div>
    </>
  )
}
