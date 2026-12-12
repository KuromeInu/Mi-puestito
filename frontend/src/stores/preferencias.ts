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
 * dispositivo, para que la señora no tenga que leer letra chica para entrar.
 *
 * localStorage puede fallar (modo privado, almacenamiento bloqueado): entonces las
 * preferencias duran mientras la app esté abierta, sin romper nada.
 */

export type TamanoLetra = 'normal' | 'grande' | 'muygrande'

export const TAMANOS_LETRA: { valor: TamanoLetra; etiqueta: string }[] = [
  { valor: 'normal', etiqueta: 'Normal' },
  { valor: 'grande', etiqueta: 'Grande' },
  { valor: 'muygrande', etiqueta: 'Muy grande' },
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
  // tokens-producto.css define html[data-letra="…"]; sin atributo aplica Normal (20px)
  if (tamano === 'normal') {
    delete document.documentElement.dataset.letra
  } else {
    document.documentElement.dataset.letra = tamano
  }
}

interface EstadoPreferencias extends Guardadas {
  /** Clave donde se guarda ahora: la del perfil con sesión, o la del dispositivo */
  clave: string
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
    cambiarTamanoLetra: (tamano) => {
      aplicarTamanoLetra(tamano)
      guardar({ tamanoLetra: tamano })
    },
    cambiarMenuCompleto: (completo) => guardar({ menuCompleto: completo }),
    usarPerfil: (proyecto, usuario) => {
      const clave = proyecto && usuario ? clavePerfil(proyecto, usuario) : CLAVE_DISPOSITIVO
      if (clave === get().clave) return
      const guardadas = localStorageTiene(clave)
        ? leer(clave)
        : // Primera vez de esta persona en el dispositivo: sigue con la letra que eligió al entrar
          { ...POR_DEFECTO, tamanoLetra: get().tamanoLetra }
      aplicarTamanoLetra(guardadas.tamanoLetra)
      set({ clave, ...guardadas })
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
