import { aCentimos, formatearCentimos } from '../../api/contrato'
import type { Operacion } from '../../sincronizacion/base-local'

/**
 * Un rechazo del servidor explicado para la vendedora (Auditora O9-R, Orden 15.6 R3):
 * QUÉ no llegó al sistema (con su monto y su hora) y QUÉ hacer, sin jerga
 * ("uuid", "422", "Revisa estos datos"). Lo que dijo el servidor queda aparte, como detalle.
 * Función pura: depende solo de la operación guardada en la cola.
 */
export interface RechazoExplicado {
  /** "El cobro de Orden 1 (S/ 12.00, a las 4:20 p. m.) no llegó al sistema." */
  que: string
  /** "Vuelve a cobrarla." */
  hacer: string
}

const formatoHora = new Intl.DateTimeFormat('es-PE', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/Lima',
})

/** "a las 4:20 p. m." (hora de Lima, aunque la tablet tenga otra zona) */
export function aLaHora(iso: string): string {
  const fecha = new Date(iso)
  return Number.isNaN(fecha.getTime()) ? '' : `a las ${formatoHora.format(fecha)}`
}

/** El monto de la operación en soles, si lo trae ("S/ 2.00") */
function montoDe(operacion: Operacion): string | null {
  const cuerpo = operacion.cuerpo ?? {}
  const texto = cuerpo.monto ?? cuerpo.monto_esperado
  if (typeof texto !== 'string') return null
  try {
    return formatearCentimos(aCentimos(texto))
  } catch {
    return null
  }
}

/** "(S/ 2.00, a las 4:20 p. m.)": lo que ayuda a reconocer cuál fue */
function cuando(operacion: Operacion): string {
  const partes = [montoDe(operacion), aLaHora(operacion.creadaEn)].filter(Boolean)
  return partes.length ? ` (${partes.join(', ')})` : ''
}

/** Quita el verbo con que se anotó: "Cobrar Orden 1" → "Orden 1" */
function sin(prefijo: RegExp, descripcion: string): string {
  return descripcion.replace(prefijo, '').trim() || 'la orden'
}

export function explicarRechazo(operacion: Operacion): RechazoExplicado {
  const { ruta, metodo, descripcion } = operacion
  const datos = cuando(operacion)

  if (/^\/api\/ventas\/[^/]+\/cobrar$/.test(ruta)) {
    return {
      que: `El cobro de ${sin(/^Cobrar /, descripcion)}${datos} no llegó al sistema.`,
      hacer: 'Vuelve a cobrarla.',
    }
  }
  if (/^\/api\/ventas\/[^/]+\/fiar$/.test(ruta)) {
    return {
      que: `El fiado ${descripcion.replace(/^Fiar a /, 'a ')}${datos} no llegó al sistema.`,
      hacer: 'Vuelve a fiar esa orden.',
    }
  }
  if (/^\/api\/ventas\/[^/]+\/items$/.test(ruta) && metodo === 'POST') {
    return {
      que: `«${sin(/^(?:Volver a agregar|Agregar) /, descripcion)}»${datos} no se agregó a la orden.`,
      hacer: 'Agrégalo a una orden nueva.',
    }
  }
  if (ruta === '/api/ventas/abonos') {
    return {
      que: `El pago ${descripcion.replace(/^Abono de /, 'de ')}${datos} no se anotó.`,
      hacer: 'Vuelve a anotar el pago en Fiados.',
    }
  }
  if (ruta === '/api/ventas/' && metodo === 'POST') {
    return {
      que: `La orden «${sin(/^Abrir /, descripcion)}»${datos} no llegó al sistema.`,
      hacer: 'Ábrela de nuevo en Ventas.',
    }
  }
  if (ruta.startsWith('/api/gastos')) {
    return { que: `«${descripcion}»${datos} no se anotó.`, hacer: 'Vuelve a anotarlo en Gastos.' }
  }
  return { que: `«${descripcion}»${datos} no llegó al sistema.`, hacer: 'Vuelve a hacerlo.' }
}
