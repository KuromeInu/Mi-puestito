import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { useSesion } from '../../stores/sesion'
import { useVentas } from './almacen'
import { BorradorAsistente, resumenDeLaOrden } from './BorradorAsistente'

/** Los soles van con espacio duro: se comparan con espacios comunes */
const llano = (texto: string | null | undefined) => (texto ?? '').replace(/\s/g, ' ')

/** Un reconocimiento de voz falso: el test decide qué respondió la persona */
class ReconocimientoFalso {
  static ultimo: ReconocimientoFalso | null = null
  lang = ''
  interimResults = false
  continuous = true
  onresult: ((evento: unknown) => void) | null = null
  onerror: ((evento: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start = vi.fn()
  stop = vi.fn(() => this.onend?.())
  abort = vi.fn()
  constructor() {
    ReconocimientoFalso.ultimo = this
  }
  decir(texto: string) {
    const resultado = Object.assign([{ transcript: texto }], { isFinal: true })
    this.onresult?.({ resultIndex: 0, results: [resultado] })
    this.onend?.()
  }
}

const abrirOrden = vi.fn(async () => 'orden-nueva')
const agregarItem = vi.fn(async () => {})
const seleccionar = vi.fn()

function conOrdenLlenada() {
  useSesion.setState({ proyecto: 'demo' } as never)
  useVentas.setState({ abrirOrden, agregarItem, seleccionar } as never)
  useBorradorAsistente
    .getState()
    .poner('demo', [{ nombre: 'Arroz Costeño', cantidad: '0.5', precio: '4.20' }], 'Sra. Martha')
}

describe('guardar con confirmación de la persona (Orden 7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useBorradorAsistente.setState({
      borrador: null,
      ultimaGuardada: null,
      formulario: null,
      pedidoDeConfirmacion: 0,
    })
  })
  afterEach(() => {
    cleanup()
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  })

  it('sin pedido no hay confirmación: un «sí» dicho en otro lado no guarda nada', () => {
    conOrdenLlenada()
    render(<BorradorAsistente />)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(abrirOrden).not.toHaveBeenCalled()
  })

  it('al pedirla muestra el resumen que calcula la app, con el foco en «Sí, guardar»', () => {
    conOrdenLlenada()
    render(<BorradorAsistente />)
    act(() => useBorradorAsistente.getState().pedirConfirmacion())
    const dialogo = screen.getByRole('alertdialog')
    expect(llano(dialogo.textContent)).toContain(
      '¿Guardo la venta de Sra. Martha: 0.5 de Arroz Costeño, total S/ 2.10?',
    )
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Sí, guardar' }))
  })

  it('«Sí, guardar» guarda una sola vez aunque se toque dos veces', async () => {
    conOrdenLlenada()
    render(<BorradorAsistente />)
    act(() => useBorradorAsistente.getState().pedirConfirmacion())
    const si = screen.getByRole('button', { name: 'Sí, guardar' })
    await act(async () => {
      fireEvent.click(si)
      fireEvent.click(si)
    })
    expect(abrirOrden).toHaveBeenCalledTimes(1)
    expect(useBorradorAsistente.getState().borrador).toBeNull()
  })

  it('«No, revisar» cierra y deja la orden llenada para editarla', () => {
    conOrdenLlenada()
    render(<BorradorAsistente />)
    act(() => useBorradorAsistente.getState().pedirConfirmacion())
    fireEvent.click(screen.getByRole('button', { name: 'No, revisar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(useBorradorAsistente.getState().borrador).not.toBeNull()
    expect(abrirOrden).not.toHaveBeenCalled()
  })

  it('de viva voz: «sí» guarda; si no entiende, no hace nada y lo dice', async () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    conOrdenLlenada()
    render(<BorradorAsistente />)
    // Lo pidió hablando: escucha la respuesta sola
    act(() => useBorradorAsistente.getState().pedirConfirmacion(true))
    expect(ReconocimientoFalso.ultimo?.start).toHaveBeenCalled()

    act(() => ReconocimientoFalso.ultimo?.decir('mmm medio kilo'))
    expect(abrirOrden).not.toHaveBeenCalled()
    expect(screen.getByText(/No te entendí/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Responder hablando' }))
    await act(async () => ReconocimientoFalso.ultimo?.decir('sí, guárdala'))
    expect(abrirOrden).toHaveBeenCalledTimes(1)
  })

  it('si lo pidió escribiendo, el micrófono no se abre solo (un "sí" ajeno no guarda)', () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    ReconocimientoFalso.ultimo = null
    conOrdenLlenada()
    render(<BorradorAsistente />)
    act(() => useBorradorAsistente.getState().pedirConfirmacion(false))
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    const reconocedor = ReconocimientoFalso.ultimo as ReconocimientoFalso | null
    expect(reconocedor === null || !reconocedor.start.mock.calls.length).toBe(true)
    expect(screen.getByRole('button', { name: 'Responder hablando' })).toBeTruthy()
  })

  it('si falta el precio, no ofrece guardar: pide revisar', () => {
    useSesion.setState({ proyecto: 'demo' } as never)
    useBorradorAsistente.getState().poner('demo', [{ nombre: 'Algo raro', cantidad: '1', precio: null }])
    render(<BorradorAsistente />)
    act(() => useBorradorAsistente.getState().pedirConfirmacion())
    expect(screen.queryByRole('button', { name: 'Sí, guardar' })).toBeNull()
    expect(screen.getByRole('alertdialog').textContent).toContain('Escribe el precio de «Algo raro»')
  })

  it('el resumen sale de la tarjeta, no del modelo', () => {
    expect(
      llano(resumenDeLaOrden('', [{ nombre: 'Fideos Anita', cantidad: '2', precio: '4.80' }], 960)),
    ).toBe('¿Guardo la venta: 2 de Fideos Anita, total S/ 9.60?')
  })

  it('al guardar desaparece la tarjeta de llenado y muestra «Orden guardada» hasta cerrar', async () => {
    conOrdenLlenada()
    render(<BorradorAsistente />)
    expect(screen.getByText('El Asistente llenó esta orden')).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar orden' }))
    })
    expect(screen.queryByText('El Asistente llenó esta orden')).toBeNull()
    const aviso = screen.getByText(/Orden guardada:/)
    expect(llano(aviso.textContent)).toContain('Orden guardada: Sra. Martha · S/ 2.10')
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByText(/Orden guardada:/)).toBeNull()
  })
})
