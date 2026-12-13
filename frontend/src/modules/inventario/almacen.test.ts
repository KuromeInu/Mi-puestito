import { describe, expect, it } from 'vitest'
import type { ProductoCable } from '../../api/contrato'
import {
  aCantidad,
  aMilesimas,
  conEstado,
  formatearCantidad,
  leerCantidadEscrita,
  montoPorCantidad,
  stockEnPuesto,
} from './almacen'

describe('cantidades en milésimas', () => {
  it.each([
    ['5.000', 5000],
    ['5', 5000],
    ['0.250', 250],
    ['-2.500', -2500],
  ])('%s → %i', (texto, milesimas) => {
    expect(aMilesimas(texto)).toBe(milesimas)
  })

  it('ida y vuelta sin decimales sobrantes', () => {
    expect(aCantidad(5000)).toBe('5')
    expect(aCantidad(5250)).toBe('5.25')
    expect(aCantidad(-2500)).toBe('-2.5')
    expect(aCantidad(1)).toBe('0.001')
  })

  it('lee números, fracciones habladas y unidades, y rechaza formas inválidas', () => {
    expect(leerCantidadEscrita('1,5')).toBe(1500)
    expect(leerCantidadEscrita(' 12 ')).toBe(12000)
    expect(leerCantidadEscrita('0')).toBe(0)
    expect(leerCantidadEscrita('0.250')).toBe(250)
    expect(leerCantidadEscrita('2 kg')).toBe(2000)
    expect(leerCantidadEscrita('1,5 kilos')).toBe(1500)
    expect(leerCantidadEscrita('3 litros')).toBe(3000)
    expect(leerCantidadEscrita('2 . 5')).toBe(2500)

    expect(leerCantidadEscrita('medio')).toBe(500)
    expect(leerCantidadEscrita('  MEDIO   kilo ')).toBe(500)
    expect(leerCantidadEscrita('medio kg')).toBe(500)
    expect(leerCantidadEscrita('medio litro')).toBe(500)
    expect(leerCantidadEscrita('un cuarto')).toBe(250)
    expect(leerCantidadEscrita('cuarto de kilo')).toBe(250)
    expect(leerCantidadEscrita('un cuarto de kilo')).toBe(250)
    expect(leerCantidadEscrita('tres cuartos')).toBe(750)
    expect(leerCantidadEscrita('tres cuartos de litro')).toBe(750)
    expect(leerCantidadEscrita('1/2')).toBe(500)
    expect(leerCantidadEscrita(' 1 / 2 ')).toBe(500)
    expect(leerCantidadEscrita('1/2 kilo')).toBe(500)
    expect(leerCantidadEscrita('1/4')).toBe(250)
    expect(leerCantidadEscrita('3/4')).toBe(750)
    expect(leerCantidadEscrita('1 1/2')).toBe(1500)
    expect(leerCantidadEscrita('kilo y medio')).toBe(1500)
    expect(leerCantidadEscrita('2 kilos y medio')).toBe(2500)

    expect(leerCantidadEscrita('')).toBeNull()
    expect(leerCantidadEscrita('   ')).toBeNull()
    expect(leerCantidadEscrita('-1')).toBeNull()
    expect(leerCantidadEscrita('-1/2')).toBeNull()
    expect(leerCantidadEscrita('1.2345')).toBeNull()
    expect(leerCantidadEscrita('dos')).toBeNull()
    expect(leerCantidadEscrita('kilo')).toBeNull()
    expect(leerCantidadEscrita('y medio')).toBeNull()
    expect(leerCantidadEscrita('1/3')).toBeNull()
    expect(leerCantidadEscrita('1/0')).toBeNull()
    expect(leerCantidadEscrita('1 2')).toBeNull()
    expect(leerCantidadEscrita('S/ 12')).toBeNull()
    expect(leerCantidadEscrita('12 soles')).toBeNull()
  })

  it('muestra la unidad en palabras', () => {
    expect(formatearCantidad(1000, 'unidad')).toBe('1 unidad')
    expect(formatearCantidad(12000, 'unidad')).toBe('12 unidades')
    expect(formatearCantidad(2500, 'kg')).toBe('2.5 kg')
    expect(formatearCantidad(1000, 'litro')).toBe('1 litro')
  })
})

describe('estado del producto, igual que el backend', () => {
  const base: ProductoCable = {
    uuid: 'p',
    nombre: 'Arroz',
    unidad: 'kg',
    precio_venta: null,
    stock_actual: '5.000',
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
  }

  const diaLima = (desdeHoy: number) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(
      new Date(Date.now() + desdeHoy * 86_400_000),
    )

  it('avisa lo que vence en una semana o ya venció, solo si queda stock (D-22)', () => {
    expect(conEstado({ ...base, vence_el: diaLima(3) })).toMatchObject({ vence_pronto: true, vencido: false })
    expect(conEstado({ ...base, vence_el: diaLima(-1) })).toMatchObject({ vence_pronto: true, vencido: true })
    expect(conEstado({ ...base, vence_el: diaLima(30) })).toMatchObject({
      vence_pronto: false,
      vencido: false,
    })
    expect(conEstado({ ...base, stock_actual: '0.000', vence_el: diaLima(-1) })).toMatchObject({
      vence_pronto: false,
      vencido: false,
    })
  })

  it('en el mínimo ya es "queda poco"', () => {
    expect(conEstado(base).bajo_minimo).toBe(true)
    expect(conEstado({ ...base, stock_actual: '5.001' }).bajo_minimo).toBe(false)
  })

  it('stock negativo es descuadre; sin mínimo no avisa poco', () => {
    const negativo = conEstado({ ...base, stock_actual: '-1.000', stock_minimo: null })
    expect(negativo.descuadre).toBe(true)
    expect(negativo.bajo_minimo).toBe(false)
  })
})

describe('monto sugerido al vender por cantidad', () => {
  it('precio por kilo × peso, redondeado al céntimo', () => {
    expect(montoPorCantidad(380, 2500)).toBe(950) // 2.5 kg a S/ 3.80 = S/ 9.50
    expect(montoPorCantidad(450, 333)).toBe(150) // 0.333 kg a S/ 4.50 = S/ 1.4985 → S/ 1.50
    expect(montoPorCantidad(250, 3000)).toBe(750) // 3 unidades a S/ 2.50
  })
})

describe('stock por puesto (ADR-060)', () => {
  const producto = {
    stock_actual: '10.000',
    stock_por_puesto: [
      { puesto_uuid: 'p1', corto: 'P1', nombre: 'Puesto 1', stock: '6.000' },
      { puesto_uuid: 'p2', corto: 'P2', nombre: 'Puesto 2', stock: '4.000' },
    ],
  } as ProductoCable

  it('dice cuánto hay en el puesto del celular', () => {
    expect(stockEnPuesto(producto, 'p2')).toBe(4000)
    expect(stockEnPuesto(producto, 'p3')).toBe(0)
  })

  it('sin puesto elegido es el total, como antes de los puestos', () => {
    expect(stockEnPuesto(producto, null)).toBe(10000)
    expect(stockEnPuesto({ ...producto, stock_por_puesto: [] }, 'p1')).toBe(10000)
  })
})
