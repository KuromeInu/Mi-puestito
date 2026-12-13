import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProbarPermisos } from './ProbarPermisos'

describe('probar micrófono y cámara (owner, 2026-12-12)', () => {
  afterEach(() => {
    cleanup()
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
    delete (document as unknown as { featurePolicy?: unknown }).featurePolicy
    delete (document as unknown as { permissionsPolicy?: unknown }).permissionsPolicy
  })

  it('si el navegador lo niega, dice qué hacer', async () => {
    const negado = Object.assign(new Error('x'), { name: 'NotAllowedError' })
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn().mockRejectedValue(negado) },
      configurable: true,
    })
    render(<ProbarPermisos />)
    fireEvent.click(screen.getByText('Probar el micrófono'))
    expect(await screen.findByText(/Acceso al micrófono/)).toBeDefined()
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

  it('distingue el bloqueo del sitio del bloqueo del teléfono (owner, 2026-12-12)', async () => {
    const { explicarFallo } = await import('./ProbarPermisos')
    expect(explicarFallo('NotAllowedError', 'microfono', 'denied')).toMatch(
      /Configuración de sitios → Micrófono/,
    )
    expect(explicarFallo('NotAllowedError', 'microfono', 'prompt')).toMatch(/El teléfono no deja a Chrome/)
    expect(explicarFallo('NotAllowedError', 'microfono', 'prompt')).toMatch(/Acceso al micrófono/)
    expect(explicarFallo('NotAllowedError', 'microfono', 'prompt')).not.toMatch(/candado|certificado/)
  })

  it('si Permissions-Policy del servidor bloquea el micrófono, lo avisa sin mandar a Android', async () => {
    Object.defineProperty(document, 'featurePolicy', {
      value: { allowsFeature: (caracteristica: string) => caracteristica !== 'microphone' },
      configurable: true,
    })
    render(<ProbarPermisos />)
    fireEvent.click(screen.getByText('Probar el micrófono'))
    const aviso = await screen.findByText(/Permissions-Policy/)
    expect(aviso.textContent).toMatch(/servidor/i)
    expect(aviso.textContent).not.toMatch(/Ajustes del teléfono|Configuración de sitios/)
  })

  it('pone Probar el micrófono, Probar la cámara y Calibrar enfoque con código en una fila', () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn() },
      configurable: true,
    })
    render(<ProbarPermisos />)
    const fila = screen.getByRole('button', { name: 'Probar el micrófono' }).parentElement
    expect(fila?.contains(screen.getByRole('button', { name: 'Probar la cámara' }))).toBe(true)
    expect(fila?.contains(screen.getByRole('button', { name: 'Calibrar enfoque con código' }))).toBe(true)
  })
})
