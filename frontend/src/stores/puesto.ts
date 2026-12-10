import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

/**
 * En qué puesto está ESTE dispositivo (ADR-060, D-58).
 *
 * Se elige una vez (tocando el puesto o escribiendo el código de su QR) y queda guardado en el
 * dispositivo: el celular del Puesto 1 sigue siendo del Puesto 1 al día siguiente.
 * Cada venta lleva este puesto, y de ahí se descuenta el stock. Sin elegir, el
 * servidor usa el puesto principal: nunca bloquea una venta.
 *
 * Se guarda POR NEGOCIO: practicar en la demo no cambia el puesto del negocio real.
 */

interface Puesto {
  uuid: string
  corto: string
  nombre: string
}

interface EstadoPuesto {
  /** Negocio activo; `App.tsx` lo fija al entrar */
  proyecto: string | null
  puestoUuid: string | null
  corto: string | null
  nombre: string | null
  porProyecto: Record<string, Puesto>
  activar: (proyecto: string) => void
  elegir: (puesto: Puesto) => void
  olvidar: () => void
}

const NINGUNO = { puestoUuid: null, corto: null, nombre: null }

export const usePuesto = create<EstadoPuesto>()(
  persist(
    (set, get) => ({
      proyecto: null,
      ...NINGUNO,
      porProyecto: {},
      activar: (proyecto) => {
        const guardado = get().porProyecto[proyecto]
        set({
          proyecto,
          ...(guardado
            ? { puestoUuid: guardado.uuid, corto: guardado.corto, nombre: guardado.nombre }
            : NINGUNO),
        })
      },
      elegir: ({ uuid, corto, nombre }) => {
        const { proyecto, porProyecto } = get()
        set({
          puestoUuid: uuid,
          corto,
          nombre,
          porProyecto: proyecto ? { ...porProyecto, [proyecto]: { uuid, corto, nombre } } : porProyecto,
        })
      },
      olvidar: () => {
        const { proyecto, porProyecto } = get()
        const resto = Object.fromEntries(Object.entries(porProyecto).filter(([clave]) => clave !== proyecto))
        set({ ...NINGUNO, porProyecto: resto })
      },
    }),
    // localStorage y no sessionStorage: el puesto es del aparato, no de la sesión
    {
      name: 'puesto-del-dispositivo',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (estado) => ({ porProyecto: estado.porProyecto }),
      // La versión 0 guardaba un solo puesto sin negocio: se pregunta de nuevo
      migrate: () => ({ porProyecto: {} }),
    },
  ),
)
