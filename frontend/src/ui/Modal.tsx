import { createContext, useContext, useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Boton } from './componentes'
import estilos from './Modal.module.css'

interface EntradaModal {
  simbolo: symbol
  nivel: number
}

const pilaModales: EntradaModal[] = []
let overflowPrevio = ''
const NivelModalContext = createContext(0)

function esTope(simbolo: symbol): boolean {
  if (pilaModales.length === 0) return true
  const maxNivel = Math.max(...pilaModales.map((e) => e.nivel))
  const enNivelMaximo = pilaModales.filter((e) => e.nivel === maxNivel)
  return enNivelMaximo[enNivelMaximo.length - 1]?.simbolo === simbolo
}

/**
 * Ventana modal reutilizable con todas las reglas de popup:
 * - Renderiza en portal (`document.body`) para no desplazar la pantalla de atrás.
 * - `role="dialog"`, `aria-modal="true"` y título enlazado con `aria-labelledby`.
 * - Bloquea el scroll del fondo (seguro ante modales apilados).
 * - Cierra con Escape (solo el modal más arriba), clic en el fondo o botón «Cerrar».
 * - Devuelve el foco al control que lo abrió al cerrarse.
 */
export function Modal({
  abierto,
  alCerrar,
  titulo,
  aiId,
  tamano = 'corto',
  cerrarAlTocarFondo = true,
  children,
}: {
  abierto: boolean
  alCerrar: () => void
  titulo: string
  aiId: string
  tamano?: 'corto' | 'amplio'
  cerrarAlTocarFondo?: boolean
  children: ReactNode
}) {
  const nivel = useContext(NivelModalContext) + 1
  const tituloId = useId()
  const overlayRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const clickInicioEnFondo = useRef(false)
  const alCerrarRef = useRef(alCerrar)
  alCerrarRef.current = alCerrar

  // Bloqueo de scroll y pila de cierre con Escape compartidos entre modales apilados
  useEffect(() => {
    if (!abierto || typeof document === 'undefined') return
    if (pilaModales.length === 0) overflowPrevio = document.body.style.overflow
    const entrada: EntradaModal = { simbolo: Symbol(aiId), nivel }
    pilaModales.push(entrada)
    document.body.style.overflow = 'hidden'
    const focoAnterior = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
      panelRef.current.focus()
    }
    const alPresionar = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return
      const dialogos = document.querySelectorAll('[role="dialog"][aria-modal="true"]')
      // Si hay un diálogo externo encima (p. ej. cámara o ConfirmacionCobro a nivel >= 300) distinto al Modal
      const ultimoExterno = dialogos[dialogos.length - 1]
      if (
        ultimoExterno &&
        !ultimoExterno.closest('[data-modal-capa="true"]') &&
        ultimoExterno !== panelRef.current
      ) {
        return
      }
      if (!esTope(entrada.simbolo)) return
      evento.stopPropagation()
      alCerrarRef.current()
    }
    window.addEventListener('keydown', alPresionar)
    return () => {
      window.removeEventListener('keydown', alPresionar)
      const indice = pilaModales.findIndex((e) => e.simbolo === entrada.simbolo)
      if (indice >= 0) pilaModales.splice(indice, 1)
      if (pilaModales.length === 0) document.body.style.overflow = overflowPrevio
      focoAnterior?.focus()
    }
  }, [abierto, aiId, nivel])

  if (!abierto) return null

  const alBajarMouse = (evento: MouseEvent<HTMLDivElement>) => {
    clickInicioEnFondo.current = evento.target === overlayRef.current
  }

  const alClickOverlay = (evento: MouseEvent<HTMLDivElement>) => {
    if (cerrarAlTocarFondo && clickInicioEnFondo.current && evento.target === overlayRef.current) {
      alCerrar()
    }
    clickInicioEnFondo.current = false
  }

  const contenido = (
    <NivelModalContext.Provider value={nivel}>
      <div
        ref={overlayRef}
        className={estilos.overlay}
        data-modal-capa="true"
        onMouseDown={alBajarMouse}
        onClick={alClickOverlay}
      >
        <div
          ref={panelRef}
          className={`${estilos.dialogo} ${tamano === 'amplio' ? estilos.amplio : estilos.corto}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby={tituloId}
          data-ai-id={aiId}
          tabIndex={-1}
        >
          <div className={estilos.cabecera}>
            <h2 id={tituloId} className={estilos.titulo}>
              {titulo}
            </h2>
            <Boton aiId={`${aiId}.cerrar-modal`} variante="discreto" onClick={alCerrar}>
              Cerrar
            </Boton>
          </div>
          <div className={estilos.cuerpo}>{children}</div>
        </div>
      </div>
    </NivelModalContext.Provider>
  )

  if (typeof document === 'undefined') return contenido
  return createPortal(contenido, document.body)
}
