import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useSincronizacion } from '../../sincronizacion/cola'
import { usePuesto } from '../../stores/puesto'
import { useSesion } from '../../stores/sesion'
import { Dashboard } from './Dashboard'

describe('Dashboard / Caja de hoy (Orden 15.5)', () => {
  beforeEach(() => {
    useSesion.setState({
      autenticado: true,
      proyecto: null,
      usuario: 'rosa',
      rol: 'vendedor',
      esReal: false,
    })
    usePuesto.setState({ proyecto: null, puestoUuid: null, corto: null, nombre: null })
    useSincronizacion.setState({
      pendientes: 0,
      retenidas: [],
      rechazadas: [],
      sincronizando: false,
      sinConexion: false,
    })
  })

  afterEach(cleanup)

  it('muestra OperacionesRetenidas en Caja de hoy cuando otra persona dejó cambios en esta tablet', () => {
    useSincronizacion.setState({
      retenidas: [
        {
          id: 1,
          creadaEn: '2026-12-13T10:00:00.000Z',
          metodo: 'POST',
          ruta: '/api/inventario/traslados',
          descripcion: 'Traslado de prueba',
          estado: 'retenida',
          intentos: 0,
          autor: 'gestor1',
        },
      ],
    })

    render(<Dashboard />)
    const retenidas = document.querySelector('[data-ai-id="sincronizacion.retenidas"]')
    expect(retenidas).not.toBeNull()
    expect(screen.getByText(/Hay 1 cambio que anotó «gestor1» en esta tablet sin conexión/)).toBeDefined()
  })
})
