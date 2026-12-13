import { create } from 'zustand'
import { pedir } from '../../api/cliente'
import {
  aSoles,
  leerAjustes,
  type AjustesProyectoCable,
  type AjustesProyectoEntradaCable,
} from '../../api/contrato'

/**
 * Ajustes del proyecto: umbral de confirmación de cobro y tope de venta rápida
 * (Orden 11, paso 3). Se leen del servidor al iniciar la sesión y se guardan en el
 * store; el dueño los cambia con `guardar` (PATCH /api/ajustes, solo-dueño).
 */
interface EstadoAjustes {
  proyecto: string | null
  umbralConfirmacionCobro: number // céntimos
  topeVentaRapida: number // céntimos
  cargando: boolean
  error: string | null

  iniciar: (proyecto: string) => Promise<void>
  recargar: () => Promise<void>
  guardar: (umbral: number, tope: number) => Promise<void>
  /** Devuelve true si el monto (en céntimos) requiere confirmación */
  requiereConfirmacion: (centimos: number) => boolean
  /** Devuelve true si el monto (en céntimos) supera el tope de venta rápida */
  superaTopeVentaRapida: (centimos: number) => boolean
}

const UMBRAL_DEFECTO = 10000 // S/ 100.00
const TOPE_DEFECTO = 50000 // S/ 500.00

export const useAjustes = create<EstadoAjustes>()((set, get) => ({
  proyecto: null,
  umbralConfirmacionCobro: UMBRAL_DEFECTO,
  topeVentaRapida: TOPE_DEFECTO,
  cargando: false,
  error: null,

  iniciar: async (proyecto) => {
    if (get().proyecto === proyecto) return
    set({ proyecto, cargando: true, error: null })
    await get().recargar()
  },

  recargar: async () => {
    set({ cargando: true, error: null })
    try {
      const datos = await pedir<AjustesProyectoCable>('GET', '/api/ajustes')
      const ajustes = leerAjustes(datos)
      set({
        umbralConfirmacionCobro: ajustes.umbralConfirmacionCobro,
        topeVentaRapida: ajustes.topeVentaRapida,
        cargando: false,
      })
    } catch {
      set({ cargando: false, error: 'No se pudieron cargar los ajustes' })
    }
  },

  guardar: async (umbral, tope) => {
    const cuerpo: AjustesProyectoEntradaCable = {
      umbral_confirmacion_cobro: aSoles(umbral),
      tope_venta_rapida: aSoles(tope),
    }
    await pedir('PATCH', '/api/ajustes', cuerpo)
    set({ umbralConfirmacionCobro: umbral, topeVentaRapida: tope })
  },

  requiereConfirmacion: (centimos) => centimos >= get().umbralConfirmacionCobro,

  superaTopeVentaRapida: (centimos) => centimos > get().topeVentaRapida,
}))
