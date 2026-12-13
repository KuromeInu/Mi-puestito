import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { VentaCable } from '../../api/contrato'
import { PestanasOrdenes } from './PestanasOrdenes'

function orden(numero: number): VentaCable {
  return {
    uuid: `orden-${numero}`,
    tipo: 'orden_activa',
    cliente_uuid: null,
    cliente_nombre: null,
    nombre_orden: `Mesa ${numero}`,
    estado: 'abierta',
    monto_total: '0.00',
    metodo_pago: null,
    abierta_en: '2026-12-12T10:00:00-05:00',
    cerrada_en: null,
    puesto_uuid: null,
    estado_anulacion: null,
    items: [],
    deuda_cliente: null,
  }
}

/** jsdom no mide: se le dice cuánto mide la fila y cuánto ocupan las pestañas. */
function medir(fila: HTMLElement, { ancho, contenido, desplazado }: Record<string, number>) {
  Object.defineProperty(fila, 'clientWidth', { configurable: true, value: ancho })
  Object.defineProperty(fila, 'scrollWidth', { configurable: true, value: contenido })
  fila.scrollLeft = desplazado
  fireEvent.scroll(fila)
  fireEvent(fila, new Event('scrollend')) // el navegador avisa al terminar de desplazar
}

describe('pestañas de órdenes en una fila (Orden 5, A3)', () => {
  afterEach(cleanup)

  it('si no caben todas, dice en palabras que hay más y ofrece moverse', () => {
    render(
      <PestanasOrdenes abiertas={[1, 2, 3, 4, 5].map(orden)} seleccionada="orden-1" seleccionar={() => {}} />,
    )
    const fila = screen.getByRole('tablist', { name: 'Órdenes abiertas' })
    expect(screen.queryByText('Hay más órdenes a la derecha.')).toBeNull()

    medir(fila, { ancho: 600, contenido: 1500, desplazado: 0 })
    expect(screen.getByText('Hay más órdenes a la derecha.')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Ver más órdenes' })).toBeDefined()

    medir(fila, { ancho: 600, contenido: 1500, desplazado: 400 })
    expect(screen.getByText('Hay más órdenes a los dos lados.')).toBeDefined()

    // Al final, aunque falte medio píxel por redondeo, ya no dice «a la derecha» (Auditora 13d)
    medir(fila, { ancho: 600, contenido: 1500, desplazado: 898 })
    expect(screen.queryByText('Hay más órdenes a la derecha.')).toBeNull()
    expect(screen.getByText('Hay más órdenes a la izquierda.')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Ver las de antes' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Ver más órdenes' })).toBeNull()
  })

  it('si caben todas, no muestra el aviso', () => {
    render(<PestanasOrdenes abiertas={[orden(1)]} seleccionada="orden-1" seleccionar={() => {}} />)
    medir(screen.getByRole('tablist'), { ancho: 600, contenido: 600, desplazado: 0 })
    expect(screen.queryByText(/Hay más órdenes/)).toBeNull()
  })
})
