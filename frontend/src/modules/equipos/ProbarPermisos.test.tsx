import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProbarPermisos } from './ProbarPermisos'

describe('probar micrófono y cámara (owner, 2026-12-12)', () => {
  afterEach(() => {
    cleanup()
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
  })

  it('si el navegador lo niega, dice qué hacer', async () => {
    const negado = Object.assign(new Error('x'), { name: 'NotAllowedError' })
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn().mockRejectedValue(negado) },
      configurable: true,
    })
    render(<ProbarPermisos />)
    fireEvent.click(screen.getByText('Probar el micrófono'))
    expect(await screen.findByText(/Aplicaciones → Chrome → Permisos → Micrófono/)).toBeDefined()
  })

  it('si funciona, lo dice y suelta la cámara', async () => {
    const pista = { stop: vi.fn() }
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [pista] }) },
      configurable: true,
    })
    render(<ProbarPermisos />)
    fireEvent.click(screen.getByText('Probar la cámara'))
    expect(await screen.findByText('La cámara funciona.')).toBeDefined()
    expect(pista.stop).toHaveBeenCalled()
  })

  it('sin getUserMedia (conexión no segura), lo explica', async () => {
    render(<ProbarPermisos />)
    fireEvent.click(screen.getByText('Probar el micrófono'))
    expect(await screen.findByText(/no es segura/)).toBeDefined()
  })
})
