import { useEffect, useRef } from 'react'
import Obi from './Obi.jsx'
import { cx } from '../lib/cx.js'
import styles from './PageTitle.module.css'

// focusOnMount: for a view that replaces the one the user was acting in (focus would fall to <body>).
export default function PageTitle({ variant = 'normal', focusOnMount = false, children }) {
  const heading = useRef(null)
  useEffect(() => { if (focusOnMount) heading.current?.focus() }, [focusOnMount])
  return (
    <Obi variant={variant} className={styles.band}>
      <div className={cx('page', styles.inner)}>
        <h1 ref={heading} tabIndex={focusOnMount ? -1 : undefined} className={cx('condensed', styles.title)}>{children}</h1>
      </div>
    </Obi>
  )
}
