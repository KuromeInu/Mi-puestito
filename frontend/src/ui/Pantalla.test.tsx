import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Pantalla } from './Pantalla'

describe('Pantalla (ADR-069)', () => {
  afterEach(cleanup)

  it('es el <main> de la pantalla, con su data-ai-id, y por defecto ancho normal', () => {
    render(
      <Pantalla aiId="caja">
        <p>Contenido</p>
      </Pantalla>,
    )
    const principal = screen.getByRole('main')
    expect(principal.getAttribute('data-ai-id')).toBe('caja')
    expect(principal.getAttribute('data-ancho')).toBe('normal')
    expect(principal.textContent).toBe('Contenido')
  })

  it('ancho amplio para las pantallas de dos columnas', () => {
    render(
      <Pantalla ancho="amplio" aiId="ventas" etiqueta="Ventas">
        <p>Órdenes</p>
      </Pantalla>,
    )
    const principal = screen.getByRole('main', { name: 'Ventas' })
    expect(principal.getAttribute('data-ancho')).toBe('amplio')
  })
})
