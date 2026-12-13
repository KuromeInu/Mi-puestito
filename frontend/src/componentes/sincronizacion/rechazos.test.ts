import { describe, expect, it } from 'vitest'
import type { Operacion } from '../../sincronizacion/base-local'
import { comoCorregir, explicarRechazo as explicar } from './rechazos'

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

describe('409 de algo ya hecho: no se repite (Auditora O11-1, captura o11-01)', () => {
  const yaHecho = (parcial: Partial<Operacion>) => rechazo({ codigo: 409, ...parcial })

  it('cobro ya cobrado en otro equipo: dice cómo se cobró y que no hay que hacer nada', () => {
    const op = yaHecho({
      ruta: '/api/ventas/v2/cobrar',
      descripcion: 'Cobrar Orden 2',
      cuerpo: { monto_esperado: '23.50' },
      error: 'Esta orden ya se cobró en efectivo por S/ 23.50 a las 23:22. No se puede cobrar otra vez.',
    })
    expect(explicarRechazo(op)).toEqual({
      que: 'Orden 2 ya estaba cobrada (efectivo, S/ 23.50).',
      hacer: 'No hagas nada.',
    })
    expect(comoCorregir(op, 'demo')).toBeNull()
  })

  it.each([
    [
      '/api/ventas/v2/cobrar',
      'Cobrar Orden 2',
      'Esta venta ya se fió. Para cobrarla, registra un abono del cliente.',
      'Orden 2 ya estaba fiada.',
    ],
    [
      '/api/ventas/v2/fiar',
      'Fiar a Sra. Flora',
      'Ese código de venta ya se usó para otra venta.',
      'El fiado a Sra. Flora ya estaba registrado.',
    ],
    [
      '/api/ventas/v2/anular_cobro',
      'Deshacer cobro',
      'Ese cobro ya se anuló.',
      'Ese cobro ya estaba anulado.',
    ],
    [
      '/api/ventas/v2/items',
      'Agregar Pan',
      'Ese código de producto ya se usó en otra venta.',
      '«Pan» ya estaba en la orden.',
    ],
    [
      '/api/ventas/abonos',
      'Abono de Sra. Flora',
      'Ese pago ya se registró (duplicado).',
      'El pago de Sra. Flora ya estaba anotado.',
    ],
  ])('%s con 409 ya hecho → «No hagas nada» y sin «Corregir»', (ruta, descripcion, error, que) => {
    const op = yaHecho({ ruta, descripcion, error, cuerpo: { monto: '2.00', cliente_uuid: 'c-1' } })
    expect(explicarRechazo(op)).toEqual({ que, hacer: 'No hagas nada.' })
    expect(comoCorregir(op, 'demo')).toBeNull()
  })

  it('el 409 de «el total cambió» sí pide volver a cobrar, con el total nuevo', () => {
    const op = yaHecho({
      ruta: '/api/ventas/v2/cobrar',
      descripcion: 'Cobrar Orden 2',
      error: 'El total de esta orden cambió: ahora es S/ 25.00, no S/ 23.50.',
    })
    expect(explicarRechazo(op).hacer).toBe('Revisa la orden y cóbrala con el total nuevo.')
  })

  it('un rechazo guardado sin código se reconoce por el texto; un 422 nunca es «ya hecho»', () => {
    const viejo = rechazo({
      ruta: '/api/ventas/v2/cobrar',
      descripcion: 'Cobrar Orden 2',
      error: 'Esta orden ya se cobró en yape_plin por S/ 10.00 a las 10:00.',
    })
    expect(explicarRechazo(viejo).que).toBe('Orden 2 ya estaba cobrada (Yape o Plin, S/ 10.00).')
    const otro = rechazo({
      codigo: 422,
      ruta: '/api/ventas/v2/cobrar',
      descripcion: 'Cobrar Orden 2',
      error: 'ya se cobró',
    })
    expect(explicarRechazo(otro).hacer).toBe('Vuelve a cobrarla.')
  })
})
