import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { useConversacion } from '../../stores/conversacion'
import { useNavegacion } from '../../stores/navegacion'
import { useSesion } from '../../stores/sesion'
import { AsistenteFlotante } from './Asistente'
import type * as Cliente from '../../api/cliente'

vi.mock('../../api/cliente', async (original) => ({
  ...(await original<typeof Cliente>()),
  pedir: vi.fn(async (_metodo: string, ruta: string) => {
    if (ruta === '/api/asistente/estado') {
      return { listo: true, puede_guardar_llave: false, llave_guardada: false, voz_local: false }
    }
    return new Promise(() => {})
  }),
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
    const cobrar = vi.fn()
    render(
      <>
        <button type="button" onClick={cobrar}>
          Atrás
        </button>
        <AsistenteFlotante />
      </>,
    )
    fireEvent.click(screen.getByRole('dialog'))
    expect(useNavegacion.getState().asistenteAchicado).toBe(false)
    fireEvent.click(screen.getByText('Atrás'))
    expect(useNavegacion.getState().asistenteAchicado).toBe(true)
    // Ese toque solo achica: el botón de atrás no se ejecuta (Auditora O9: se cobró por detrás)
    expect(cobrar).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Atrás'))
    expect(cobrar).toHaveBeenCalledTimes(1)
  })

  it('en la columna de la derecha no tapa nada y no se achica', () => {
    ventana(false)
    render(
      <>
        <button type="button">Atrás</button>
        <AsistenteFlotante />
      </>,
    )
    fireEvent.click(screen.getByText('Atrás'))
    expect(useNavegacion.getState().asistenteAchicado).toBe(false)
  })

  it('si se guarda la orden con la hoja achicada, confirma en el chat al agrandar y «Revisar» achica en móvil', () => {
    ventana(true)
    useSesion.setState({ proyecto: 'demo' } as never)
    useBorradorAsistente.setState({
      borrador: {
        proyecto: 'demo',
        items: [{ nombre: 'Arroz Costeño', cantidad: '0.5', precio: '4.20' }],
        para: 'Sra. Martha',
        version: 1,
      },
      ultimaGuardada: null,
    })
    useConversacion.setState({
      proyecto: 'demo',
      mensajes: [
        { quienHabla: 'asistente', texto: 'Hola.' },
        { quienHabla: 'operador', texto: 'medio kilo de arroz' },
        { quienHabla: 'asistente', texto: 'Te dejé la orden.', conBorrador: true },
      ],
    })
    render(<AsistenteFlotante />)

    fireEvent.click(screen.getByRole('button', { name: 'Revisar la orden por guardar' }))
    expect(useNavegacion.getState().asistenteAchicado).toBe(true)

    act(() => {
      useBorradorAsistente.getState().marcarGuardada('demo', 'Sra. Martha · S/ 2.10')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Agrandar' }))
    expect(screen.getByText(/se guardó tu orden \(Sra\. Martha · S\/ 2\.10\)/)).toBeTruthy()
  })
})
