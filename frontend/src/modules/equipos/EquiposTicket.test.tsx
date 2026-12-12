import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as cliente from '../../api/cliente'
import type { TicketCable } from '../../api/contrato'
import { usePerifericos } from '../perifericos/almacen'
import { EquiposTicket, estadoEnPalabras } from './EquiposTicket'

const TICKET: TicketCable = {
  nombre: 'Bodega Rosita',
  mensaje: 'Pedidos por WhatsApp: 999 111 222',
  ancho_mm: 80,
  columnas: 48,
  impresora: 'archivo',
  vista_previa: [
    { texto: 'Bodega Rosita', estilo: 'titulo' },
    { texto: 'No es comprobante de pago', estilo: 'centro' },
    { texto: 'Pedidos por WhatsApp: 999 111 222', estilo: 'centro' },
  ],
}

describe('Equipos y ticket', () => {
  let pedir: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    usePerifericos.setState({
      estado: {
        balanza: { conectada: true, tipo: 'simulada' },
        impresora_tickets: { conectada: true, tipo: 'archivo' },
        impresora_etiquetas: { conectada: false, tipo: 'ninguna' },
        error_de_configuracion: null,
      },
      cargarEstado: async () => {},
    })
    pedir = vi
      .spyOn(cliente, 'pedir')
      .mockImplementation(async (metodo: string, ruta: string, cuerpo?: unknown) => {
        if (metodo === 'PATCH' && ruta === '/api/perifericos/ticket') {
          const datos = cuerpo as { nombre: string; mensaje: string }
          return { ...TICKET, ...datos, vista_previa: [{ texto: datos.nombre, estilo: 'titulo' }] }
        }
        return TICKET
      })
  })
  afterEach(() => {
    cleanup()
    pedir.mockRestore()
  })

  it('muestra lo que dice el ticket y guarda el mensaje del pie en dos líneas', async () => {
    render(<EquiposTicket />)
    await act(async () => {})
    expect(screen.getByText('Pedidos por WhatsApp: 999 111 222', { selector: 'span' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Segunda línea (si quieres)'), {
      target: { value: 'Lun a sáb 7 a 21 h' },
    })
    fireEvent.click(screen.getByRole('button', { name: '58 mm' }))
    // La vista previa cambia sola, sin guardar
    await act(async () => {
      await new Promise((listo) => setTimeout(listo, 400))
    })
    expect(pedir).toHaveBeenCalledWith('POST', '/api/perifericos/ticket/vista', {
      nombre: 'Bodega Rosita',
      mensaje: 'Pedidos por WhatsApp: 999 111 222\nLun a sáb 7 a 21 h',
      ancho_mm: 58,
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    })
    expect(pedir).toHaveBeenCalledWith('PATCH', '/api/perifericos/ticket', {
      nombre: 'Bodega Rosita',
      mensaje: 'Pedidos por WhatsApp: 999 111 222\nLun a sáb 7 a 21 h',
      ancho_mm: 58,
    })
    expect(screen.getByText(/Así saldrá cada ticket/)).toBeTruthy()
  })

  it('dice en palabras cuál equipo es de práctica', () => {
    expect(estadoEnPalabras({ conectada: true, tipo: 'simulada' })).toMatch(/práctica/)
    expect(estadoEnPalabras({ conectada: false, tipo: 'ninguna' })).toMatch(/Sin conectar/)
    expect(estadoEnPalabras({ conectada: true, tipo: 'dispositivo' })).toBe('Conectada')
  })
})
