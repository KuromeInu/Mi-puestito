/**
 * Control de linterna / flash de la cámara usando las APIs estándar de MediaTrack.
 * Se intenta encender por defecto al abrir la cámara en equipos compatibles.
 */

type CapacidadesCamara = MediaTrackCapabilities & {
  torch?: boolean
  focusMode?: string[]
  focusDistance?: { min?: number; max?: number; step?: number }
  zoom?: { min?: number; max?: number; step?: number }
}
type RestriccionCamara = MediaTrackConstraintSet & {
  torch?: boolean
  focusMode?: string
  focusDistance?: number
  zoom?: number
}

export interface ControlFlash {
  soportaFlash: boolean
  flashActivo: boolean
  cambiarFlash: (encender: boolean) => Promise<boolean>
}

export interface ControlOptica {
  soportaZoom: boolean
  zoomActivo: boolean
  alternarZoom: () => Promise<boolean>
  soportaEnfoque: boolean
  soportaMacro: boolean
  enfoqueCerca: boolean
  reenfocar: () => Promise<void>
  alternarEnfoqueCerca: () => Promise<boolean>
}

export async function activarFlashPorDefecto(flujo: MediaStream): Promise<ControlFlash> {
  const pista = typeof flujo.getVideoTracks === 'function' ? flujo.getVideoTracks()[0] : undefined
  if (!pista || typeof pista.getCapabilities !== 'function' || typeof pista.applyConstraints !== 'function') {
    return {
      soportaFlash: false,
      flashActivo: false,
      cambiarFlash: async () => false,
    }
  }

  let soportaFlash = false
  try {
    const capacidades = pista.getCapabilities() as CapacidadesCamara
    soportaFlash = Boolean(capacidades?.torch)
  } catch {
    soportaFlash = false
  }

  const cambiarFlash = async (encender: boolean): Promise<boolean> => {
    if (!soportaFlash) return false
    try {
      const restriccion: RestriccionCamara = { torch: encender }
      await pista.applyConstraints({ advanced: [restriccion] })
      return encender
    } catch {
      return false
    }
  }

  const flashActivo = soportaFlash ? await cambiarFlash(true) : false
  return { soportaFlash, flashActivo, cambiarFlash }
}

/**
 * Configura enfoque continuo + zoom leve para leer códigos de barras cercanos sin distorsión
 * ni desenfoque por textos alrededor. Permite reenfocar tocando la pantalla o bloquear enfoque macro.
 */
export async function configurarOpticaEscaneo(flujo: MediaStream): Promise<ControlOptica> {
  const vacio: ControlOptica = {
    soportaZoom: false,
    zoomActivo: false,
    alternarZoom: async () => false,
    soportaEnfoque: false,
    soportaMacro: false,
    enfoqueCerca: false,
    reenfocar: async () => {},
    alternarEnfoqueCerca: async () => false,
  }
  const pista = typeof flujo.getVideoTracks === 'function' ? flujo.getVideoTracks()[0] : undefined
  if (!pista || typeof pista.getCapabilities !== 'function' || typeof pista.applyConstraints !== 'function') {
    return vacio
  }

  let caps: CapacidadesCamara = {}
  try {
    caps = (pista.getCapabilities() as CapacidadesCamara) ?? {}
  } catch {
    return vacio
  }

  const modos = Array.isArray(caps.focusMode) ? caps.focusMode : []
  const soportaEnfoque = modos.includes('continuous') || modos.includes('single-shot')
  const soportaMacro =
    modos.includes('manual') &&
    typeof caps.focusDistance?.min === 'number' &&
    typeof caps.focusDistance?.max === 'number' &&
    caps.focusDistance.max > caps.focusDistance.min

  const zoomMin = caps.zoom?.min ?? 1
  const zoomMax = caps.zoom?.max ?? 1
  const soportaZoom = typeof caps.zoom?.max === 'number' && zoomMax >= 1.5
  const zoomObjetivo = soportaZoom ? Math.min(1.8, zoomMax) : zoomMin

  const aplicar = async (restriccion: RestriccionCamara): Promise<boolean> => {
    try {
      await pista.applyConstraints({ advanced: [restriccion] })
      return true
    } catch {
      return false
    }
  }

  if (modos.includes('continuous')) await aplicar({ focusMode: 'continuous' })
  let zoomActivo = false
  if (soportaZoom) {
    zoomActivo = await aplicar({ zoom: zoomObjetivo })
  }

  return {
    soportaZoom,
    zoomActivo,
    alternarZoom: async () => {
      if (!soportaZoom) return false
      zoomActivo = !zoomActivo
      const ok = await aplicar({ zoom: zoomActivo ? zoomObjetivo : zoomMin })
      if (!ok) zoomActivo = !zoomActivo
      return zoomActivo
    },
    soportaEnfoque,
    soportaMacro,
    enfoqueCerca: false,
    reenfocar: async () => {
      if (modos.includes('single-shot')) {
        await aplicar({ focusMode: 'single-shot' })
      }
      if (modos.includes('continuous')) {
        await aplicar({ focusMode: 'continuous' })
      }
    },
    alternarEnfoqueCerca: async () => {
      if (
        !soportaMacro ||
        typeof caps.focusDistance?.min !== 'number' ||
        typeof caps.focusDistance?.max !== 'number'
      ) {
        return false
      }
      const distCerca = caps.focusDistance.min + (caps.focusDistance.max - caps.focusDistance.min) * 0.15
      const ok = await aplicar({ focusMode: 'manual', focusDistance: distCerca })
      if (!ok && modos.includes('continuous')) {
        await aplicar({ focusMode: 'continuous' })
        return false
      }
      return ok
    },
  }
}
