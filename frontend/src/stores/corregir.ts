import { create } from 'zustand'

/**
 * «Corregir» un cambio que el servidor rechazó (Orden 15.6, R4): los datos que no se
 * guardaron esperan aquí hasta que la pantalla que corresponde los toma y abre su
 * formulario lleno, para revisarlos y guardar de nuevo. Nunca se guarda solo.
 * Una sola ranura: corregir otro reemplaza al anterior.
 */

export type DatosACorregir =
  | { tipo: 'abono'; proyecto: string; clienteUuid: string; monto: string; medio: 'efectivo' | 'yape_plin' }
  | { tipo: 'item'; proyecto: string; nombre: string; cantidad: string; monto: string }

interface EstadoCorregir {
  pendiente: DatosACorregir | null
  poner: (datos: DatosACorregir) => void
  /** Lo entrega UNA vez a la pantalla de ese tipo y proyecto, y lo quita */
  tomar: <T extends DatosACorregir['tipo']>(
    tipo: T,
    proyecto: string,
  ) => Extract<DatosACorregir, { tipo: T }> | null
}

export const useCorregir = create<EstadoCorregir>()((set, get) => ({
  pendiente: null,
  poner: (datos) => set({ pendiente: datos }),
  tomar: (tipo, proyecto) => {
    const pendiente = get().pendiente
    if (!pendiente || pendiente.tipo !== tipo || pendiente.proyecto !== proyecto) return null
    set({ pendiente: null })
    return pendiente as Extract<DatosACorregir, { tipo: typeof tipo }>
  },
}))
