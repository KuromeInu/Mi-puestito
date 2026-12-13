import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as cliente from '../../api/cliente'
import { Recuerdos } from './Recuerdos'

describe('Recuerdos: «Lo que recuerda de tu negocio» en ventana modal', () => {
  let pedirSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    pedirSpy = vi
      .spyOn(cliente, 'pedir')
      .mockResolvedValue([{ uuid: 'rec-1', texto: 'Los sábados vendo menú', creado_en: '2026-12-13' }])
  })

  afterEach(() => {
    vi.restoreAllMocks()
    cleanup()
    document.body.style.overflow = ''
  })

  it('abre en ventana modal sin quitar el botón disparador y permite olvidar y cerrar', async () => {
    render(<Recuerdos />)
    const abrir = screen.getByRole('button', { name: 'Lo que recuerda de tu negocio' })
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(abrir)
    const dialogo = await screen.findByRole('dialog', { name: 'Lo que el Asistente recuerda' })
    expect(dialogo.getAttribute('aria-modal')).toBe('true')
    // El botón que lo abrió sigue visible detrás sin desplazar controles
    expect(screen.getByRole('button', { name: 'Lo que recuerda de tu negocio' })).toBeTruthy()
    expect(await screen.findByText('Los sábados vendo menú')).toBeTruthy()
    expect(pedirSpy).toHaveBeenCalledWith('GET', '/api/asistente/memoria')

    fireEvent.click(screen.getByRole('button', { name: 'Olvidar' }))
    expect(pedirSpy).toHaveBeenCalledWith('DELETE', '/api/asistente/memoria/rec-1')

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar lo que recuerda' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('cierra el modal con la tecla Escape', async () => {
    render(<Recuerdos />)
    fireEvent.click(screen.getByRole('button', { name: 'Lo que recuerda de tu negocio' }))
    await screen.findByRole('dialog', { name: 'Lo que el Asistente recuerda' })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
