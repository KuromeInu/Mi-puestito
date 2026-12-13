import { create } from 'zustand'

/**
 * Deshacer de 10 segundos (Orden 11, paso 4) y avisos de resultado (Adición B).
 *
 * Una sola ranura: al pasar otra acción deshacedera, la anterior pierde su
 * ventana (el operador decidió seguir, no hay quién deshaga dos cosas a la vez).
 * La acción a ejecutar vive en una función; el toast solo guarda el texto y
 * la cuenta atrás. Al vencer la ventana el aviso se va solo.
 */

export const SEGUNDOS_DESHACER = 10

export interface AvisoDeshacer {
  /** Id único del aviso (para no mezclar dos ventanas seguidas) */
  id: string
  texto: string
  idDeshacer: string
  segundos: number
}

interface EstadoDeshacer {
  aviso: AvisoDeshacer | null
  /** Muestra un aviso con botón «Deshacer» durante 10 s; `alDeshacer` corre si se toca */
  anunciar: (texto: string, alDeshacer: () => void | Promise<void>) => void
  /** Ejecuta el deshacer vigente y cierra el aviso */
  deshacer: () => void
  /** Cierra el aviso sin deshacer (venció la ventana o el operador cerró) */
  cerrar: () => void
}

let accionVigente: { id: string; ejecutar: () => void | Promise<void> } | null = null
let temporizador: ReturnType<typeof setInterval> | null = null
let contador = 0

function detenerReloj() {
  if (temporizador !== null) {
    clearInterval(temporizador)
    temporizador = null
  }
}

export const useDeshacer = create<EstadoDeshacer>()((set, get) => ({
  aviso: null,

  anunciar: (texto, alDeshacer) => {
    detenerReloj()
    contador += 1
    const id = `deshacer-${contador}`
    accionVigente = { id, ejecutar: alDeshacer }
    set({ aviso: { id, texto, idDeshacer: id, segundos: SEGUNDOS_DESHACER } })
    temporizador = setInterval(() => {
      const actual = get().aviso
      if (!actual || actual.id !== id) return detenerReloj()
      const quedan = actual.segundos - 1
      if (quedan <= 0) {
        if (accionVigente?.id === id) accionVigente = null
        detenerReloj()
        set({ aviso: null })
      } else {
        set({ aviso: { ...actual, segundos: quedan } })
      }
    }, 1000)
  },

  deshacer: () => {
    const { aviso, cerrar } = get()
    const vigente = accionVigente
    cerrar()
    if (aviso && vigente?.id === aviso.id) void vigente.ejecutar()
  },

  cerrar: () => {
    accionVigente = null
    detenerReloj()
    set({ aviso: null })
  },
}))
