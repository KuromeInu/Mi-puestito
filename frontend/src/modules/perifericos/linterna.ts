/**
 * Control de linterna / flash de la cámara usando las APIs estándar de MediaTrack.
 * Se intenta encender por defecto al abrir la cámara en equipos compatibles.
 */

type CapacidadesConLinterna = MediaTrackCapabilities & { torch?: boolean }
type RestriccionLinterna = MediaTrackConstraintSet & { torch?: boolean }

export interface ControlFlash {
  soportaFlash: boolean
  flashActivo: boolean
  cambiarFlash: (encender: boolean) => Promise<boolean>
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
    const capacidades = pista.getCapabilities() as CapacidadesConLinterna
    soportaFlash = Boolean(capacidades?.torch)
  } catch {
    soportaFlash = false
  }

  const cambiarFlash = async (encender: boolean): Promise<boolean> => {
    if (!soportaFlash) return false
    try {
      const restriccion: RestriccionLinterna = { torch: encender }
      await pista.applyConstraints({ advanced: [restriccion] })
      return encender
    } catch {
      return false
    }
  }

  const flashActivo = soportaFlash ? await cambiarFlash(true) : false
  return { soportaFlash, flashActivo, cambiarFlash }
}
