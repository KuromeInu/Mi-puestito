import { describe, expect, it } from 'vitest'
import type { ProductoCable, UbicacionCable } from '../../api/contrato'
import { calcularReposicionesVenta } from './reposicion'

const puestoVenta: UbicacionCable = {
  uuid: 'u-p1',
  codigo: 'MP-UB-0001',
  corto: 'P1',
  nombre: 'Puesto 1',
  nivel: 'puesto',
  padre_uuid: null,
  puesto_uuid: 'u-p1',
  vende: true,
  almacena: true,
  activa: true,
}

const puestoAlmacen: UbicacionCable = {
  uuid: 'u-p2',
  codigo: 'MP-UB-0002',
  corto: 'P2',
  nombre: 'Almacén',
  nivel: 'puesto',
  padre_uuid: null,
  puesto_uuid: 'u-p2',
  vende: false,
  almacena: true,
  activa: true,
}

const estanteAlmacen: UbicacionCable = {
  uuid: 'u-p2-e1',
  codigo: 'MP-UB-0003',
  corto: 'P2-E01',
  nombre: 'Estante 1',
  nivel: 'estante',
  padre_uuid: 'u-p2',
  puesto_uuid: 'u-p2',
  vende: false,
  almacena: true,
  activa: true,
}

const ubicaciones = [puestoVenta, puestoAlmacen, estanteAlmacen]

function crearProducto(parcial: Partial<ProductoCable>): ProductoCable {
  return {
    uuid: 'prod-1',
    nombre: 'Arroz Costeño',
    unidad: 'kg',
    precio_venta: '4.50',
    stock_actual: '12.000',
    stock_minimo: '5.000',
    codigo_barras: null,
    tiene_vencimiento: false,
    foto: null,
    costo_ultimo: null,
    vence_el: null,
    bajo_minimo: false,
    descuadre: false,
    vence_pronto: false,
    vencido: false,
    stock_por_puesto: [],
    lotes: [],
    ...parcial,
  }
}

describe('calcularReposicionesVenta', () => {
  it('detecta producto bajo mínimo en venta y muestra su posición exacta en almacén', () => {
    const producto = crearProducto({
      stock_minimo: '10.000',
      stock_por_puesto: [
        { puesto_uuid: 'u-p1', corto: 'P1', nombre: 'Puesto 1', stock: '2.000' },
        { puesto_uuid: 'u-p2', corto: 'P2', nombre: 'Almacén', stock: '15.000' },
      ],
      lotes: [
        {
          ubicacion_uuid: 'u-p2-e1',
          ubicacion_corto: 'P2-E01',
          ubicacion_nombre: 'Estante 1',
          vence_el: null,
          cantidad: '15.000',
        },
      ],
    })

    const res = calcularReposicionesVenta([producto], ubicaciones)
    expect(res).toHaveLength(1)
    expect(res[0].sugeridoOrigen.etiqueta).toBe('P2-E01 · Estante 1 (Almacén)')
    expect(res[0].cantidadSugeridaMilesimas).toBe(8000)
    expect(res[0].sinStockEnVenta).toBe(false)
  })

  it('prioriza productos agotados en el puesto de ventas aunque no tengan mínimo configurado', () => {
    const bajoMinimo = crearProducto({
      uuid: 'p-bajo',
      nombre: 'Azúcar',
      stock_minimo: '5.000',
      stock_por_puesto: [
        { puesto_uuid: 'u-p1', corto: 'P1', nombre: 'Puesto 1', stock: '2.000' },
        { puesto_uuid: 'u-p2', corto: 'P2', nombre: 'Almacén', stock: '10.000' },
      ],
    })
    const agotado = crearProducto({
      uuid: 'p-cero',
      nombre: 'Aceite',
      stock_minimo: null,
      stock_por_puesto: [{ puesto_uuid: 'u-p2', corto: 'P2', nombre: 'Almacén', stock: '6.000' }],
    })

    const res = calcularReposicionesVenta([bajoMinimo, agotado], ubicaciones)
    expect(res.map((s) => s.producto.uuid)).toEqual(['p-cero', 'p-bajo'])
    expect(res[0].sinStockEnVenta).toBe(true)
    expect(res[0].cantidadSugeridaMilesimas).toBe(6000)
    // Usa respaldo stock_por_puesto cuando no hay detalle de lotes
    expect(res[0].sugeridoOrigen.etiqueta).toBe('P2 · Almacén')
  })

  it('ordena orígenes por fecha de vencimiento más próxima (FEFO) y omite los que tienen stock suficiente', () => {
    const suficiente = crearProducto({
      uuid: 'p-ok',
      nombre: 'Sal',
      stock_minimo: '3.000',
      stock_por_puesto: [
        { puesto_uuid: 'u-p1', corto: 'P1', nombre: 'Puesto 1', stock: '8.000' },
        { puesto_uuid: 'u-p2', corto: 'P2', nombre: 'Almacén', stock: '10.000' },
      ],
    })
    const fefo = crearProducto({
      uuid: 'p-yogurt',
      nombre: 'Yogurt',
      stock_minimo: '6.000',
      stock_por_puesto: [
        { puesto_uuid: 'u-p1', corto: 'P1', nombre: 'Puesto 1', stock: '1.000' },
        { puesto_uuid: 'u-p2', corto: 'P2', nombre: 'Almacén', stock: '20.000' },
      ],
      lotes: [
        {
          ubicacion_uuid: 'u-p2',
          ubicacion_corto: 'P2',
          ubicacion_nombre: 'Almacén',
          vence_el: '2026-12-30',
          cantidad: '12.000',
        },
        {
          ubicacion_uuid: 'u-p2-e1',
          ubicacion_corto: 'P2-E01',
          ubicacion_nombre: 'Estante 1',
          vence_el: '2026-12-18',
          cantidad: '8.000',
        },
      ],
    })

    const res = calcularReposicionesVenta([suficiente, fefo], ubicaciones)
    expect(res).toHaveLength(1)
    expect(res[0].origenes.map((o) => o.corto)).toEqual(['P2-E01', 'P2'])
    expect(res[0].sugeridoOrigen.venceMasProximo).toBe('2026-12-18')
  })
})
