import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { IngresoCable, Rol } from '../api/contrato'

/**
 * Sesión del operador (Zustand).
 *
 * Cada usuario entra con nombre + PIN y queda ligado a UN proyecto (demo o
 * el negocio real). El token nunca abre datos de otro proyecto (lo valida
 * el backend, ver seguridad.py). Se persiste en sessionStorage: dura la
 * sesión del operador — al abrir una pestaña/sesión nueva hay que volver a
 * ingresar, igual que el tamaño de letra (ver stores/preferencias.ts).
 *
 * Roles (ADR-059): vendedor < gestor < dueño, cada uno puede lo del anterior. La
 * pantalla esconde lo que el rol no ve, pero quien decide es el servidor (403).
 */

const NIVEL: Record<Rol, number> = { vendedor: 0, gestor: 1, dueno: 2 }

/** ¿Este rol alcanza para algo que pide `minimo`? */
export function rolAlcanza(rol: Rol | null, minimo: Rol): boolean {
  return rol !== null && NIVEL[rol] >= NIVEL[minimo]
}

interface EstadoSesion {
  autenticado: boolean
  proyecto: string | null
  nombreProyecto: string | null
  esReal: boolean
  token: string | null
  usuario: string | null
  rol: Rol | null
  cargando: boolean
  error: string | null
  iniciarSesion: (nombreUsuario: string, pin: string) => Promise<boolean>
  cerrarSesion: () => void
  /** Si el dueño le cambió el rol, la app lo sabe sin volver a ingresar */
  actualizarRol: (rol: Rol) => void
}

export const useSesion = create<EstadoSesion>()(
  persist(
    (set) => ({
      autenticado: false,
      proyecto: null,
      nombreProyecto: null,
      esReal: false,
      token: null,
      usuario: null,
      rol: null,
      cargando: false,
      error: null,

      iniciarSesion: async (nombreUsuario, pin) => {
        set({ cargando: true, error: null })
        try {
          const respuesta = await fetch('/api/auth/ingresar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nombre_usuario: nombreUsuario, pin }),
          })
          if (!respuesta.ok) {
            set({ cargando: false, error: 'Usuario o PIN incorrecto' })
            return false
          }
          const datos = (await respuesta.json()) as IngresoCable
          set({
            autenticado: true,
            proyecto: datos.proyecto,
            nombreProyecto: datos.nombre_proyecto,
            esReal: datos.es_real,
            token: datos.token,
            usuario: datos.usuario,
            rol: datos.rol,
            cargando: false,
            error: null,
          })
          return true
        } catch {
          set({
            cargando: false,
            error: 'No se pudo conectar. Revisa que el programa esté abierto.',
          })
          return false
        }
      },

      cerrarSesion: () => {
        set({
          autenticado: false,
          proyecto: null,
          nombreProyecto: null,
          esReal: false,
          token: null,
          usuario: null,
          rol: null,
          error: null,
        })
      },

      actualizarRol: (rol) => set({ rol }),
    }),
    {
      name: 'sesion-operador',
      storage: createJSONStorage(() => sessionStorage),
      // cargando/error son estado transitorio de la petición: no se persisten
      partialize: (estado) => ({
        autenticado: estado.autenticado,
        proyecto: estado.proyecto,
        nombreProyecto: estado.nombreProyecto,
        esReal: estado.esReal,
        token: estado.token,
        usuario: estado.usuario,
        rol: estado.rol,
      }),
    },
  ),
)

/** Cabecera lista para usar en cualquier fetch protegido del backend. */
export function cabeceraAutorizacion(): Record<string, string> {
  const token = useSesion.getState().token
  return token ? { Authorization: `Bearer ${token}` } : {}
}
