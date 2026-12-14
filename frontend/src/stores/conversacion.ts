import { create } from 'zustand'
import type { AccionSugeridaCable, RecuerdoAnotadoCable } from '../api/contrato'
import { baseDe } from '../sincronizacion/base-local'

/**
 * Conversación con el Asistente. Vive aquí y no dentro de la pantalla para que no se
 * pierda al ir a Ventas y volver, y para que el apartado y la ventana muestren la misma.
 *
 * Se guarda en el dispositivo (D-26, ADR-052), en la base local del negocio: recargar o
 * actualizar la app no corta el hilo. Cada negocio tiene la suya (una base por negocio) y
 * se guardan solo los últimos `MAX_GUARDADOS` mensajes. "Limpiar conversación" la
 * borra también del dispositivo. Si guardar falla, la conversación sigue en memoria.
 */

export interface MensajeAsistente {
  quienHabla: 'operador' | 'asistente'
  texto: string
  acciones?: AccionSugeridaCable[]
  idRespuesta?: string
  valorada?: boolean
  /** Lo que la app hizo sola con esta respuesta, dicho al operador: "Abrí Compras…" (ADR-047) */
  hecho?: string
  /** Esta respuesta dejó una orden llenada en Ventas, por guardar (ADR-049) */
  conBorrador?: boolean
  /** Lo que el Asistente anotó para recordar con esta respuesta (D-26) */
  recordado?: RecuerdoAnotadoCable[]
  /** uuid de los recuerdos que el operador olvidó desde este mensaje */
  olvidados?: string[]
  /** Aviso local de fallo de conexión/servicio: se muestra en pantalla pero nunca entra al historial del modelo */
  esError?: boolean
}

export const SALUDO = 'Hola, soy tu Asistente. Pregúntame por tu caja de hoy o cómo hacer algo en la app.'

/** Cuántos mensajes se guardan en el dispositivo (sin contar el saludo) */
export const MAX_GUARDADOS = 40

const CLAVE = 'actual'

const saludo = (): MensajeAsistente => ({ quienHabla: 'asistente', texto: SALUDO })
const inicial = (): MensajeAsistente[] => [saludo()]

/** Guarda los últimos mensajes (sin el saludo). Si falla, no pasa nada: sigue en memoria. */
async function guardar(proyecto: string, mensajes: MensajeAsistente[]): Promise<void> {
  try {
    const base = baseDe(proyecto)
    const reales = mensajes.slice(1).slice(-MAX_GUARDADOS)
    if (reales.length === 0) await base.conversacion.delete(CLAVE)
    else await base.conversacion.put({ clave: CLAVE, mensajes: reales, guardadaEn: new Date().toISOString() })
  } catch {
    // Sin IndexedDB (modo privado, cuota llena): la conversación se pierde al recargar, como antes
  }
}

async function leer(proyecto: string): Promise<MensajeAsistente[]> {
  try {
    return (await baseDe(proyecto).conversacion.get(CLAVE))?.mensajes ?? []
  } catch {
    return []
  }
}

interface EstadoConversacion {
  proyecto: string | null
  mensajes: MensajeAsistente[]
  enviando: boolean
  /** Promesa de la carga desde el dispositivo (para los tests y para esperar antes de guardar) */
  cargando: Promise<void> | null
  /** Cada negocio tiene su propia conversación: nunca se mezclan */
  usarProyecto: (proyecto: string) => void
  agregar: (mensaje: MensajeAsistente) => void
  marcarValorada: (indice: number) => void
  marcarOlvidado: (indice: number, uuid: string) => void
  setEnviando: (enviando: boolean) => void
  empezarDeNuevo: () => void
  /** Lo que había antes de «Limpiar», para «Deshacer» (re-auditoría O7 #5). Se pierde al seguir hablando */
  borrada: MensajeAsistente[] | null
  deshacerLimpiar: () => void
  /**
   * «Corregir» (pedido del owner): quita ese mensaje del operador y lo que vino después, y
   * devuelve su texto para volver a escribirlo o dictarlo.
   */
  retirarDesde: (indice: number) => string
}

export const useConversacion = create<EstadoConversacion>()((set, get) => {
  /** Aplica un cambio y lo guarda en el dispositivo del negocio actual */
  const cambiar = (cambio: (mensajes: MensajeAsistente[]) => MensajeAsistente[]) => {
    const mensajes = cambio(get().mensajes)
    set({ mensajes })
    const { proyecto, cargando } = get()
    if (!proyecto) return
    // Primero termina de leer lo guardado: si no, una pregunta rápida al abrir lo pisaría
    void (cargando ?? Promise.resolve()).then(() => {
      if (get().proyecto === proyecto) void guardar(proyecto, get().mensajes)
    })
  }

  return {
    proyecto: null,
    mensajes: inicial(),
    enviando: false,
    cargando: null,
    usarProyecto: (proyecto) => {
      if (get().proyecto === proyecto) return
      const cargando = leer(proyecto).then((guardados) => {
        if (get().proyecto !== proyecto || guardados.length === 0) return
        // Lo dicho mientras se leía va después de lo guardado
        set((estado) => ({ mensajes: [saludo(), ...guardados, ...estado.mensajes.slice(1)] }))
      })
      set({ proyecto, mensajes: inicial(), enviando: false, cargando, borrada: null })
    },
    agregar: (mensaje) => {
      set({ borrada: null })
      cambiar((mensajes) => {
        const reales = [...mensajes.slice(1), mensaje].slice(-MAX_GUARDADOS)
        return [mensajes[0] ?? saludo(), ...reales]
      })
    },
    marcarValorada: (indice) =>
      cambiar((mensajes) => mensajes.map((m, i) => (i === indice ? { ...m, valorada: true } : m))),
    marcarOlvidado: (indice, uuid) =>
      cambiar((mensajes) =>
        mensajes.map((m, i) => (i === indice ? { ...m, olvidados: [...(m.olvidados ?? []), uuid] } : m)),
      ),
    setEnviando: (enviando) => set({ enviando }),
    empezarDeNuevo: () => {
      const antes = get().mensajes
      set({ mensajes: inicial(), enviando: false, borrada: antes.length > 1 ? antes : null })
      const { proyecto } = get()
      if (proyecto) void guardar(proyecto, [])
    },
    borrada: null,
    deshacerLimpiar: () => {
      const borrada = get().borrada
      if (!borrada) return
      set({ borrada: null })
      cambiar(() => borrada)
    },
    retirarDesde: (indice) => {
      const mensaje = get().mensajes[indice]
      if (!mensaje || mensaje.quienHabla !== 'operador' || get().enviando) return ''
      cambiar((mensajes) => mensajes.slice(0, indice))
      return mensaje.texto
    },
  }
})
