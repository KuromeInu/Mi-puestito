import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UbicacionCable } from '../../api/contrato'
import { ElegirLugar } from './piezas'

let detectados: { rawValue: string }[] = []
class DetectorFalso {
  detect = vi.fn(async () => detectados)
}

const LUGAR = {
  uuid: 'u-1',
  codigo: 'MP-UB-0003',
  corto: 'P1-E03',
  nombre: 'Estante 3',
  nivel: 'estante',
  padre_uuid: null,
  puesto_uuid: 'u-1',
  vende: true,
  almacena: true,
  activa: true,
} as unknown as UbicacionCable

async function escanear(codigo: string) {
  detectados = [{ rawValue: codigo }]
  fireEvent.click(screen.getByRole('button', { name: 'Escanear el QR del lugar' }))
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30))
  })
}

describe('elegir un lugar escaneando su QR (D-67)', () => {
  afterEach(() => {
    cleanup()
    delete (window as unknown as Record<string, unknown>).BarcodeDetector
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
  })

  it('el QR de la etiqueta elige su lugar; uno ajeno lo dice y no elige nada', async () => {
    ;(window as unknown as Record<string, unknown>).BarcodeDetector = DetectorFalso
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
    })
    HTMLMediaElement.prototype.play = vi.fn(async () => {})
    const alElegir = vi.fn()
    render(
      <ElegirLugar
        id="salidas"
        pregunta="¿De dónde?"
        lugares={[LUGAR]}
        todas={[LUGAR]}
        elegido={null}
        alElegir={alElegir}
      />,
    )
    await escanear('MP-UB-9999')
    expect(alElegir).not.toHaveBeenCalled()
    expect(screen.getByText(/no es de ninguno de estos lugares/)).toBeTruthy()
    await escanear('MP-UB-0003')
    expect(alElegir).toHaveBeenCalledWith('u-1')
  })
})
