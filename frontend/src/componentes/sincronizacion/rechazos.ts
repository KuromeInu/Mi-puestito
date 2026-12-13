import { aCentimos, formatearCentimos } from '../../api/contrato'
import type { Operacion } from '../../sincronizacion/base-local'
import type { Pantalla } from '../../stores/navegacion'
import type { DatosACorregir } from '../../stores/corregir'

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

/**
 * ¿El servidor lo rechazó porque YA estaba hecho? (cobrada en otro equipo, ya fiada, ya
 * anotada, duplicado). Entonces repetirlo sería cobrar dos veces (Auditora O11-1): no se
 * dice «vuelve a cobrarla» ni se ofrece «Corregir». El 409 de «el total cambió» NO es esto.
 * Los rechazos guardados antes de tener `codigo` se reconocen por el texto del servidor.
 */
export function yaEstabaHecho(operacion: Operacion): boolean {
  const texto = operacion.error ?? ''
  if (operacion.codigo !== undefined && operacion.codigo !== 409) return false
  return /\bya se (?:cobró|registró|fió|anuló|usó)|\bya estaba\b|duplicad/i.test(texto)
}

const NOMBRE_MEDIO: Record<string, string> = {
  efectivo: 'efectivo',
  yape_plin: 'Yape o Plin',
  yape: 'Yape',
  plin: 'Plin',
}

/** Del detalle del servidor: «…en efectivo por S/ 23.50…» → "efectivo, S/ 23.50" */
function comoSeHizo(texto: string): string {
  const medio = /(?:en|por) (efectivo|yape_plin|yape|plin)\b/i.exec(texto)?.[1]?.toLowerCase()
  const monto = /S\/\s?\d+(?:\.\d{1,2})?/.exec(texto)?.[0]
  const partes = [medio ? NOMBRE_MEDIO[medio] : null, monto].filter(Boolean)
  return partes.length ? ` (${partes.join(', ')})` : ''
}

function explicarYaHecho(operacion: Operacion): RechazoExplicado {
  const { ruta, descripcion } = operacion
  const texto = operacion.error ?? ''
  const nada = 'No hagas nada.'
  if (/^\/api\/ventas\/[^/]+\/cobrar$/.test(ruta)) {
    const orden = sin(/^Cobrar /, descripcion)
    if (/ya se fió/i.test(texto)) return { que: `${orden} ya estaba fiada.`, hacer: nada }
    return { que: `${orden} ya estaba cobrada${comoSeHizo(texto)}.`, hacer: nada }
  }
  if (/^\/api\/ventas\/[^/]+\/fiar$/.test(ruta)) {
    return { que: `El fiado ${descripcion.replace(/^Fiar a /, 'a ')} ya estaba registrado.`, hacer: nada }
  }
  if (/^\/api\/ventas\/[^/]+\/anular_cobro$/.test(ruta)) {
    return { que: 'Ese cobro ya estaba anulado.', hacer: nada }
  }
  if (/^\/api\/ventas\/[^/]+\/items$/.test(ruta)) {
    return {
      que: `«${sin(/^(?:Volver a agregar|Agregar) /, descripcion)}» ya estaba en la orden.`,
      hacer: nada,
    }
  }
  if (ruta === '/api/ventas/abonos') {
    return { que: `El pago ${descripcion.replace(/^Abono de /, 'de ')} ya estaba anotado.`, hacer: nada }
  }
  return { que: `«${descripcion}» ya estaba hecho.`, hacer: nada }
}

export function explicarRechazo(operacion: Operacion): RechazoExplicado {
  if (yaEstabaHecho(operacion)) return explicarYaHecho(operacion)
  const { ruta, metodo, descripcion } = operacion
  const datos = cuando(operacion)
  if (/^\/api\/ventas\/[^/]+\/cobrar$/.test(ruta) && /total .*cambió/i.test(operacion.error ?? '')) {
    return {
      que: `El total de ${sin(/^Cobrar /, descripcion)} cambió antes de cobrarla, así que no se cobró.`,
      hacer: 'Revisa la orden y cóbrala con el total nuevo.',
    }
  }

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

/**
 * Adónde lleva «Corregir» y con qué datos (R4). `datos` existe solo donde la pantalla sabe
 * abrir su formulario lleno (un pago en Fiados, un producto en Ventas); en lo demás se va
 * a la pantalla y la persona lo vuelve a hacer. null: no hay pantalla donde corregirlo.
 */
export function comoCorregir(
  operacion: Operacion,
  proyecto: string,
): { pantalla: Pantalla; datos?: DatosACorregir } | null {
  if (yaEstabaHecho(operacion)) return null
  const { ruta, metodo, cuerpo = {} } = operacion
  const texto = (clave: string) => (typeof cuerpo[clave] === 'string' ? (cuerpo[clave] as string) : '')
  if (ruta === '/api/ventas/abonos' && texto('cliente_uuid')) {
    return {
      pantalla: 'fiados',
      datos: {
        tipo: 'abono',
        proyecto,
        clienteUuid: texto('cliente_uuid'),
        monto: texto('monto'),
        medio: texto('metodo_pago') === 'yape_plin' ? 'yape_plin' : 'efectivo',
      },
    }
  }
  if (/^\/api\/ventas\/[^/]+\/items$/.test(ruta) && metodo === 'POST') {
    return {
      pantalla: 'ventas',
      datos: {
        tipo: 'item',
        proyecto,
        nombre: texto('nombre_producto'),
        cantidad: texto('cantidad'),
        monto: texto('monto'),
      },
    }
  }
  if (ruta.startsWith('/api/ventas')) return { pantalla: 'ventas' }
  if (ruta.startsWith('/api/gastos')) return { pantalla: 'gastos' }
  if (ruta.startsWith('/api/compras')) return { pantalla: 'compras' }
  if (ruta.startsWith('/api/inventario')) return { pantalla: 'inventario' }
  return null
}

/** Lo que queda en Avisos del dueño al descartar un rechazo: el historial de lo que no se guardó */
export function mensajeDescarte(operacion: Operacion, quien: string | null): string {
  const { que } = explicarRechazo(operacion)
  return `Se descartó sin corregir${quien ? ` (lo descartó ${quien})` : ''}: ${que}`
}
