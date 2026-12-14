import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EscanearCodigo, FORMATOS } from './EscanearCodigo'

const parar = vi.fn()
const applyConstraints = vi.fn(async () => {})
let soportaTorch = false
let capabilitiesExtra: Record<string, unknown> = {}
let detectados: { rawValue: string }[] = []
let formatosPedidos: string[] | undefined

class DetectorFalso {
  constructor(opciones?: { formats?: string[] }) {
    formatosPedidos = opciones?.formats
  }
  detect = vi.fn(async () => detectados)
}

function conCamara(error?: Error, conTorch = false) {
  soportaTorch = conTorch
  ;(window as unknown as Record<string, unknown>).BarcodeDetector = DetectorFalso
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => {
        if (error) throw error
        return {
          getTracks: () => [{ stop: parar }],
          getVideoTracks: () => [
            {
              stop: parar,
              getCapabilities: () => ({ ...(soportaTorch ? { torch: true } : {}), ...capabilitiesExtra }),
              applyConstraints,
            },
          ],
        }
      }),
    },
  })
  HTMLMediaElement.prototype.play = vi.fn(async () => {})
}

describe('escanear un código con la cámara (D-30)', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    capabilitiesExtra = {}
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

  it('enciende el flash por defecto cuando la cámara soporta linterna y permite apagarlo', async () => {
    conCamara(undefined, true)
    render(<EscanearCodigo aiId="prueba.escanear" alEncontrar={vi.fn()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Escanear con la cámara' }))
    })
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] })
    const btnFlash = screen.getByRole('button', { name: 'Apagar flash' })
    await act(async () => {
      fireEvent.click(btnFlash)
    })
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: false }] })
    expect(screen.getByRole('button', { name: 'Encender flash' })).toBeDefined()
  })

  it('en modo mantenerAbierto sigue escaneando sin cerrar hasta tocar Listo', async () => {
    conCamara()
    const alEncontrar = vi.fn()
    render(
      <EscanearCodigo
        aiId="prueba.continuo"
        mantenerAbierto
        resumenContinuo="Escaneados: 1"
        alEncontrar={alEncontrar}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Escanear con la cámara' }))
    detectados = [{ rawValue: '7750000111222' }]
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(alEncontrar).toHaveBeenCalledWith('7750000111222')
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('Escaneados: 1')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('configura autoenfoque continuo, zoom cercano y permite reenfocar o activar macro', async () => {
    capabilitiesExtra = {
      focusMode: ['continuous', 'single-shot', 'manual'],
      focusDistance: { min: 0.1, max: 1.0 },
      zoom: { min: 1.0, max: 3.0 },
    }
    conCamara(undefined, true)
    render(<EscanearCodigo aiId="prueba.optica" alEncontrar={vi.fn()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Escanear con la cámara' }))
    })
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: 'continuous' }] })
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 1.8 }] })
    const btnReenfoque = screen.getByRole('button', { name: 'Reenfocar' })
    const btnMacro = screen.getByRole('button', { name: 'Enfoque cerca' })
    await act(async () => {
      fireEvent.click(btnReenfoque)
      fireEvent.click(btnMacro)
    })
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: 'single-shot' }] })
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [{ focusMode: 'manual', focusDistance: expect.any(Number) }],
    })
  })

  it('rechaza un QR de stand cuando espera código de producto y mantiene el visor abierto', async () => {
    conCamara()
    const alEncontrar = vi.fn()
    render(<EscanearCodigo aiId="prueba.prod" tipoEsperado="producto" alEncontrar={alEncontrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Escanear con la cámara' }))

    detectados = [{ rawValue: 'MP-UB-0001' }]
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(alEncontrar).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('stand o puesto')
    expect(screen.getByRole('dialog')).toBeTruthy()

    detectados = [{ rawValue: '7751271011693' }]
    await act(async () => {
      await new Promise((r) => setTimeout(r, 270))
    })
    expect(alEncontrar).toHaveBeenCalledWith('7751271011693')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('rechaza un código de barras de producto cuando espera QR de stand', async () => {
    conCamara()
    const alEncontrar = vi.fn()
    render(<EscanearCodigo aiId="prueba.stand" tipoEsperado="stand" alEncontrar={alEncontrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Escanear con la cámara' }))

    detectados = [{ rawValue: '7751271011693' }]
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(alEncontrar).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('producto')
    expect(screen.getByRole('dialog')).toBeTruthy()

    detectados = [{ rawValue: 'MP-UB-0002' }]
    await act(async () => {
      await new Promise((r) => setTimeout(r, 270))
    })
    expect(alEncontrar).toHaveBeenCalledWith('MP-UB-0002')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
