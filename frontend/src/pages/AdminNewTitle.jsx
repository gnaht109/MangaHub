import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { createManga, getManga, updateManga } from '../lib/manga.js'
import { listFlashSales } from '../lib/flashSale.js'
import { formatPrice } from '../lib/format.js'
import { validateTitle, validateCover, COVER_ACCEPT } from '../lib/validate.js'
import PageTitle from '../components/PageTitle.jsx'
import Field from '../components/Field.jsx'
import Button from '../components/Button.jsx'
import Notice from '../components/Notice.jsx'
import styles from './Admin.module.css'

const EMPTY = { title: '', author: '', description: '', basePrice: '' }

const toValues = (manga) => ({
  title: manga.title,
  author: manga.author,
  description: manga.description ?? '',
  basePrice: String(manga.basePrice),
})

// One form for /admin/titles/new and /admin/titles/:id. Layout keys pages by pathname,
// so moving between the two always mounts a fresh form.
export default function AdminNewTitle() {
  const { id } = useParams()
  return id ? <EditTitle id={id} /> : <TitleForm />
}

function EditTitle({ id }) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ status: 'loading', manga: null, error: null })
  const [sales, setSales] = useState([])

  // Only for the price warning: if sales fail to load, the form simply shows none.
  useEffect(() => {
    let active = true
    listFlashSales().then((list) => active && setSales(list ?? [])).catch(() => {})
    return () => { active = false }
  }, [id])

  useEffect(() => {
    let active = true
    getManga(id)
      .then((manga) => active && setState({ status: 'ready', manga, error: null }))
      .catch((error) => active && setState({ status: error.status === 404 ? 'notfound' : 'error', manga: null, error }))
    return () => { active = false }
  }, [id, attempt])

  function retry() {
    setState({ status: 'loading', manga: null, error: null })
    setAttempt((n) => n + 1)
  }

  if (state.status === 'ready') return <TitleForm manga={state.manga} sales={sales} />
  return (
    <>
      <PageTitle>Admin · Edit title</PageTitle>
      <div className={`page ${styles.body}`}>
        {state.status === 'loading' && <p role="status">Loading title…</p>}
        {state.status === 'notfound' && (
          <Notice title="This title isn't in the catalog." action={<Button to="/admin" variant="secondary">Back to titles</Button>} />
        )}
        {state.status === 'error' && (
          <Notice tone="error" title="Couldn't load this title" action={<Button variant="secondary" onClick={retry}>Try again</Button>}>
            {state.error.message}
          </Notice>
        )}
      </div>
    </>
  )
}

// The highest live sale price for this title, or null. The backend doesn't stop a new base
// price from undercutting it, so the form warns instead.
function livePrice(sales, mangaId) {
  const prices = sales
    .filter((sale) => sale.status === 'ACTIVE')
    .flatMap((sale) => sale.items)
    .filter((item) => String(item.mangaId) === String(mangaId))
    .map((item) => item.discountedPrice)
  return prices.length ? Math.max(...prices) : null
}

function TitleForm({ manga = null, sales = [] }) {
  const editing = manga !== null
  const [saved, setSaved] = useState(manga) // edit mode: the title as the backend last returned it
  const [values, setValues] = useState(editing ? toValues(manga) : EMPTY)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState(null)
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState(null) // add: the created title; edit: true once saved
  const [image, setImage] = useState(null)
  const [coverError, setCoverError] = useState(null)

  const salePrice = editing ? livePrice(sales, manga.id) : null
  const price = values.basePrice.trim()
  const undercut = salePrice !== null && /^\d+$/.test(price) && Number(price) <= salePrice

  const set = (name) => (event) => setValues((v) => ({ ...v, [name]: event.target.value }))

  function onCover(event) {
    const file = event.target.files[0] ?? null
    const error = validateCover(file)
    // A rejected pick must not leave an earlier, valid file queued for upload.
    setImage(error ? null : file)
    setCoverError(error)
  }

  async function onSubmit(event) {
    event.preventDefault()
    if (pending || coverError) return
    const form = event.currentTarget
    const found = validateTitle(values, { keepDescription: Boolean(saved?.description?.trim()) })
    setErrors(found)
    if (Object.keys(found).length) return
    setPending(true)
    setServerError(null)
    setDone(null)
    const input = {
      title: values.title.trim(),
      author: values.author.trim(),
      description: values.description.trim() || null,
      basePrice: Number(values.basePrice.trim()),
    }
    try {
      if (editing) {
        const updated = await updateManga(saved.id, input, image)
        setSaved(updated)
        setValues(toValues(updated))
        setDone(true)
      } else {
        setDone(await createManga(input, image))
        setValues(EMPTY)
      }
      setImage(null)
      form.reset() // clears the file input, which React does not control
    } catch (error) {
      setServerError(error.message)
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <PageTitle>{editing ? 'Admin · Edit title' : 'Admin · New title'}</PageTitle>
      <div className={`page ${styles.body}`}>
        <form className={styles.form} onSubmit={onSubmit} noValidate>
          {done && editing && (
            <Notice
              title="Changes saved"
              action={<><Button to={`/manga/${saved.id}`} variant="secondary">View on store</Button><Button to="/admin" variant="quiet">Back to titles</Button></>}
            />
          )}
          {done && !editing && (
            <Notice
              title="Title added"
              action={<><Button to={`/manga/${done.id}`} variant="secondary">View on store</Button><Button to="/admin" variant="quiet">Back to titles</Button></>}
            >
              {done.title} is now on the shelf. Fill the form again to add another.
            </Notice>
          )}
          {serverError && <Notice tone="error" title={editing ? "Couldn't save the changes" : "Couldn't add the title"}>{serverError}</Notice>}
          <Field label="Title" value={values.title} onChange={set('title')} error={errors.title} />
          <Field label="Author" value={values.author} onChange={set('author')} error={errors.author} />
          <Field label="Description" multiline value={values.description} onChange={set('description')} error={errors.description} />
          <Field label="Base price (VND)" inputMode="numeric" value={values.basePrice} onChange={set('basePrice')} error={errors.basePrice} />
          {undercut && <p className={styles.hint} role="status">This is at or below its flash sale price of {formatPrice(salePrice)}</p>}
          {saved?.imageUrl && <img src={saved.imageUrl} alt="Current cover" className={styles.cover} />}
          <Field
            label={editing ? 'Replace cover (optional)' : 'Cover image (optional)'}
            type="file"
            accept={COVER_ACCEPT}
            onChange={onCover}
            error={coverError}
          />
          <div className={styles.toolbar}>
            <Button type="submit" disabled={pending}>
              {editing ? (pending ? 'Saving…' : 'Save changes') : (pending ? 'Adding…' : 'Add title')}
            </Button>
            <Button to="/admin" variant="secondary">Cancel</Button>
          </div>
        </form>
      </div>
    </>
  )
}
