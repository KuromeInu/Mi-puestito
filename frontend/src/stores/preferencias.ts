import { create } from 'zustand'

/**
 * Preferencias de la persona (Zustand), guardadas EN EL DISPOSITIVO por proyecto
 * y usuario (ADR-072): quien eligió letra Muy grande la encuentra igual al volver
 * a entrar, aunque cierre la app. Otra persona en la misma tablet tiene las suyas.
 *
 * - Tamaño de letra: escribe `data-letra` en <html> y re-escala toda la interfaz (rem).
 * - Menú: `menuCompleto` null = automático (compacto con letra grande o pantalla
 *   mediana); true / false = lo que la persona eligió con «Ver menú completo» /
 *   «Achicar menú».
 *
 * Antes de entrar (pantalla de ingreso) se usa la última letra elegida en este
 * dispositivo, para que la señora no tenga que leer letra chica para entrar. Si en
 * el ingreso elige otra letra, esa gana al entrar y queda guardada en su cuenta.
 *
 * localStorage puede fallar (modo privado, almacenamiento bloqueado): entonces las
 * preferencias duran mientras la app esté abierta, sin romper nada.
 */

// 'normal' es «Mi letra»: la misma que la persona ya usa en su teléfono o computadora (owner,
// 2026-12-12). Se conserva el valor 'normal' para no perder lo guardado en los dispositivos
export type TamanoLetra = 'normal' | 'grande' | 'muygrande' | 'extragrande'

export const TAMANOS_LETRA: { valor: TamanoLetra; etiqueta: string }[] = [
  { valor: 'normal', etiqueta: 'Mi letra' },
  { valor: 'grande', etiqueta: 'Grande' },
  { valor: 'muygrande', etiqueta: 'Muy grande' },
  { valor: 'extragrande', etiqueta: 'Extra grande' },
]

interface Guardadas {
  tamanoLetra: TamanoLetra
  menuCompleto: boolean | null
}

const POR_DEFECTO: Guardadas = { tamanoLetra: 'normal', menuCompleto: null }

/** Clave del dispositivo: la última letra elegida, para la pantalla de ingreso. */
export const CLAVE_DISPOSITIVO = 'mi-puestito:preferencias:dispositivo'

export function clavePerfil(proyecto: string, usuario: string): string {
  return `mi-puestito:preferencias:${proyecto}:${usuario}`
}

function esTamano(valor: unknown): valor is TamanoLetra {
  return TAMANOS_LETRA.some((tamano) => tamano.valor === valor)
}

function leer(clave: string): Guardadas {
  try {
    const texto = localStorage.getItem(clave)
    if (!texto) return { ...POR_DEFECTO }
    const datos = JSON.parse(texto) as Partial<Guardadas>
    return {
      tamanoLetra: esTamano(datos.tamanoLetra) ? datos.tamanoLetra : POR_DEFECTO.tamanoLetra,
      menuCompleto: typeof datos.menuCompleto === 'boolean' ? datos.menuCompleto : null,
    }
  } catch {
    return { ...POR_DEFECTO }
  }
}

function escribir(clave: string, datos: Guardadas) {
  try {
    localStorage.setItem(clave, JSON.stringify(datos))
  } catch {
    // Sin almacenamiento: la preferencia vale hasta cerrar la app
  }
}

function aplicarTamanoLetra(tamano: TamanoLetra) {
  // tokens-producto.css define html[data-letra="…"]; sin atributo aplica «Mi letra» (la del teléfono o computadora)
  if (tamano === 'normal') {
    delete document.documentElement.dataset.letra
  } else {
    document.documentElement.dataset.letra = tamano
  }
}

interface EstadoPreferencias extends Guardadas {
  /** Clave donde se guarda ahora: la del perfil con sesión, o la del dispositivo */
  clave: string
  /** La persona cambió la letra en la pantalla de ingreso: al entrar, esa manda */
  elegidaEnIngreso: boolean
  cambiarTamanoLetra: (tamano: TamanoLetra) => void
  cambiarMenuCompleto: (completo: boolean) => void
  /** Cambia al perfil de quien entró (o al del dispositivo al salir) y aplica lo suyo */
  usarPerfil: (proyecto: string | null, usuario: string | null) => void
}

const inicial = leer(CLAVE_DISPOSITIVO)
aplicarTamanoLetra(inicial.tamanoLetra)

export const usePreferencias = create<EstadoPreferencias>()((set, get) => {
  function guardar(cambios: Partial<Guardadas>) {
    const { clave, tamanoLetra, menuCompleto } = { ...get(), ...cambios }
    escribir(clave, { tamanoLetra, menuCompleto })
    // La pantalla de ingreso recuerda la última letra elegida en este dispositivo
    if (clave !== CLAVE_DISPOSITIVO) {
      escribir(CLAVE_DISPOSITIVO, { ...leer(CLAVE_DISPOSITIVO), tamanoLetra })
    }
    set(cambios)
  }

  return {
    ...inicial,
    clave: CLAVE_DISPOSITIVO,
    elegidaEnIngreso: false,
    cambiarTamanoLetra: (tamano) => {
      aplicarTamanoLetra(tamano)
      if (get().clave === CLAVE_DISPOSITIVO) set({ elegidaEnIngreso: true })
      guardar({ tamanoLetra: tamano })
    },
    cambiarMenuCompleto: (completo) => guardar({ menuCompleto: completo }),
    usarPerfil: (proyecto, usuario) => {
      const clave = proyecto && usuario ? clavePerfil(proyecto, usuario) : CLAVE_DISPOSITIVO
      if (clave === get().clave) return
      const deLaCuenta = localStorageTiene(clave) ? leer(clave) : null
      const entra = clave !== CLAVE_DISPOSITIVO
      // Lo que eligió en el ingreso manda (Auditora 13g); la primera vez en el dispositivo
      // también sigue con la letra de la pantalla de ingreso
      const guardadas: Guardadas =
        entra && (get().elegidaEnIngreso || !deLaCuenta)
          ? { menuCompleto: deLaCuenta?.menuCompleto ?? null, tamanoLetra: get().tamanoLetra }
          : (deLaCuenta ?? { ...POR_DEFECTO, tamanoLetra: get().tamanoLetra })
      aplicarTamanoLetra(guardadas.tamanoLetra)
      set({ clave, ...guardadas, elegidaEnIngreso: false })
      if (entra) escribir(clave, guardadas)
    },
  }
})

function localStorageTiene(clave: string): boolean {
  try {
    return localStorage.getItem(clave) !== null
  } catch {
    return false
  }
}
