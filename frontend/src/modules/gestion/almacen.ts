import { create } from 'zustand'
import { SinConexion, pedir } from '../../api/cliente'
import type { TrasladoCable, UbicacionCable } from '../../api/contrato'
import { baseDe } from '../../sincronizacion/base-local'
import { alAplicarOperacion, encolar } from '../../sincronizacion/cola'
import { aCantidad } from '../inventario/almacen'

/**
 * Zona Gestionar (ADR-066): puestos y estantes (ADR-060) y traslados (D-57).
 *
 * - Crear un puesto o un estante necesita red: el código del QR lo asigna el servidor
 *   y no puede repetirse.
 * - Un traslado SÍ funciona sin red: va a la cola, como una venta. El total del negocio
 *   no cambia, solo dónde está la mercadería.
 */

interface ItemTraslado {
  productoUuid: string
  milesimas: number
}

interface EstadoGestion {
  proyecto: string | null
  ubicaciones: UbicacionCable[]
  traslados: TrasladoCable[]
  /** Lo que el servidor advirtió del último traslado ("en P1 quedó -2 de arroz: cuenta") */
  avisosDelTraslado: string[]
  desdeDispositivo: boolean
  iniciar: (proyecto: string) => Promise<void>
  cargarUbicaciones: () => Promise<void>
  cargarTraslados: () => Promise<void>
  crearUbicacion: (datos: {
    nivel: 'puesto' | 'estante'
    nombre: string
    padreUuid?: string
    vende?: boolean
    almacena?: boolean
  }) => Promise<UbicacionCable>
  editarUbicacion: (
    uuid: string,
    cambios: { nombre?: string; vende?: boolean; almacena?: boolean; activa?: boolean },
  ) => Promise<void>
  trasladar: (datos: {
    origenUuid: string
    destinoUuid: string
    items: ItemTraslado[]
    nota?: string
    descripcion: string
  }) => Promise<void>
}

export const useGestion = create<EstadoGestion>()((set, get) => {
  let dejarDeEscuchar: (() => void) | null = null

  function reemplazar(ubicacion: UbicacionCable) {
    const resto = get().ubicaciones.filter((u) => u.uuid !== ubicacion.uuid)
    const ubicaciones = [...resto, ubicacion].sort((a, b) => a.codigo.localeCompare(b.codigo))
    set({ ubicaciones })
    const { proyecto } = get()
    if (proyecto) void baseDe(proyecto).ubicaciones.put(ubicacion)
  }

  return {
    proyecto: null,
    ubicaciones: [],
    traslados: [],
    avisosDelTraslado: [],
    desdeDispositivo: false,

    iniciar: async (proyecto) => {
      if (get().proyecto !== proyecto) {
        set({ proyecto, ubicaciones: [], traslados: [], avisosDelTraslado: [] })
        dejarDeEscuchar?.()
        // Cuando el traslado llega al servidor (al momento o al volver la red): su advertencia y la lista
        dejarDeEscuchar = alAplicarOperacion((operacion, respuesta) => {
          if (operacion.ruta !== '/api/inventario/traslados') return
          set({ avisosDelTraslado: (respuesta as Partial<TrasladoCable> | undefined)?.avisos ?? [] })
          void get().cargarTraslados()
        })
      }
      await get().cargarUbicaciones()
    },

    cargarUbicaciones: async () => {
      const { proyecto } = get()
      if (!proyecto) return
      const base = baseDe(proyecto)
      try {
        const ubicaciones = await pedir<UbicacionCable[]>(
          'GET',
          '/api/inventario/ubicaciones?incluir_inactivas=true',
        )
        set({ ubicaciones, desdeDispositivo: false })
        await base.transaction('rw', base.ubicaciones, async () => {
          await base.ubicaciones.clear()
          await base.ubicaciones.bulkPut(ubicaciones)
        })
      } catch (error) {
        if (!(error instanceof SinConexion)) throw error
        set({ ubicaciones: await base.ubicaciones.orderBy('uuid').toArray(), desdeDispositivo: true })
      }
    },

    cargarTraslados: async () => {
      try {
        set({ traslados: await pedir<TrasladoCable[]>('GET', '/api/inventario/traslados?limite=30') })
      } catch (error) {
        if (!(error instanceof SinConexion)) throw error
      }
    },

    crearUbicacion: async ({ nivel, nombre, padreUuid, vende = false, almacena = true }) => {
      const creada = await pedir<UbicacionCable>('POST', '/api/inventario/ubicaciones', {
        uuid: crypto.randomUUID(),
        nivel,
        nombre,
        padre_uuid: padreUuid ?? null,
        vende,
        almacena,
      })
      reemplazar(creada)
      return creada
    },

    editarUbicacion: async (uuid, cambios) => {
      reemplazar(await pedir<UbicacionCable>('PATCH', `/api/inventario/ubicaciones/${uuid}`, cambios))
      // Los estantes heredan "vende" de su puesto: se releen todos
      if (cambios.vende !== undefined) await get().cargarUbicaciones()
    },

    trasladar: async ({ origenUuid, destinoUuid, items, nota, descripcion }) => {
      const { proyecto } = get()
      if (!proyecto) throw new Error('Sin proyecto activo')
      await encolar(proyecto, {
        metodo: 'POST',
        ruta: '/api/inventario/traslados',
        descripcion,
        cuerpo: {
          uuid: crypto.randomUUID(),
          origen_uuid: origenUuid,
          destino_uuid: destinoUuid,
          items: items.map((item) => ({
            uuid: crypto.randomUUID(),
            producto_uuid: item.productoUuid,
            cantidad: aCantidad(item.milesimas),
          })),
          nota: nota || null,
        },
      })
    },
  }
})

/** Puestos activos, en orden de código */
export function puestosActivos(ubicaciones: UbicacionCable[]): UbicacionCable[] {
  return ubicaciones.filter((u) => u.nivel === 'puesto' && u.activa)
}

/** Cómo se nombra un lugar en una lista: "P1 · Puesto 1" o "P1-E02 · Arroces (Puesto 1)" */
export function nombreDeLugar(ubicacion: UbicacionCable, todas: UbicacionCable[]): string {
  if (ubicacion.nivel === 'puesto') return `${ubicacion.corto} · ${ubicacion.nombre}`
  const puesto = todas.find((u) => u.uuid === ubicacion.puesto_uuid)
  return `${ubicacion.corto} · ${ubicacion.nombre}${puesto ? ` (${puesto.nombre})` : ''}`
}
