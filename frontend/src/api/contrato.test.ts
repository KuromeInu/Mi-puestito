import { describe, expect, it } from 'vitest'
import {
  CAMPOS_DEL_CONTRATO,
  aCentimos,
  aSoles,
  formatearCentimos,
  leerMovimientoCuenta,
  leerMontoEscrito,
  leerResumen,
  type MovimientoCuentaCable,
  type ResumenDashboardCable,
} from './contrato'
import openapi from './openapi.json'

describe('dinero en céntimos (ADR-033)', () => {
  it.each([
    ['485.50', 48550],
    ['0', 0],
    ['0.00', 0],
    ['12', 1200],
    ['12.5', 1250],
    ['-3.00', -300],
    ['132.50', 13250],
  ])('%s → %i céntimos', (texto, centimos) => {
    expect(aCentimos(texto)).toBe(centimos)
  })

  it('no adivina montos inválidos', () => {
    expect(() => aCentimos('1.234')).toThrow()
    expect(() => aCentimos('abc')).toThrow()
  })

  it('ida y vuelta exacta', () => {
    for (const centimos of [0, 1, 5, 99, 100, 48550, -300]) {
      expect(aCentimos(aSoles(centimos))).toBe(centimos)
    }
  })

  it('sumar céntimos es exacto donde los floats fallan', () => {
    const suma = ['0.10', '0.20'].map(aCentimos).reduce((a, b) => a + b, 0)
    expect(aSoles(suma)).toBe('0.30')
  })

  it('lee lo que escribe o dicta el operador (soles, punto, coma, espacios) y rechaza formas inválidas', () => {
    expect(leerMontoEscrito('12')).toBe(1200)
    expect(leerMontoEscrito('12.5')).toBe(1250)
    expect(leerMontoEscrito('12,50')).toBe(1250)
    expect(leerMontoEscrito(' 7.5 ')).toBe(750)
    expect(leerMontoEscrito('0')).toBe(0)
    expect(leerMontoEscrito('S/ 12')).toBe(1200)
    expect(leerMontoEscrito('S/12.50')).toBe(1250)
    expect(leerMontoEscrito('s/ 12,50')).toBe(1250)
    expect(leerMontoEscrito('S/. 8')).toBe(800)
    expect(leerMontoEscrito('S / 9 . 50')).toBe(950)
    expect(leerMontoEscrito('12 soles')).toBe(1200)
    expect(leerMontoEscrito('12.50 soles')).toBe(1250)
    expect(leerMontoEscrito('1 sol')).toBe(100)
    expect(leerMontoEscrito('  S/  15 , 00  soles ')).toBe(1500)

    expect(leerMontoEscrito('')).toBeNull()
    expect(leerMontoEscrito('   ')).toBeNull()
    expect(leerMontoEscrito('S/')).toBeNull()
    expect(leerMontoEscrito('soles')).toBeNull()
    expect(leerMontoEscrito('-5')).toBeNull()
    expect(leerMontoEscrito('S/ -5')).toBeNull()
    expect(leerMontoEscrito('3.999')).toBeNull()
    expect(leerMontoEscrito('12 50')).toBeNull()
    expect(leerMontoEscrito('medio kilo')).toBeNull()
    expect(leerMontoEscrito('abc')).toBeNull()
  })

  it('formatea en soles peruanos', () => {
    expect(formatearCentimos(48550)).toMatch(/S\/\s?485\.50/)
  })
})

interface EsquemaOpenAPI {
  properties: string[]
  required: string[]
}

describe('contrato con el backend', () => {
  // openapi.json es el mapa plano exportado por backend/exportar_openapi.py:
  // cada clave es un esquema y `properties` ya viene ordenada.
  const esquemas = openapi as Record<string, EsquemaOpenAPI>

  it.each(Object.entries(CAMPOS_DEL_CONTRATO))(
    '%s tiene exactamente los campos del API real',
    (nombre, campos) => {
      const esquema = esquemas[nombre]
      expect(esquema, `openapi.json no tiene el esquema ${nombre}`).toBeDefined()
      expect([...campos].sort()).toEqual([...(esquema?.properties ?? [])].sort())
    },
  )

  it('convierte el resumen de caja', () => {
    const cable: ResumenDashboardCable = {
      ventas_hoy: '485.50',
      ventas_cerradas: 12,
      proyeccion_manana: '320.00',
      motivo_proyeccion: 'Llega pedido de Distribuidora Norte',
      ordenes_activas: [
        { uuid: 'u', nombre: 'Sra. Flora', tipo: 'fiado', monto: '12.00', deuda_cliente: '45.00' },
      ],
      fiados_por_cobrar: '132.50',
      clientes_con_fiado: 4,
      ventas_rapidas_pendientes: 3,
      pedidos_por_llegar: [{ uuid: 'p1', proveedor: 'Norte', fecha_estimada: '2026-09-29', monto: '320.00' }],
      productos_por_vencer: 0,
      pendientes_inventariar: 0,
      secciones_no_disponibles: [],
    }
    const resumen = leerResumen(cable)
    expect(resumen.ventasHoy).toBe(48550)
    expect(resumen.ordenesActivas[0]).toMatchObject({ deudaCliente: 4500, monto: 1200 })
    // La fecha de llegada es el día peruano, no se corre por zona horaria
    expect(resumen.pedidosPorLlegar[0].fechaEstimada.toISOString().slice(0, 10)).toBe('2026-09-29')
  })

  it('convierte un movimiento de la cuenta: monto sin signo y saldo con signo', () => {
    const fiado: MovimientoCuentaCable = {
      tipo: 'fiado',
      fecha: '2026-12-10T09:00:00-05:00',
      monto: '30.00',
      items: [{ nombre_producto: 'Arroz Costeño', cantidad: '5 kg', monto: '21.00' }],
      saldo_despues: '30.00',
    }
    expect(leerMovimientoCuenta(fiado)).toEqual({
      tipo: 'fiado',
      fecha: '2026-12-10T09:00:00-05:00',
      monto: 3000,
      items: [{ nombreProducto: 'Arroz Costeño', cantidad: '5 kg', monto: 2100 }],
      saldoDespues: 3000,
    })

    // Saldo a favor: el saldo_despues negativo entra como céntimos negativos
    const abono: MovimientoCuentaCable = {
      tipo: 'abono',
      fecha: '2026-12-09T08:00:00-05:00',
      monto: '3.00',
      items: null,
      saldo_despues: '-3.00',
    }
    expect(leerMovimientoCuenta(abono)).toEqual({
      tipo: 'abono',
      fecha: '2026-12-09T08:00:00-05:00',
      monto: 300,
      items: null,
      saldoDespues: -300,
    })
  })
})
