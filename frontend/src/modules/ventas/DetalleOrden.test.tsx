import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VentaCable } from '../../api/contrato'
import { Pantalla } from '../../ui/Pantalla'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { useSesion } from '../../stores/sesion'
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
  estado_anulacion: null,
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
  afterEach(() => {
    cleanup()
    useBorradorAsistente.getState().descartar()
  })

  it('la zona de cobro es hija directa de la pantalla (fija desde que se entra) y trae el total', () => {
    render(
      <Pantalla ancho="amplio" aiId="ventas">
        <DetalleOrden cable={ORDEN} posicion={1} />
      </Pantalla>,
    )
    const zona = screen.getByRole('region', { name: 'Cobrar Mesa 1' })
    expect(zona.getAttribute('data-ai-id')).toBe('ventas.orden-orden-prueba.zona-cobro')
    // Hija de la Pantalla, no de la orden: así el sticky vale para toda la pantalla
    expect(zona.parentElement?.getAttribute('data-ai-id')).toBe('ventas')
    // De quién es el total, junto a él: la pestaña puede quedar tapada con letra grande (O10-1b)
    const total = zona.querySelector('[data-ai-id="ventas.orden-orden-prueba.total-cobro"]')
    expect(total?.textContent).toContain('Cobrar a Mesa 1')
    expect(total?.textContent).toContain('12.00')
    // «Cobrar en efectivo» es lo último: si falta alto, lo que se corta es lo de arriba
    const botones = [...zona.querySelectorAll('button')].map((boton) => boton.textContent)
    expect(botones.at(-1)).toBe('Cobrar en efectivo')
  })

  it('con la orden del Asistente arriba sin guardar, no se puede cobrar OTRA orden (Auditora o6-01)', () => {
    useSesion.setState({ proyecto: 'demo' })
    useBorradorAsistente.getState().poner('demo', [], 'Señora Martha')
    render(<DetalleOrden cable={ORDEN} posicion={1} />)
    expect(screen.queryByRole('button', { name: 'Cobrar en efectivo' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cobrar con Yape o Plin' })).toBeNull()
    expect(screen.getByText(/primero guarda o descarta la orden que llenó el Asistente/)).toBeDefined()
  })

  it('un borrador de OTRO negocio no bloquea el cobro', () => {
    useSesion.setState({ proyecto: 'demo' })
    useBorradorAsistente.getState().poner('otro', [], null)
    render(<DetalleOrden cable={ORDEN} posicion={1} />)
    expect(screen.getByRole('button', { name: 'Cobrar en efectivo' })).toBeDefined()
  })

  it('la zona de cobro es sticky abajo y se apoya sobre la hoja del Asistente', () => {
    const css = readFileSync(join(__dirname, 'Ventas.module.css'), 'utf8')
    const regla = /\.zonaCobro\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(regla).toMatch(/position:\s*sticky/)
    expect(regla).toMatch(/bottom:\s*var\(--hueco-inferior\)/)
  })

  it('en el teléfono la zona se achica y con letra Muy grande o Extra grande deja de ser fija (O10-1b)', () => {
    const css = readFileSync(join(__dirname, 'Ventas.module.css'), 'utf8')
    const telefono = css.slice(css.lastIndexOf('@container pantalla (max-width: 28rem)'))
    expect(telefono).toMatch(/\.otrosCobros\s*\{[^}]*flex-wrap:\s*wrap/)
    for (const letra of ['muygrande', 'extragrande']) {
      expect(telefono).toContain(`:global(html[data-letra='${letra}']) .zonaCobro`)
    }
    expect(telefono).toMatch(/\.zonaCobro\s*\{\s*position:\s*static/)
  })

  it('con la zona no fija (Muy grande / Extra grande en el teléfono) hay un atajo de un toque al cobro (O11-2)', () => {
    const bajar = vi.fn()
    Element.prototype.scrollIntoView = bajar
    render(<DetalleOrden cable={ORDEN} posicion={1} />)
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar S\/\s12\.00 a Mesa 1$/ }))
    expect(bajar).toHaveBeenCalled()

    const css = readFileSync(join(__dirname, 'Ventas.module.css'), 'utf8')
    const telefono = css.slice(css.lastIndexOf('@container pantalla (max-width: 28rem)'))
    for (const letra of ['muygrande', 'extragrande']) {
      expect(telefono).toContain(`:global(html[data-letra='${letra}']) .atajoCobro`)
    }
    expect(telefono).toMatch(/\.atajoCobro\s*\{\s*display:\s*block;\s*position:\s*sticky/)
    expect(/\.atajoCobro\s*\{\s*display:\s*none/.test(css)).toBe(true)
  })
})
