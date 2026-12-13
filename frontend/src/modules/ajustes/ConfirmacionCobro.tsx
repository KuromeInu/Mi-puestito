import { useEffect, useRef } from 'react'
import { formatearCentimos } from '../../api/contrato'
import { Boton, Aviso, Monto } from '../../ui/componentes'
import estilos from './ConfirmacionCobro.module.css'

/**
 * Confirmación grande antes de cobrar (Orden 11, paso 3).
 *
 * Se muestra cuando el monto a cobrar es >= umbral_confirmacion_cobro.
 * Pregunta: "¿Cobraste S/ X?" con botones "Sí, cobrar" / "No, corregir".
 *
 * El componente gestiona su propio foco: al abrir pone el foco en "No, corregir"
 * (la opción segura), y devuelve el foco al botón que lo abrió al cerrar.
 */
interface PropsConfirmacionCobro {
  /** Abierto/cerrado */
  abierto: boolean
  /** Monto a cobrar en céntimos */
  centimos: number
  /** Texto descriptivo: "la orden", "la venta rápida", etc. */
  que: string
  /** Al confirmar: dispara la acción de cobro real */
  alConfirmar: () => void
  /** Al cancelar: cierra el diálogo */
  alCancelar: () => void
  /** Referencia al botón que abrió esto: para devolverle el foco */
  botonOrigen?: React.RefObject<HTMLButtonElement | null> | null
}

export function ConfirmacionCobro({
  abierto,
  centimos,
  que,
  alConfirmar,
  alCancelar,
  botonOrigen,
}: PropsConfirmacionCobro) {
  const botonNoRef = useRef<HTMLButtonElement>(null)
  const botonSiRef = useRef<HTMLButtonElement>(null)

  // Foco al abrir: en "No, corregir" (opción segura)
  useEffect(() => {
    if (abierto) {
      botonNoRef.current?.focus()
    } else if (botonOrigen?.current) {
      botonOrigen.current.focus()
    }
  }, [abierto, botonOrigen])

  if (!abierto) return null

  const montoFormateado = formatearCentimos(centimos)

  return (
    <div className={estilos.overlay} role="dialog" aria-modal="true" aria-labelledby="confirmacion-titulo">
      <div className={estilos.dialogo}>
        <h2 id="confirmacion-titulo" className={estilos.titulo}>
          ¿Cobraste {montoFormateado}?
        </h2>
        <Aviso tipo="info">
          <p className={estilos.subtexto}>
            Confirma que <strong>{que}</strong> pagó{' '}
            <Monto centimos={centimos} tamano="grande" tono="ingreso" />.
          </p>
        </Aviso>
        <div className={estilos.botones}>
          <Boton
            referencia={botonNoRef}
            aiId="confirmacion-cobro.no"
            variante="secundario"
            onClick={alCancelar}
          >
            No, corregir
          </Boton>
          <Boton referencia={botonSiRef} aiId="confirmacion-cobro.si" onClick={alConfirmar}>
            Sí, cobrar
          </Boton>
        </div>
      </div>
    </div>
  )
}
