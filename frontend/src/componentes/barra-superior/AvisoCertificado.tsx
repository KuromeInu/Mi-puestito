import { useEffect, useState } from 'react'
import { pedir } from '../../api/cliente'
import type { RedCable, SaludCable } from '../../api/contrato'
import { useSesion } from '../../stores/sesion'
import { Aviso } from '../../ui/componentes'
import estilos from './BarraSuperior.module.css'

/** Cada cuánto se vuelve a mirar el certificado: cambia una vez al día como mucho */
const INTERVALO_REVISION_MS = 6 * 60 * 60 * 1000

/** El texto del aviso, o null si no hay nada que decir (ADR-067). */
export function textoAvisoCertificado(red: RedCable | null): string | null {
  if (!red || red.modo !== 'lan' || !red.certificado_por_vencer) return null
  const dias = red.certificado_vence_en_dias
  if (dias === null)
    return 'No se pudo leer el certificado del puesto. Si la laptop se reinicia, los celulares no podrán entrar. Revisa la laptop.'
  if (dias <= 0)
    return 'El certificado del puesto vence hoy. Conecta la laptop a internet para que se renueve.'
  const cuando = dias === 1 ? 'mañana' : `en ${dias} días`
  return `El certificado del puesto vence ${cuando} y no se renovó solo. Conecta la laptop a internet; si sigue igual, revisa la renovación.`
}

/**
 * Solo para el dueño: el certificado HTTPS de la laptop está por vencer. Sin él los
 * celulares no entran, así que se avisa con 10 días de margen. En una sola PC
 * (modo local) nunca aparece.
 */
export function AvisoCertificado() {
  const rol = useSesion((estado) => estado.rol)
  const [red, setRed] = useState<RedCable | null>(null)

  useEffect(() => {
    if (rol !== 'dueno') return
    const revisar = () => {
      pedir<SaludCable>('GET', '/api/salud')
        .then((salud) => setRed(salud.red))
        // Sin red no se puede saber; se vuelve a mirar más tarde
        .catch(() => undefined)
    }
    revisar()
    const temporizador = window.setInterval(revisar, INTERVALO_REVISION_MS)
    return () => window.clearInterval(temporizador)
  }, [rol])

  const texto = rol === 'dueno' ? textoAvisoCertificado(red) : null
  if (!texto) return null
  return (
    <div className={estilos.avisoBarra} data-ai-id="barra.certificado">
      <Aviso tipo="pendiente" aiId="barra.certificado-texto">
        {texto}
      </Aviso>
    </div>
  )
}
