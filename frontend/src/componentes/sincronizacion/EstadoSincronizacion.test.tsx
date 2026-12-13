import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Operacion } from '../../sincronizacion/base-local'
import { baseDe } from '../../sincronizacion/base-local'
import { useSincronizacion } from '../../sincronizacion/cola'
import { useCorregir } from '../../stores/corregir'
import { useNavegacion } from '../../stores/navegacion'
import { useSesion } from '../../stores/sesion'
import { OperacionesRechazadas, RECHAZOS_A_LA_VISTA } from './EstadoSincronizacion'

function rechazada(id: number, descripcion: string): Operacion {
  return {
    id,
    creadaEn: '2026-12-12T21:20:00.000Z',
    metodo: 'POST',
    ruta: `/api/ventas/v-${id}/cobrar`,
    descripcion,
    cuerpo: { monto_esperado: '12.00' },
    estado: 'rechazada',
    intentos: 1,
    error: 'Revisa estos datos: uuid.',
  }
}

describe('lo que no se guardó (Auditora O9-R, Orden 15.6 R3/R6)', () => {
  beforeEach(() => useSesion.setState({ proyecto: 'demo' }))
  afterEach(cleanup)

  it('dice qué pasó y qué hacer; la jerga del servidor queda solo como detalle', () => {
    useSincronizacion.setState({ rechazadas: [rechazada(1, 'Cobrar Orden 1')] })
    render(<OperacionesRechazadas />)
    const aviso = screen.getByRole('alert')
    expect(aviso.textContent).toMatch(/El cobro de Orden 1 .*no llegó al sistema\. Vuelve a cobrarla\./)
    expect(aviso.textContent).not.toMatch(/uuid|Revisa estos datos/)
    expect(screen.getByText('Lo que respondió el sistema')).toBeDefined()
  })

  it(`con más de ${RECHAZOS_A_LA_VISTA} se agrupan y «Ver los otros» los muestra todos`, () => {
    useSincronizacion.setState({
      rechazadas: [1, 2, 3, 4].map((id) => rechazada(id, `Cobrar Orden ${id}`)),
    })
    render(<OperacionesRechazadas />)
    expect(screen.getAllByRole('button', { name: 'Entendido' })).toHaveLength(RECHAZOS_A_LA_VISTA)
    fireEvent.click(screen.getByRole('button', { name: 'Ver los otros 2 que no se guardaron' }))
    expect(screen.getAllByRole('button', { name: 'Entendido' })).toHaveLength(4)
  })

  it('«Corregir» un pago lleva a Fiados con sus datos para revisarlo (R4)', () => {
    useSincronizacion.setState({
      rechazadas: [
        {
          ...rechazada(7, 'Abono de Sra. Flora'),
          ruta: '/api/ventas/abonos',
          cuerpo: { cliente_uuid: 'c-flora', monto: '10.00', metodo_pago: 'yape_plin' },
        },
      ],
    })
    render(<OperacionesRechazadas />)
    fireEvent.click(screen.getByRole('button', { name: 'Corregir' }))
    expect(useNavegacion.getState().pantalla).toBe('fiados')
    expect(useCorregir.getState().pendiente).toEqual({
      tipo: 'abono',
      proyecto: 'demo',
      clienteUuid: 'c-flora',
      monto: '10.00',
      medio: 'yape_plin',
    })
  })

  it('«Entendido» deja constancia en Avisos del dueño (historial de lo descartado, R4)', async () => {
    useSesion.setState({ proyecto: 'demo', usuario: 'rosa' })
    useSincronizacion.setState({ rechazadas: [rechazada(8, 'Cobrar Orden 8')] })
    render(<OperacionesRechazadas />)
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    await waitFor(async () => {
      const avisos = (await baseDe('demo').operaciones.toArray()).filter(
        (o) => o.ruta === '/api/avisos/al-dueno',
      )
      expect(avisos.at(-1)?.cuerpo?.mensaje).toMatch(
        /^Se descartó sin corregir \(lo descartó rosa\): El cobro de Orden 8 .*no llegó al sistema\.$/,
      )
    })
  })
})
