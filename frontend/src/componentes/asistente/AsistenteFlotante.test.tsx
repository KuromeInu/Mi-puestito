import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNavegacion } from '../../stores/navegacion'
import { AsistenteFlotante } from './Asistente'
import type * as Cliente from '../../api/cliente'

vi.mock('../../api/cliente', async (original) => ({
  ...(await original<typeof Cliente>()),
  pedir: vi.fn(() => new Promise(() => {})),
}))

/** Simula el ancho de la ventana para el corte de la hoja (62.5em) */
function ventana(esHoja: boolean) {
  window.matchMedia = vi.fn((consulta: string) => ({
    matches: consulta.includes('width <') ? esHoja : !esHoja,
    media: consulta,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

describe('la hoja del Asistente se achica al tocar afuera (owner, 2026-12-12)', () => {
  beforeEach(() => useNavegacion.setState({ asistenteFlotante: true, asistenteAchicado: false }))
  afterEach(cleanup)

  it('en el teléfono, tocar la pantalla de atrás la achica', () => {
    ventana(true)
    render(
      <>
        <button type="button">Atrás</button>
        <AsistenteFlotante />
      </>,
    )
    fireEvent.pointerDown(screen.getByRole('dialog'))
    expect(useNavegacion.getState().asistenteAchicado).toBe(false)
    fireEvent.pointerDown(screen.getByText('Atrás'))
    expect(useNavegacion.getState().asistenteAchicado).toBe(true)
  })

  it('en la columna de la derecha no tapa nada y no se achica', () => {
    ventana(false)
    render(
      <>
        <button type="button">Atrás</button>
        <AsistenteFlotante />
      </>,
    )
    fireEvent.pointerDown(screen.getByText('Atrás'))
    expect(useNavegacion.getState().asistenteAchicado).toBe(false)
  })
})
