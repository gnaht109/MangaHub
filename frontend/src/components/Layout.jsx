import { Outlet, useLocation } from 'react-router'
import ErrorBoundary from './ErrorBoundary.jsx'
import Header from './Header.jsx'
import styles from './Layout.module.css'

export default function Layout() {
  const { pathname } = useLocation()
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <Header />
      <main id="main" className={styles.main}>
        {/* Keyed on the path so a crashed page clears as soon as the user goes elsewhere. */}
        <ErrorBoundary key={pathname}><Outlet /></ErrorBoundary>
      </main>
      <footer className={styles.footer}>
        <div className="page">
          <p className="condensed">MangaHub</p>
          <p className={styles.note}>Printed manga, volume by volume. A course project.</p>
        </div>
      </footer>
    </>
  )
}
