import { useEffect, useId, useState } from 'react'
import PageTitle from '../components/PageTitle.jsx'
import Button from '../components/Button.jsx'
import Field from '../components/Field.jsx'
import Notice from '../components/Notice.jsx'
import { useCart } from '../cart/CartContext.jsx'
import { formatPrice } from '../lib/format.js'
import { PAYMENT_METHODS } from '../lib/order.js'
import { validateCheckout } from '../lib/validate.js'
import shells from './Shells.module.css'
import styles from './Checkout.module.css'

export default function Checkout() {
  const { cart, status, error, refresh } = useCart()
  const [values, setValues] = useState({ shippingAddress: '', paymentMethod: null })
  const [errors, setErrors] = useState({})
  const paymentErrorId = useId()

  // Place order works from the server's cart, so show the latest one (expired reservations, other tabs).
  useEffect(() => { if (status === 'ready') refresh() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function submit(event) {
    event.preventDefault()
    const found = validateCheckout(values)
    setErrors(found)
  }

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
          <Button type="submit" className={styles.place}>Place order</Button>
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
      <div className={`page ${shells.body}`}>{body}</div>
    </>
  )
}
