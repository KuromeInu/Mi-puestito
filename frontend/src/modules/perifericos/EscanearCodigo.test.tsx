import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EscanearCodigo, FORMATOS } from './EscanearCodigo'

const parar = vi.fn()
let detectados: { rawValue: string }[] = []
let formatosPedidos: string[] | undefined

class DetectorFalso {
  constructor(opciones?: { formats?: string[] }) {
    formatosPedidos = opciones?.formats
  }
  detect = vi.fn(async () => detectados)
}

function conCamara(error?: Error) {
  ;(window as unknown as Record<string, unknown>).BarcodeDetector = DetectorFalso
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => {
        if (error) throw error
        return { getTracks: () => [{ stop: parar }] }
      }),
    },
  })
  HTMLMediaElement.prototype.play = vi.fn(async () => {})
}

describe('escanear un código con la cámara (D-30)', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    detectados = []
    delete (window as unknown as Record<string, unknown>).BarcodeDetector
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
  })

  it('sin cámara en el navegador no aparece el botón (se escribe a mano o con lector USB)', () => {
    render(<EscanearCodigo aiId="prueba.escanear" alEncontrar={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Escanear con la cámara' })).toBeNull()
  })

  it('con cámara disponible (aunque falte BarcodeDetector nativo, p. ej. laptop) muestra el botón de ícono accesible', () => {
    conCamara()
    delete (window as unknown as Record<string, unknown>).BarcodeDetector
    render(<EscanearCodigo aiId="prueba.escanear" alEncontrar={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Escanear con la cámara' })).toBeDefined()
  })

  it('lee el código, lo entrega sin espacios y apaga la cámara', async () => {
    conCamara()
    const alEncontrar = vi.fn()
    render(<EscanearCodigo aiId="prueba.escanear" alEncontrar={alEncontrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Escanear con la cámara' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(formatosPedidos).toEqual(FORMATOS)
    detectados = [{ rawValue: ' 7750885012345 ' }]
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(alEncontrar).toHaveBeenCalledWith('7750885012345')
    expect(alEncontrar).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(parar).toHaveBeenCalled()
  })

  it('si no dejan usar la cámara, lo dice en palabras', async () => {
    conCamara(Object.assign(new Error('denegado'), { name: 'NotAllowedError' }))
    render(<EscanearCodigo aiId="prueba.escanear" alEncontrar={vi.fn()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Escanear con la cámara' }))
    })
    expect(screen.getByRole('alert').textContent).toContain('no dejó usar la cámara')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
