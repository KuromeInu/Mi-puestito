import { useSyncExternalStore } from 'react'

/**
 * ¿La ventana cumple esta consulta de medios? Para decisiones del armazón que
 * dependen de la ventana entera (ADR-069: en em, 16px = 1em). Sin matchMedia
 * (pruebas en jsdom) responde `false`.
 */
export function useConsultaVentana(consulta: string): boolean {
  return useSyncExternalStore(
    (avisar) => {
      if (typeof window.matchMedia !== 'function') return () => {}
      const lista = window.matchMedia(consulta)
      lista.addEventListener('change', avisar)
      return () => lista.removeEventListener('change', avisar)
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia(consulta).matches,
  )
}
