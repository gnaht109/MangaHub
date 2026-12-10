import { useEffect, useId, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { addFlashSaleItems, cancelFlashSale, createFlashSale, listFlashSales, removeFlashSaleItem, updateFlashSale, updateFlashSaleItem } from '../lib/flashSale.js'
import { listManga } from '../lib/manga.js'
import { formatPrice } from '../lib/format.js'
import { localToday, validateFlashSale, validateFlashSaleItem } from '../lib/validate.js'
import PageTitle from '../components/PageTitle.jsx'
import Field from '../components/Field.jsx'
import Button from '../components/Button.jsx'
import Notice from '../components/Notice.jsx'
import styles from './Admin.module.css'

// Enter in a row input saves that row, never the surrounding sale form.
const saveOnEnter = (save) => (event) => {
  if (event.key === 'Enter' && event.target.tagName === 'INPUT') { event.preventDefault(); save() }
}

const EMPTY = { name: '', startDate: '', endDate: '' }

function PendingRow({ row, index, manga, taken, onChange, onRemove, onSave, disabled }) {
  const selectId = useId()
  const errorId = `${selectId}-error`
  const errors = row.errors ?? {}
  const chosen = manga.find((m) => String(m.id) === String(row.mangaId))
  const options = manga.filter((m) => m === chosen || !taken.has(String(m.id)))
  return (
    <fieldset className={styles.itemRow} disabled={disabled} onKeyDown={onSave ? saveOnEnter(onSave) : undefined}>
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
      {row.error && <p className={styles.fieldError} role="alert">{row.error}</p>}
      <div className={styles.toolbar}>
        {onSave && <Button variant="secondary" onClick={onSave} disabled={row.busy} aria-label={`Save item ${index + 1}`}>{row.busy ? 'Saving…' : 'Save'}</Button>}
        <Button variant="quiet" onClick={onRemove} aria-label={`Remove item ${index + 1}`}>Remove</Button>
      </div>
    </fieldset>
  )
}

function SavedRow({ saleId, item, onSave, onRemove, disabled }) {
  const [price, setPrice] = useState(String(item.discountedPrice))
  const [qty, setQty] = useState(String(item.stockQuantity))
  const [errors, setErrors] = useState({})
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const working = useRef(false)

  async function run(action, done) {
    if (working.current) return
    working.current = true
    setBusy(true)
    setError(null)
    setDone(false)
    try {
      await action()
      done()
    } catch (e) {
      setError(e.message)
      working.current = false
      setBusy(false)
    }
  }

  function save() {
    const found = validateFlashSaleItem({ mangaId: item.mangaId, discountedPrice: price, stockQuantity: qty }, { basePrice: item.originalPrice, saved: true })
    setErrors(found)
    if (Object.keys(found).length) return
    const next = { discountedPrice: Number(price.trim()), stockQuantity: Number(qty.trim()) }
    run(() => updateFlashSaleItem(saleId, item.id, next), () => {
      working.current = false
      setBusy(false)
      setDone(true)
      onSave(next)
    })
  }

  return (
    <fieldset className={styles.itemRow} disabled={disabled || busy} onKeyDown={saveOnEnter(save)}>
      <legend>{item.mangaTitle}</legend>
      <Field label="Sale price (VND)" inputMode="numeric" value={price} onChange={(e) => { setPrice(e.target.value); setDone(false) }} error={errors.discountedPrice} />
      <p className={styles.hint}>Base price {formatPrice(item.originalPrice)}</p>
      <Field label="Quantity" inputMode="numeric" value={qty} onChange={(e) => { setQty(e.target.value); setDone(false) }} error={errors.stockQuantity} />
      {error && <p className={styles.fieldError} role="alert">{error}</p>}
      {done && <p className={styles.hint} role="status">Saved.</p>}
      <div className={styles.toolbar}>
        <Button variant="secondary" onClick={save} disabled={busy} aria-label={`Save ${item.mangaTitle}`}>{busy ? 'Saving…' : 'Save'}</Button>
        <Button variant="quiet" onClick={() => run(() => removeFlashSaleItem(saleId, item.id), onRemove)} aria-label={`Remove ${item.mangaTitle}`}>Remove</Button>
      </div>
    </fieldset>
  )
}

function ReadOnlyItem({ item }) {
  return <p className={styles.savedItem}>{item.mangaTitle} · {formatPrice(item.discountedPrice)} · {item.stockQuantity} units</p>
}

export default function AdminFlashSaleForm() {
  const { id } = useParams()
  return <FlashSaleForm key={id ?? 'new'} />
}

function FlashSaleForm() {
  const { id } = useParams()
  const saleId = Number(id)
  const editing = id !== undefined
  const navigate = useNavigate()
  const location = useLocation()
  const [handoff] = useState(() => location.state)
  const nextKey = useRef(0)
  const newRow = (over) => ({ mangaId: '', discountedPrice: '', stockQuantity: '', ...over, key: `r${nextKey.current++}` })

  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [rows, setRows] = useState(() => (handoff?.pendingRows?.map((r) => newRow({ ...r, handed: true })) ?? (editing ? [] : [newRow()])))
  const [saved, setSaved] = useState([])
  const [manga, setManga] = useState([])
  const [serverError, setServerError] = useState(null)
  const [pending, setPending] = useState(false)
  const [loadState, setLoadState] = useState(editing ? 'loading' : 'ready')
  const [attempt, setAttempt] = useState(0)
  const [mangaAttempt, setMangaAttempt] = useState(0)
  const [mangaError, setMangaError] = useState(false)
  const [status, setStatus] = useState(null)
  const [notice, setNotice] = useState(null)
  const working = useRef(new Set())

  useEffect(() => {
    let active = true
    setMangaError(false)
    listManga().then((list) => active && setManga(list ?? [])).catch(() => active && setMangaError(true))
    return () => { active = false }
  }, [mangaAttempt])

  // The handoff is one-shot: drop it from history so reload/Back cannot re-seed saved rows.
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [])

  useEffect(() => {
    if (!editing) return undefined
    let active = true
    setLoadState('loading')
    setServerError(null)
    listFlashSales()
      .then((sales) => {
        if (!active) return
        const sale = (sales ?? []).find((s) => String(s.id) === id)
        if (sale) {
          setValues({ name: sale.name, startDate: sale.startDate, endDate: sale.endDate })
          setSaved(sale.items ?? [])
          setStatus(sale.status)
        }
        setLoadState(sale ? 'ready' : 'missing')
      })
      .catch((error) => { if (active) { setServerError(error.message); setLoadState('error') } })
    return () => { active = false }
  }, [editing, id, attempt])

  const set = (name) => (event) => setValues((v) => ({ ...v, [name]: event.target.value }))
  const patchRow = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  async function saveSale(event) {
    event.preventDefault()
    if (pending) return
    const found = validateFlashSale(values, localToday())
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length) return
    setPending(true)
    setServerError(null)
    try {
      await updateFlashSale(saleId, { name: values.name.trim(), startDate: values.startDate, endDate: values.endDate })
      setNotice('Sale saved.')
    } catch (error) {
      setServerError(error.message)
    }
    setPending(false)
  }

  async function cancelSale() {
    if (pending || !window.confirm('Cancel this flash sale? Customers will no longer be able to buy at the sale price.')) return
    setPending(true)
    setServerError(null)
    try {
      await cancelFlashSale(saleId)
      navigate('/admin/flash-sales', { state: { notice: `"${values.name}" was cancelled. The store may still show the sale until the backend is fixed.` } })
    } catch (error) {
      setServerError(error.message)
      setPending(false)
    }
  }

  async function saveRow(row) {
    if (working.current.has(row.key)) return
    const base = manga.find((m) => String(m.id) === String(row.mangaId))?.basePrice
    const found = validateFlashSaleItem(row, { basePrice: base, saved: false })
    if (Object.keys(found).length) { patchRow(row.key, { errors: found, error: null }); return }
    working.current.add(row.key)
    patchRow(row.key, { errors: {}, error: null, busy: true })
    try {
      const mangaId = Number(row.mangaId)
      const sale = await addFlashSaleItems(saleId, [{ mangaId, discountedPrice: Number(row.discountedPrice.trim()), stockQuantity: Number(row.stockQuantity.trim()) }])
      const created = (sale?.items ?? []).find((i) => Number(i.mangaId) === mangaId)
      if (!created) throw new Error('The item was added, but the server did not return it. Reload the page.')
      setSaved((items) => [...items, created])
      setRows((rs) => rs.filter((r) => r.key !== row.key))
    } catch (error) {
      patchRow(row.key, { error: error.message, busy: false })
    } finally {
      working.current.delete(row.key)
    }
  }

  async function onSubmit(event) {
    if (editing) return saveSale(event)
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
      navigate(`/admin/flash-sales/${sale.id}`, { replace: true })
      return
    }
    try {
      await addFlashSaleItems(sale.id, checked.map((r) => ({
        mangaId: Number(r.mangaId),
        discountedPrice: Number(r.discountedPrice.trim()),
        stockQuantity: Number(r.stockQuantity.trim()),
      })))
      navigate(`/admin/flash-sales/${sale.id}`, { replace: true })
    } catch (error) {
      navigate(`/admin/flash-sales/${sale.id}`, {
        replace: true,
        state: { pendingRows: checked.map(({ errors: _e, ...r }) => r), itemsError: error.message },
      })
    }
  }

  const ended = status === 'ENDED'
  const editable = editing && !ended
  return (
    <>
      <PageTitle>{editing ? 'Admin · Edit flash sale' : 'Admin · New flash sale'}</PageTitle>
      <div className={`page ${styles.body}`}>
        {loadState === 'loading' && <p role="status">Loading flash sale…</p>}
        {loadState === 'error' && (
          <Notice tone="error" title="Couldn't load the flash sale" action={<Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            {serverError}
          </Notice>
        )}
        {loadState === 'missing' && (
          <Notice title="Flash sale not found" action={<Button to="/admin/flash-sales" variant="secondary">Flash sales</Button>} />
        )}
        {loadState === 'ready' && (
          <form className={styles.form} onSubmit={onSubmit} noValidate>
            {serverError && <Notice tone="error" title={editing ? "Couldn't save the flash sale" : "Couldn't create the flash sale"}>{serverError}</Notice>}
            {notice && <Notice title={notice} />}
            {mangaError && (
              <Notice tone="error" title="Couldn't load titles" action={<Button variant="secondary" onClick={() => setMangaAttempt((n) => n + 1)}>Try again</Button>} />
            )}
            {handoff?.itemsError && rows.some((r) => r.handed) && <Notice tone="error" title="The sale was created, but its items were not added">{handoff.itemsError}</Notice>}
            <Field label="Name" value={values.name} onChange={set('name')} error={errors.name} readOnly={ended} />
            <Field label="Start date" type="date" value={values.startDate} onChange={set('startDate')} error={errors.startDate} readOnly={ended} />
            <Field label="End date" type="date" value={values.endDate} onChange={set('endDate')} error={errors.endDate} readOnly={ended} />
            {saved.map((item) => (ended
              ? <ReadOnlyItem key={item.id} item={item} />
              : (
                <SavedRow
                  key={item.id}
                  saleId={saleId}
                  item={item}
                  disabled={pending}
                  onSave={() => setNotice(null)}
                  onRemove={() => setSaved((items) => items.filter((i) => i.id !== item.id))}
                />
              )))}
            {rows.map((row, i) => (
              <PendingRow
                key={row.key}
                row={row}
                index={i}
                manga={manga}
                taken={new Set([...saved.map((i) => String(i.mangaId)), ...rows.filter((r) => r !== row).map((r) => String(r.mangaId))])}
                disabled={pending || row.busy}
                onChange={(patch) => patchRow(row.key, patch)}
                onRemove={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
                onSave={editable ? () => saveRow(row) : undefined}
              />
            ))}
            {!ended && (
              <div className={styles.toolbar}>
                <Button variant="secondary" disabled={pending || mangaError} onClick={() => setRows((rs) => [...rs, newRow()])}>Add item</Button>
              </div>
            )}
            {!editing && (
              <div className={styles.toolbar}>
                <Button type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create sale'}</Button>
                <Button to="/admin/flash-sales" variant="secondary">Cancel</Button>
              </div>
            )}
            {editing && (
              <div className={styles.toolbar}>
                {editable && <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save sale'}</Button>}
                <Button to="/admin/flash-sales" variant="secondary">Flash sales</Button>
                {editable && <Button variant="secondary" disabled={pending} onClick={cancelSale}>Cancel sale</Button>}
              </div>
            )}
          </form>
        )}
      </div>
    </>
  )
}
