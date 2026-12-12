import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { VentaCable } from '../../api/contrato'
import { DetalleOrden } from './DetalleOrden'

/** Orden de práctica con un producto. */
const ORDEN: VentaCable = {
  uuid: 'orden-prueba',
  tipo: 'orden_activa',
  cliente_uuid: null,
  cliente_nombre: null,
  nombre_orden: 'Mesa 1',
  estado: 'abierta',
  monto_total: '12.00',
  metodo_pago: null,
  abierta_en: '2026-12-12T10:00:00-05:00',
  cerrada_en: null,
  puesto_uuid: null,
  items: [
    {
      uuid: 'item-1',
      nombre_producto: 'Menú del día',
      cantidad: '1',
      monto: '12.00',
      producto_uuid: null,
      cantidad_num: '1',
    },
  ],
  deuda_cliente: null,
}

describe('DetalleOrden: cobrar siempre a la vista (Orden 5, P1)', () => {
  afterEach(cleanup)

  it('los botones de cobro van en la zona fija de abajo, fuera de la rejilla de dos columnas', () => {
    render(<DetalleOrden cable={ORDEN} posicion={1} />)
    const zona = document.querySelector('[data-ai-id="ventas.orden-orden-prueba.zona-cobro"]')
    expect(zona, 'falta la zona de cobro').not.toBeNull()
    const cobrar = screen.getByRole('button', { name: 'Cobrar en efectivo' })
    expect(zona?.contains(cobrar)).toBe(true)
    // Hija directa de la orden: así se queda fija mientras se ve CUALQUIER parte de la orden
    expect(zona?.parentElement?.getAttribute('data-ai-id')).toBe('ventas.orden-orden-prueba')
  })

  it('la zona de cobro es sticky abajo y se apoya sobre la hoja del Asistente', () => {
    const css = readFileSync(join(__dirname, 'Ventas.module.css'), 'utf8')
    const regla = /\.zonaCobro\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(regla).toMatch(/position:\s*sticky/)
    expect(regla).toMatch(/bottom:\s*var\(--hueco-inferior\)/)
  })
})
