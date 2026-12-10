import { create } from 'zustand'
import { ErrorApi, SinConexion, pedir } from '../../api/cliente'
import type { EstadoPerifericosCable, ImpresionCable, PesoCable } from '../../api/contrato'

/**
 * Balanza e impresoras conectadas al servidor del puesto (ADR-057, ADR-062).
 *
 * Todo es opcional: sin equipo, o si no responde, el botón no aparece o dice qué pasó, y la
 * venta sigue (el peso se escribe a mano). No va por la cola: imprimir un ticket una hora
 * después no sirve. Funciona en la red del puesto, sin internet.
 */

interface EstadoPerifericos {
  estado: EstadoPerifericosCable | null
  cargarEstado: () => Promise<void>
  /** Kilos con punto ("1.250") o un error en palabras */
  leerPeso: () => Promise<PesoCable>
  imprimirTicket: (ventaUuid: string) => Promise<string>
  imprimirEtiquetas: (ubicaciones: string[], copias?: number) => Promise<string>
}

/** El servidor explica qué pasó ("La balanza no respondió…"); sin red, lo decimos nosotros */
function enPalabras(error: unknown): Error {
  if (error instanceof SinConexion) return new Error('No hay conexión con el equipo del puesto.')
  if (error instanceof ErrorApi) return new Error(error.detalle)
  return error instanceof Error ? error : new Error('No se pudo usar el equipo.')
}

export const usePerifericos = create<EstadoPerifericos>()((set) => ({
  estado: null,

  cargarEstado: async () => {
    try {
      set({ estado: await pedir<EstadoPerifericosCable>('GET', '/api/perifericos/estado') })
    } catch {
      // Sin red o sin el módulo: no se muestran los botones de los equipos
      set({ estado: null })
    }
  },

  leerPeso: async () => {
    try {
      return await pedir<PesoCable>('GET', '/api/perifericos/balanza/peso')
    } catch (error) {
      throw enPalabras(error)
    }
  },

  imprimirTicket: async (ventaUuid) => {
    try {
      return (await pedir<ImpresionCable>('POST', `/api/perifericos/tickets/${ventaUuid}`)).mensaje
    } catch (error) {
      throw enPalabras(error)
    }
  },

  imprimirEtiquetas: async (ubicaciones, copias = 1) => {
    try {
      return (await pedir<ImpresionCable>('POST', '/api/perifericos/etiquetas', { ubicaciones, copias }))
        .mensaje
    } catch (error) {
      throw enPalabras(error)
    }
  },
}))

/** "1.250" → "1.25" para el campo de cantidad (en kg) */
export function kilosParaEscribir(kilos: string): string {
  return String(Number(kilos))
}
