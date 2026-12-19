import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import PageTitle from '../components/PageTitle.jsx'
import Button from '../components/Button.jsx'
import Notice from '../components/Notice.jsx'
import { cx } from '../lib/cx.js'
import { formatDate, formatPrice } from '../lib/format.js'
import { PAYMENT_METHODS, getOrders } from '../lib/order.js'
import shells from './Shells.module.css'
import styles from './Orders.module.css'

const STATUS_LABELS = { CONFIRMED: 'Confirmed', PENDING: 'Not paid', CANCELLED: 'Cancelled' }
const paymentLabel = (value) => PAYMENT_METHODS.find((method) => method.value === value)?.label ?? value ?? '—'

export default function Orders() {
  const [state, setState] = useState({ orders: null, error: null })
  const [attempt, setAttempt] = useState(0)
  const location = useLocation()
  const navigate = useNavigate()
  // Checkout hands over the id of the order it just confirmed.
  const [placed] = useState(() => location.state?.placed ?? null)

  // One-shot: drop it from history so a reload or Back does not announce it again.
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true
    getOrders()
      .then((orders) => active && setState({ orders, error: null }))
      .catch((error) => active && setState({ orders: null, error }))
    return () => { active = false }
  }, [attempt])

  function retry() {
    setState({ orders: null, error: null })
    setAttempt((n) => n + 1)
  }

  let body
  if (state.error) {
    body = (
      <Notice tone="error" title="We couldn't load your orders." action={<Button onClick={retry}>Try again</Button>}>
        {state.error.message}
      </Notice>
    )
  } else if (!state.orders) {
    body = <div role="status" aria-label="Loading your orders" className={shells.skeleton} />
  } else if (state.orders.length === 0) {
    body = <Notice title="You haven't placed any orders yet." action={<Button to="/">Browse the catalog</Button>} />
  } else {
    // orderDate has no time, so same-day orders come back in no fixed order; ids follow placement.
    const newest = [...state.orders].sort((a, b) => b.id - a.id)
    body = <ul className={styles.list}>{newest.map((order) => <Order key={order.id} order={order} open={order.id === placed} />)}</ul>
  }

  return (
    <>
      <PageTitle focusOnMount={placed !== null}>My orders</PageTitle>
      <div className={`page ${shells.body}`}>
        {/* The order is confirmed whatever the list fetch does, so the notice never waits for it. */}
        {placed !== null && <Notice title={`Order #${placed} confirmed`} />}
        {body}
      </div>
    </>
  )
}

function Order({ order, open }) {
  return (
    <li>
      <details className={styles.order} open={open}>
        <summary className={styles.summary}>
          {/* Spaces between the parts so screen readers don't run them together; the grid ignores them. */}
          <span className={cx('condensed', styles.number)}><span className={styles.marker} data-marker aria-hidden="true" />Order #{order.id}</span>{' '}
          <span className={styles.date}>{formatDate(order.orderDate)}</span>{' '}
          <span className={cx(styles.status, styles[order.status])}>{STATUS_LABELS[order.status] ?? order.status}</span>{' '}
          <span className={styles.total}>{formatPrice(order.totalAmount)}</span>
        </summary>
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
          <dt>Ship to</dt><dd className={styles.address}>{order.shippingAddress ?? '—'}</dd>
          <dt>Payment</dt><dd>{paymentLabel(order.paymentMethod)}</dd>
        </dl>
      </details>
    </li>
  )
}
