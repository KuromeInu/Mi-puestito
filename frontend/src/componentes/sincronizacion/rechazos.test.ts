import { describe, expect, it } from 'vitest'
import type { Operacion } from '../../sincronizacion/base-local'
import { explicarRechazo as explicar } from './rechazos'

/** Intl usa espacios finos sin corte ("S/ 2.00", "p. m."): se comparan como espacios comunes */
function explicarRechazo(operacion: Operacion) {
  const { que, hacer } = explicar(operacion)
  return { que: que.replace(/\s/g, ' '), hacer }
}

// 21:20 UTC = 4:20 p. m. en Lima
const CREADA = '2026-12-12T21:20:00.000Z'

function rechazo(parcial: Partial<Operacion>): Operacion {
  return {
    creadaEn: CREADA,
    metodo: 'POST',
    ruta: '/api/ventas/',
    descripcion: '',
    estado: 'rechazada',
    intentos: 1,
    error: 'Revisa estos datos: uuid.',
    ...parcial,
  }
}

describe('rechazos en palabras (Auditora O9-R, Orden 15.6 R3)', () => {
  it('el cobro dice qué orden, cuánto, a qué hora y qué hacer, sin jerga', () => {
    const texto = explicarRechazo(
      rechazo({
        ruta: '/api/ventas/abc/cobrar',
        descripcion: 'Cobrar Orden 1',
        cuerpo: { uuid: 'x', metodo_pago: 'efectivo', monto_esperado: '12.00' },
      }),
    )
    expect(texto.que).toBe('El cobro de Orden 1 (S/ 12.00, a las 4:20 p. m.) no llegó al sistema.')
    expect(texto.hacer).toBe('Vuelve a cobrarla.')
    expect(`${texto.que} ${texto.hacer}`).not.toMatch(/uuid|Revisa estos datos|422/i)
  })

  it('un producto agregado propone una orden nueva; un abono, volver a anotar el pago', () => {
    const item = explicarRechazo(
      rechazo({ ruta: '/api/ventas/abc/items', descripcion: 'Agregar Pan', cuerpo: { monto: '2.00' } }),
    )
    expect(item.que).toBe('«Pan» (S/ 2.00, a las 4:20 p. m.) no se agregó a la orden.')
    expect(item.hacer).toBe('Agrégalo a una orden nueva.')

    const abono = explicarRechazo(
      rechazo({ ruta: '/api/ventas/abonos', descripcion: 'Abono de Sra. Flora', cuerpo: { monto: '10.00' } }),
    )
    expect(abono.que).toBe('El pago de Sra. Flora (S/ 10.00, a las 4:20 p. m.) no se anotó.')
    expect(abono.hacer).toBe('Vuelve a anotar el pago en Fiados.')
  })

  it('lo desconocido igual dice qué fue y qué hacer; sin monto, solo la hora', () => {
    const otro = explicarRechazo(rechazo({ ruta: '/api/inventario/x', descripcion: 'Ajustar stock' }))
    expect(otro.que).toBe('«Ajustar stock» (a las 4:20 p. m.) no llegó al sistema.')
    expect(otro.hacer).toBe('Vuelve a hacerlo.')
  })
})
