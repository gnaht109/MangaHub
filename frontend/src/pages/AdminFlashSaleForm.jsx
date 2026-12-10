import { useEffect, useId, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { addFlashSaleItems, createFlashSale, listFlashSales } from '../lib/flashSale.js'
import { listManga } from '../lib/manga.js'
import { formatPrice } from '../lib/format.js'
import { localToday, validateFlashSale, validateFlashSaleItem } from '../lib/validate.js'
import PageTitle from '../components/PageTitle.jsx'
import Field from '../components/Field.jsx'
import Button from '../components/Button.jsx'
import Notice from '../components/Notice.jsx'
import styles from './Admin.module.css'

const EMPTY = { name: '', startDate: '', endDate: '' }

function PendingRow({ row, index, manga, taken, onChange, onRemove, disabled }) {
  const selectId = useId()
  const errorId = `${selectId}-error`
  const errors = row.errors ?? {}
  const chosen = manga.find((m) => String(m.id) === String(row.mangaId))
  const options = manga.filter((m) => m === chosen || !taken.has(String(m.id)))
  return (
    <fieldset className={styles.itemRow} disabled={disabled}>
      <legend>Item {index + 1}</legend>
      <div className={styles.selectField}>
        <label htmlFor={selectId}>Title</label>
        <select
          id={selectId}
          value={row.mangaId}
          onChange={(e) => onChange({ mangaId: e.target.value })}
          aria-invalid={errors.mangaId ? true : undefined}
          aria-describedby={errors.mangaId ? errorId : undefined}
        >
          <option value="">Choose a title</option>
          {options.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
        </select>
        {errors.mangaId && <p id={errorId} className={styles.fieldError}>{errors.mangaId}</p>}
      </div>
      <Field label="Sale price (VND)" inputMode="numeric" value={row.discountedPrice} onChange={(e) => onChange({ discountedPrice: e.target.value })} error={errors.discountedPrice} />
      {chosen && <p className={styles.hint}>Base price {formatPrice(chosen.basePrice)}</p>}
      <Field label="Quantity" inputMode="numeric" value={row.stockQuantity} onChange={(e) => onChange({ stockQuantity: e.target.value })} error={errors.stockQuantity} />
      <Button variant="quiet" onClick={onRemove} aria-label={`Remove item ${index + 1}`}>Remove</Button>
    </fieldset>
  )
}

export default function AdminFlashSaleForm() {
  const { id } = useParams()
  const editing = id !== undefined
  const navigate = useNavigate()
  const handoff = useLocation().state
  const nextKey = useRef(0)
  const newRow = (over) => ({ key: `r${nextKey.current++}`, mangaId: '', discountedPrice: '', stockQuantity: '', ...over })

  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [rows, setRows] = useState(() => (handoff?.pendingRows?.map((r) => newRow(r)) ?? (editing ? [] : [newRow()])))
  const [saved, setSaved] = useState([])
  const [manga, setManga] = useState([])
  const [serverError, setServerError] = useState(null)
  const [pending, setPending] = useState(false)
  const [loadState, setLoadState] = useState(editing ? 'loading' : 'ready')

  useEffect(() => {
    let active = true
    listManga().then((list) => active && setManga(list ?? [])).catch(() => {})
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!editing) return undefined
    let active = true
    listFlashSales()
      .then((sales) => {
        if (!active) return
        const sale = (sales ?? []).find((s) => String(s.id) === id)
        if (sale) {
          setValues({ name: sale.name, startDate: sale.startDate, endDate: sale.endDate })
          setSaved(sale.items ?? [])
        }
        setLoadState('ready')
      })
      .catch((error) => { if (active) { setServerError(error.message); setLoadState('ready') } })
    return () => { active = false }
  }, [editing, id])

  const set = (name) => (event) => setValues((v) => ({ ...v, [name]: event.target.value }))
  const patchRow = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  async function onSubmit(event) {
    event.preventDefault()
    if (pending) return
    const saleErrors = validateFlashSale(values, localToday())
    const checked = rows.map((row) => {
      const base = manga.find((m) => String(m.id) === String(row.mangaId))?.basePrice
      return { ...row, errors: validateFlashSaleItem(row, { basePrice: base, saved: false }) }
    })
    setErrors(saleErrors)
    setRows(checked)
    if (Object.keys(saleErrors).length || checked.some((r) => Object.keys(r.errors).length)) return
    setPending(true)
    setServerError(null)
    let sale
    try {
      sale = await createFlashSale({ name: values.name.trim(), startDate: values.startDate, endDate: values.endDate })
    } catch (error) {
      setServerError(error.message)
      setPending(false)
      return
    }
    if (checked.length === 0) {
      navigate(`/admin/flash-sales/${sale.id}`)
      return
    }
    try {
      await addFlashSaleItems(sale.id, checked.map((r) => ({
        mangaId: Number(r.mangaId),
        discountedPrice: Number(r.discountedPrice.trim()),
        stockQuantity: Number(r.stockQuantity.trim()),
      })))
      navigate(`/admin/flash-sales/${sale.id}`)
    } catch (error) {
      navigate(`/admin/flash-sales/${sale.id}`, {
        state: { pendingRows: checked.map(({ errors: _e, ...r }) => r), itemsError: error.message },
      })
    }
  }

  return (
    <>
      <PageTitle>{editing ? 'Admin · Edit flash sale' : 'Admin · New flash sale'}</PageTitle>
      <div className={`page ${styles.body}`}>
        {loadState === 'loading' && <p role="status">Loading flash sale…</p>}
        {loadState === 'ready' && (
          <form className={styles.form} onSubmit={onSubmit} noValidate>
            {serverError && <Notice tone="error" title={editing ? "Couldn't load the flash sale" : "Couldn't create the flash sale"}>{serverError}</Notice>}
            {handoff?.itemsError && <Notice tone="error" title="The sale was created, but its items were not added">{handoff.itemsError}</Notice>}
            <Field label="Name" value={values.name} onChange={set('name')} error={errors.name} />
            <Field label="Start date" type="date" value={values.startDate} onChange={set('startDate')} error={errors.startDate} />
            <Field label="End date" type="date" value={values.endDate} onChange={set('endDate')} error={errors.endDate} />
            {saved.map((item) => (
              <p key={item.id} className={styles.savedItem}>{item.mangaTitle} · {formatPrice(item.discountedPrice)} · {item.stockQuantity} units</p>
            ))}
            {rows.map((row, i) => (
              <PendingRow
                key={row.key}
                row={row}
                index={i}
                manga={manga}
                taken={new Set([...saved.map((i) => String(i.mangaId)), ...rows.filter((r) => r !== row).map((r) => String(r.mangaId))])}
                disabled={pending}
                onChange={(patch) => patchRow(row.key, patch)}
                onRemove={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
              />
            ))}
            <div className={styles.toolbar}>
              <Button variant="secondary" disabled={pending} onClick={() => setRows((rs) => [...rs, newRow()])}>Add item</Button>
            </div>
            {!editing && (
              <div className={styles.toolbar}>
                <Button type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create sale'}</Button>
                <Button to="/admin/flash-sales" variant="secondary">Cancel</Button>
              </div>
            )}
          </form>
        )}
      </div>
    </>
  )
}
