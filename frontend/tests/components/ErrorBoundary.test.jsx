import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import ErrorBoundary from '../../src/components/ErrorBoundary.jsx'

function Boom() {
  throw new Error('boom')
}

// Layout puts the boundary inside its <main>, so render it the same way.
const renderCrash = () => render(<MemoryRouter><main><ErrorBoundary><Boom /></ErrorBoundary></main></MemoryRouter>)

describe('ErrorBoundary', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

  it('shows a fallback instead of a blank screen', () => {
    renderCrash()
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeTruthy()
  })

  // A client-side link to / would do nothing when the catalog itself crashed (same path, same boundary).
  it('reloads the catalog, so it also works when the catalog itself crashed', () => {
    renderCrash()
    const link = screen.getByRole('link', { name: 'Back to catalog' })
    expect(link.getAttribute('href')).toBe('/')
    expect(fireEvent.click(link)).toBe(true) // not cancelled by the router: the browser loads / itself
  })

  it('stays inside the page landmark instead of adding a second <main>', () => {
    const { container } = renderCrash()
    expect(container.querySelectorAll('main')).toHaveLength(1)
  })
})
