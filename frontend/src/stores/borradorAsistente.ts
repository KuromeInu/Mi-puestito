import { create } from 'zustand'
import type { FormularioLlenadoCable, ItemBorradorCable } from '../api/contrato'

/**
 * La orden que el Asistente llenó y espera que el operador revise y guarde (ADR-049).
 *
 * Vive aquí, fuera de Ventas y del Asistente, para que ninguno dependa del otro: el
 * Asistente la deja y Ventas la muestra. Solo en memoria y por negocio: nada se guarda
 * hasta que el operador toca «Guardar orden», y nunca la ve otro negocio.
 */

export interface BorradorAsistente {
  proyecto: string
  items: ItemBorradorCable[]
  /** Para quién es: será el nombre de la orden */
  para: string | null
  /** Cambia en cada borrador nuevo: el formulario de Ventas se vuelve a llenar */
  version: number
}

/** Orden que se guardó recién desde el borrador: Ventas y Asistente la confirman un momento. */
export interface OrdenGuardadaDesdeAsistente {
  proyecto: string
  resumen: string
  version: number
  anunciadaEnChat: boolean
}

/** Pago de fiado, gasto o merma llenado (D-28): la pantalla de destino lo abre y lo quita */
export interface FormularioAsistente {
  proyecto: string
  formulario: FormularioLlenadoCable
  version: number
}

export interface ProductoPendienteAsistente {
  proyecto: string
  nombre: string
}

export interface ProductoGuardadoDesdeAsistente {
  proyecto: string
  resumen: string
  version: number
  anunciadaEnChat: boolean
}

interface EstadoBorrador {
  borrador: BorradorAsistente | null
  ultimaGuardada: OrdenGuardadaDesdeAsistente | null
  formulario: FormularioAsistente | null
  productoPendiente: ProductoPendienteAsistente | null
  ultimoProductoGuardado: ProductoGuardadoDesdeAsistente | null
  ponerFormulario: (proyecto: string, formulario: FormularioLlenadoCable) => void
  /** La pantalla lo toma una vez: lo abre en su formulario de siempre y lo quita de aquí */
  tomarFormulario: (tipo: FormularioLlenadoCable['tipo'], proyecto: string) => FormularioLlenadoCable | null
  poner: (proyecto: string, items: ItemBorradorCable[], para?: string | null) => void
  descartar: () => void
  marcarGuardada: (proyecto: string, resumen: string) => void
  marcarAnunciadaEnChat: () => void
  limpiarGuardada: () => void
  marcarProductoPendiente: (proyecto: string, nombre: string) => void
  limpiarProductoPendiente: () => void
  marcarProductoGuardado: (proyecto: string, resumen: string) => void
  marcarProductoAnunciadoEnChat: () => void
  limpiarProductoGuardado: () => void
  /**
   * El operador pidió guardarla (Orden 7): cambia en cada pedido y la tarjeta de Ventas abre
   * "¿Guardo la venta…?". Solo lo pide el Asistente cuando el servidor marca `pedir_confirmacion`.
   */
  pedidoDeConfirmacion: number
  /**
   * La persona pidió guardar hablando: solo entonces la confirmación escucha «sí» o «no» sola.
   * Si lo escribió, el micrófono no se abre (un "sí" de otra persona en el puesto no guarda).
   */
  confirmacionPorVoz: boolean
  pedirConfirmacion: (porVoz?: boolean) => void
  pedidoConfirmacionProducto: number
  confirmacionProductoPorVoz: boolean
  pedirConfirmacionProducto: (porVoz?: boolean) => void
}

export const useBorradorAsistente = create<EstadoBorrador>()((set, get) => ({
  borrador: null,
  ultimaGuardada: null,
  formulario: null,
  productoPendiente: null,
  ultimoProductoGuardado: null,
  ponerFormulario: (proyecto, formulario) =>
    set({
      formulario: { proyecto, formulario, version: (get().formulario?.version ?? 0) + 1 },
      ...(formulario.tipo === 'producto' ? { ultimoProductoGuardado: null } : {}),
    }),
  tomarFormulario: (tipo, proyecto) => {
    const actual = get().formulario
    if (!actual || actual.formulario.tipo !== tipo || actual.proyecto !== proyecto) return null
    set({ formulario: null })
    return actual.formulario
  },
  poner: (proyecto, items, para = null) =>
    set({
      borrador: { proyecto, items, para, version: (get().borrador?.version ?? 0) + 1 },
      ultimaGuardada: null,
    }),
  descartar: () => set({ borrador: null }),
  marcarGuardada: (proyecto, resumen) =>
    set({
      borrador: null,
      ultimaGuardada: {
        proyecto,
        resumen,
        version: (get().ultimaGuardada?.version ?? 0) + 1,
        anunciadaEnChat: false,
      },
    }),
  marcarAnunciadaEnChat: () => {
    const actual = get().ultimaGuardada
    if (actual && !actual.anunciadaEnChat) {
      set({ ultimaGuardada: { ...actual, anunciadaEnChat: true } })
    }
  },
  limpiarGuardada: () => set({ ultimaGuardada: null }),
  marcarProductoPendiente: (proyecto, nombre) => set({ productoPendiente: { proyecto, nombre } }),
  limpiarProductoPendiente: () => set({ productoPendiente: null }),
  marcarProductoGuardado: (proyecto, resumen) =>
    set({
      productoPendiente: null,
      ultimoProductoGuardado: {
        proyecto,
        resumen,
        version: (get().ultimoProductoGuardado?.version ?? 0) + 1,
        anunciadaEnChat: false,
      },
    }),
  marcarProductoAnunciadoEnChat: () => {
    const actual = get().ultimoProductoGuardado
    if (actual && !actual.anunciadaEnChat) {
      set({ ultimoProductoGuardado: { ...actual, anunciadaEnChat: true } })
    }
  },
  limpiarProductoGuardado: () => set({ ultimoProductoGuardado: null }),
  pedidoDeConfirmacion: 0,
  confirmacionPorVoz: false,
  pedirConfirmacion: (porVoz = false) =>
    set({ pedidoDeConfirmacion: get().pedidoDeConfirmacion + 1, confirmacionPorVoz: porVoz }),
  pedidoConfirmacionProducto: 0,
  confirmacionProductoPorVoz: false,
  pedirConfirmacionProducto: (porVoz = false) =>
    set({
      pedidoConfirmacionProducto: get().pedidoConfirmacionProducto + 1,
      confirmacionProductoPorVoz: porVoz,
    }),
}))
