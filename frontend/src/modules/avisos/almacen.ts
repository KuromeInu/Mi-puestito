import { create } from 'zustand'
import { SinConexion, pedir } from '../../api/cliente'
import type { AvisoCable } from '../../api/contrato'
import { baseDe } from '../../sincronizacion/base-local'
import { encolar } from '../../sincronizacion/cola'
import { useSesion } from '../../stores/sesion'
import { usePuesto } from '../../stores/puesto'

/**
 * Avisos (D-66, ADR-061). El servidor decide quién ve cada aviso según su rol: una pérdida
 * solo le llega al dueño; un traslado, a todos. Aquí se consulta cada cierto tiempo (en la
 * red local no hace falta internet). "Avisar al dueño" va a la cola: funciona sin red.
 */

interface EstadoAvisos {
  proyecto: string | null
  /** De quién son los avisos en memoria: al cambiar de persona se vacían */
  usuario: string | null
  avisos: AvisoCable[]
  sinLeer: number
  desdeDispositivo: boolean
  iniciar: (proyecto: string) => Promise<void>
  cargar: () => Promise<void>
  contarSinLeer: () => Promise<void>
  marcarLeido: (uuid: string) => Promise<void>
  avisarAlDueno: (mensaje: string) => Promise<void>
}

export const useAvisos = create<EstadoAvisos>()((set, get) => ({
  proyecto: null,
  usuario: null,
  avisos: [],
  sinLeer: 0,
  desdeDispositivo: false,

  iniciar: async (proyecto) => {
    const usuario = useSesion.getState().usuario
    if (get().proyecto !== proyecto || get().usuario !== usuario)
      set({ proyecto, usuario, avisos: [], sinLeer: 0, desdeDispositivo: false })
    await get().cargar()
  },

  cargar: async () => {
    const { proyecto, usuario } = get()
    if (!proyecto || !usuario) return
    const base = baseDe(proyecto)
    try {
      const avisos = await pedir<AvisoCable[]>('GET', '/api/avisos?limite=50')
      set({ avisos, sinLeer: avisos.filter((a) => !a.leido).length, desdeDispositivo: false })
      await base.transaction('rw', base.avisos, async () => {
        await base.avisos.where('usuario').equals(usuario).delete()
        await base.avisos.bulkPut(avisos.map((a) => ({ ...a, usuario })))
      })
    } catch (error) {
      if (!(error instanceof SinConexion)) throw error
      // El campo `usuario` de más no estorba: la pantalla lee solo los de AvisoCable
      const avisos: AvisoCable[] = (await base.avisos.where('usuario').equals(usuario).toArray()).sort(
        (a, b) => b.creado_en.localeCompare(a.creado_en),
      )
      set({ avisos, desdeDispositivo: true })
    }
  },

  contarSinLeer: async () => {
    try {
      const { sin_leer } = await pedir<{ sin_leer: number }>('GET', '/api/avisos/pendientes')
      set({ sinLeer: sin_leer })
    } catch {
      // Sin red o sin el módulo de avisos: se deja el número que había
    }
  },

  marcarLeido: async (uuid) => {
    set({
      avisos: get().avisos.map((a) => (a.uuid === uuid ? { ...a, leido: true } : a)),
      sinLeer: Math.max(0, get().sinLeer - 1),
    })
    const { proyecto } = get()
    if (proyecto)
      await encolar(proyecto, {
        metodo: 'POST',
        ruta: `/api/avisos/${uuid}/leido`,
        descripcion: 'Aviso leído',
      })
  },

  avisarAlDueno: async (mensaje) => {
    const { proyecto } = get()
    if (!proyecto) throw new Error('Sin proyecto activo')
    await encolar(proyecto, {
      metodo: 'POST',
      ruta: '/api/avisos/al-dueno',
      descripcion: 'Avisar al dueño',
      cuerpo: { uuid: crypto.randomUUID(), mensaje, puesto_uuid: usePuesto.getState().puestoUuid ?? null },
    })
  },
}))
