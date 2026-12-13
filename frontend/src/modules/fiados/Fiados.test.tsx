import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ClienteApi from '../../api/cliente'
import type { ClienteConDeudaCable } from '../../api/contrato'
import { useNavegacion } from '../../stores/navegacion'
import { useSesion } from '../../stores/sesion'
import { useVentas } from '../ventas/almacen'
import { POR_PAGINA, type MovimientoCuentaCable } from './CuentaCliente'
import { Fiados } from './Fiados'

// El servidor de mentira: /fiados y la cuenta de cada cliente
const respuestas = new Map<string, unknown>()
const pedidas: string[] = []
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof ClienteApi>()
  return {
    ...real,
    pedir: vi.fn(async (_metodo: string, ruta: string) => {
      pedidas.push(ruta)
      const respuesta = [...respuestas].find(([prefijo]) => ruta.startsWith(prefijo))?.[1]
      if (respuesta instanceof Error) throw respuesta
      if (respuesta === undefined) throw new real.ErrorApi(404, 'No encontrado')
      return respuesta
    }),
  }
})

function cliente(uuid: string, nombre: string, deuda: string): ClienteConDeudaCable {
  return {
    uuid,
    nombre,
    telefono: null,
    limite_credito: null,
    creado_en: '2026-12-01T10:00:00-05:00',
    deuda,
    saldo_a_favor: '0.00',
  }
}

const CLIENTES = [
  cliente('c-maria', 'María Pérez', '25.00'),
  cliente('c-jose', 'José Ñañez', '8.50'),
  cliente('c-flora', 'Sra. Flora', '3.00'),
]

describe('Fiados: buscar y ver qué llevó (Orden 15.4)', () => {
  beforeEach(() => {
    respuestas.clear()
    pedidas.length = 0
    respuestas.set('/api/ventas/fiados', CLIENTES)
    useSesion.setState({ proyecto: 'demo' })
  })

  afterEach(cleanup)

  it('el buscador encuentra sin tildes ni mayúsculas y el total sigue siendo el de todos', async () => {
    render(<Fiados />)
    await screen.findByText('María Pérez')
    fireEvent.change(screen.getByLabelText('Buscar cliente'), { target: { value: 'NANEZ' } })
    expect(screen.queryByText('María Pérez')).toBeNull()
    expect(screen.getByText('José Ñañez')).toBeDefined()
    expect(screen.getByText('S/ 36.50')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Buscar cliente'), { target: { value: 'juana' } })
    expect(screen.getByText('Nadie que te deba se llama «juana».')).toBeDefined()
  })

  it('«Ver qué llevó» muestra sus fiados con lo que llevó, sus pagos y el saldo después', async () => {
    const cuenta: MovimientoCuentaCable[] = [
      {
        tipo: 'abono',
        fecha: '2026-12-11T16:20:00-05:00',
        monto: '5.00',
        items: null,
        saldo_despues: '25.00',
      },
      {
        tipo: 'fiado',
        fecha: '2026-12-10T09:00:00-05:00',
        monto: '30.00',
        items: [{ nombre_producto: 'Arroz Costeño', cantidad: '5 kg', monto: '21.00' }],
        saldo_despues: '30.00',
      },
    ]
    respuestas.set('/api/ventas/clientes/c-maria/cuenta', cuenta)
    render(<Fiados />)
    await screen.findByText('María Pérez')
    fireEvent.click(document.querySelector('[data-ai-id="fiados.cliente-c-maria.ver-cuenta"]') as HTMLElement)

    const seccion = await screen.findByRole('region', { name: 'Lo que llevó María Pérez' })
    await waitFor(() => expect(seccion.textContent).toContain('Llevó fiado'))
    expect(seccion.textContent).toContain('Pagó')
    expect(seccion.textContent).toContain('5 kg de Arroz Costeño')
    expect(seccion.textContent).toContain('Después debía')
    expect(pedidas).toContain(`/api/ventas/clientes/c-maria/cuenta?limite=${POR_PAGINA}&desde=0`)
    expect(screen.queryByRole('button', { name: 'Ver más antiguos' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Ocultar lo que llevó' })).toBeDefined()
  })

  it('si el servidor todavía no trae la cuenta, lo dice en palabras', async () => {
    render(<Fiados />)
    await screen.findByText('Sra. Flora')
    fireEvent.click(document.querySelector('[data-ai-id="fiados.cliente-c-flora.ver-cuenta"]') as HTMLElement)
    expect(await screen.findByText('Este programa todavía no puede mostrar lo que llevó.')).toBeDefined()
  })

  it('permite iniciar un Nuevo fiado desde Fiados en modal y abre la orden en Ventas', async () => {
    respuestas.set('/api/ventas/clientes', [
      {
        uuid: 'c-maria',
        nombre: 'María Pérez',
        telefono: null,
        limite_credito: null,
        creado_en: '2026-12-01',
      },
    ])
    const abrirOrden = vi.fn().mockResolvedValue('orden-fiado-1')
    useVentas.setState({ proyecto: 'demo', abrirOrden, iniciar: vi.fn().mockResolvedValue(undefined) })
    useNavegacion.getState().irA('fiados')

    render(<Fiados />)
    await screen.findByText('María Pérez')
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo fiado' }))

    const modal = await screen.findByRole('dialog', { name: 'Nuevo fiado' })
    expect(modal.getAttribute('aria-modal')).toBe('true')
    fireEvent.click(await screen.findByRole('button', { name: 'María Pérez' }))

    await waitFor(() => {
      expect(abrirOrden).toHaveBeenCalledWith({
        cliente: expect.objectContaining({ uuid: 'c-maria', nombre: 'María Pérez' }),
      })
      expect(useNavegacion.getState().pantalla).toBe('ventas')
    })
  })
})
