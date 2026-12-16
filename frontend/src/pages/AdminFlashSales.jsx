import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { listFlashSales } from '../lib/flashSale.js'
import PageTitle from '../components/PageTitle.jsx'
import Button from '../components/Button.jsx'
import Notice from '../components/Notice.jsx'
import styles from './Admin.module.css'

const STATUS = { ACTIVE: 'Active', UPCOMING: 'Upcoming', ENDED: 'Ended', CANCELLED: 'Cancelled' }
// The backend refuses writes to ended and cancelled sales.
const CLOSED = new Set(['ENDED', 'CANCELLED'])
const stockLeft = (sale) => sale.items.reduce((sum, i) => sum + Math.max(0, i.availableStock), 0)

export default function AdminFlashSales() {
  const notice = useLocation().state?.notice
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ status: 'loading', items: [], error: null })

  useEffect(() => {
    let active = true
    setState({ status: 'loading', items: [], error: null })
    listFlashSales()
      .then((items) => active && setState({ status: 'ready', items: items ?? [], error: null }))
      .catch((error) => active && setState({ status: 'error', items: [], error }))
    return () => { active = false }
  }, [attempt])

  return (
    <>
      <PageTitle>Admin · Flash sales</PageTitle>
      <div className={`page ${styles.body}`}>
        {notice && <Notice title={notice} />}
        <div className={styles.toolbar}>
          <Button to="/admin/flash-sales/new">New flash sale</Button>
        </div>
        {state.status === 'loading' && <p role="status">Loading flash sales…</p>}
        {state.status === 'error' && (
          <Notice tone="error" title="Couldn't load flash sales" action={<Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            {state.error.message}
          </Notice>
        )}
        {state.status === 'ready' && state.items.length === 0 && <Notice title="No flash sales yet." />}
        {state.status === 'ready' && state.items.length > 0 && (
          <table className={styles.table}>
            <thead>
              <tr><th scope="col">Name</th><th scope="col">Dates</th><th scope="col">Status</th><th scope="col" className={styles.num}>Stock left</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr>
            </thead>
            <tbody>
              {state.items.map((sale) => (
                <tr key={sale.id}>
                  <td>{sale.name}</td>
                  <td>{sale.startDate} – {sale.endDate}</td>
                  <td>{STATUS[sale.status] ?? sale.status}</td>
                  <td className={styles.num}>{stockLeft(sale)}</td>
                  <td>{!CLOSED.has(sale.status) && <Link to={`/admin/flash-sales/${sale.id}`}>Edit<span className="visually-hidden"> {sale.name}</span></Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}
