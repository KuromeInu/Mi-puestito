import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TomarFoto } from './TomarFoto'

describe('TomarFoto del producto', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
  })

  it('muestra botón de cámara accesible con aria-label', () => {
    render(<TomarFoto aiId="prueba.foto" foto={null} alCambiar={vi.fn()} />)
    const boton = screen.getByRole('button', { name: 'Tomar foto del producto' })
    expect(boton.getAttribute('data-ai-id')).toBe('prueba.foto')
    expect(screen.queryByRole('button', { name: 'Quitar foto' })).toBeNull()
  })

  it('muestra la miniatura cuando hay foto y permite quitarla', () => {
    const alCambiar = vi.fn()
    render(<TomarFoto aiId="prueba.foto" foto="https://ejemplo.com/p.jpg" alCambiar={alCambiar} />)
    const img = screen.getByAltText('Foto del producto') as HTMLImageElement
    expect(img.src).toContain('https://ejemplo.com/p.jpg')
    fireEvent.click(screen.getByRole('button', { name: 'Quitar foto' }))
    expect(alCambiar).toHaveBeenCalledWith(null)
  })

  it('habilita el flash por defecto al abrir la cámara si el dispositivo soporta torch', async () => {
    const applyConstraints = vi.fn(async () => {})
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [{ stop: vi.fn() }],
          getVideoTracks: () => [
            {
              stop: vi.fn(),
              getCapabilities: () => ({ torch: true }),
              applyConstraints,
            },
          ],
        })),
      },
    })
    HTMLMediaElement.prototype.play = vi.fn(async () => {})

    render(<TomarFoto aiId="prueba.foto" foto={null} alCambiar={vi.fn()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Tomar foto del producto' }))
    })
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] })
    expect(screen.getByRole('button', { name: 'Apagar flash' })).toBeDefined()
  })
})
