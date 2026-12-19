import { render } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { AuthProvider } from '../../src/auth/AuthContext.jsx'
import { CartProvider } from '../../src/cart/CartContext.jsx'
import AppRoutes from '../../src/routes.jsx'

function LocationProbe() {
  const { pathname, search, state } = useLocation()
  return <p data-testid="location" data-state={JSON.stringify(state ?? null)} hidden>{pathname + search}</p>
}

export function renderApp(route = '/') {
  return render(
    <AuthProvider>
      <CartProvider>
        <MemoryRouter initialEntries={[route]}>
          <AppRoutes />
          <LocationProbe />
        </MemoryRouter>
      </CartProvider>
    </AuthProvider>,
  )
}
