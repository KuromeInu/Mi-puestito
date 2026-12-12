import { useEffect, useId, useRef, useState } from 'react'
import { TAMANOS_LETRA, usePreferencias } from '../../stores/preferencias'
import { useConsultaVentana } from '../../ui/useConsultaVentana'
import estilos from './SelectorLetra.module.css'

/** Hasta aquí la barra es angosta (47.5em = 760px de ventana, ADR-069). */
export const VENTANA_ANGOSTA = '(width <= 47.5em)'

/**
 * Tamaño de letra: los tres «Aa» (Normal, Grande, Muy grande). Lo usan la barra
 * superior y la pantalla de ingreso (ADR-072).
 *
 * Con letra grande o en ventana angosta ocupa demasiado: pasa a UN botón
 * «Aa Letra» (para lectores: «Letra: Grande») que abre las tres
 * opciones debajo, sin agrandar la barra.
 */
export function SelectorLetra({ aiId, compacto }: { aiId: string; compacto?: boolean }) {
  const tamanoLetra = usePreferencias((estado) => estado.tamanoLetra)
  const cambiarTamanoLetra = usePreferencias((estado) => estado.cambiarTamanoLetra)
  const angosta = useConsultaVentana(VENTANA_ANGOSTA)
  const enUnBoton = compacto ?? (angosta || tamanoLetra !== 'normal')
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const idOpciones = useId()
  const actual = TAMANOS_LETRA.find((tamano) => tamano.valor === tamanoLetra)?.etiqueta ?? 'Normal'

  useEffect(() => {
    if (!abierto) return
    const alPresionar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') setAbierto(false)
    }
    const alTocarFuera = (evento: PointerEvent) => {
      if (!caja.current?.contains(evento.target as Node)) setAbierto(false)
    }
    window.addEventListener('keydown', alPresionar)
    window.addEventListener('pointerdown', alTocarFuera)
    return () => {
      window.removeEventListener('keydown', alPresionar)
      window.removeEventListener('pointerdown', alTocarFuera)
    }
  }, [abierto])

  const opciones = (
    <div
      id={idOpciones}
      className={enUnBoton ? `${estilos.opciones} ${estilos.desplegadas}` : estilos.opciones}
      role="group"
      aria-label="Tamaño de letra"
    >
      {TAMANOS_LETRA.map(({ valor, etiqueta }) => (
        <button
          key={valor}
          type="button"
          data-tam={valor}
          data-ai-id={`${aiId}.letra-${valor}`}
          className={`${estilos.opcion} ${tamanoLetra === valor ? estilos.activo : ''}`}
          aria-pressed={tamanoLetra === valor}
          onClick={() => {
            cambiarTamanoLetra(valor)
            setAbierto(false)
          }}
        >
          Aa<span className={estilos.nombre}>{etiqueta}</span>
        </button>
      ))}
    </div>
  )

  if (!enUnBoton) {
    return (
      <div className={estilos.grupo} data-ai-id={`${aiId}.letra`}>
        <span className={estilos.rotulo}>Tamaño de letra</span>
        {opciones}
      </div>
    )
  }

  return (
    <div className={estilos.grupo} ref={caja} data-ai-id={`${aiId}.letra`}>
      <button
        type="button"
        className={estilos.boton}
        data-ai-id={`${aiId}.letra-elegir`}
        aria-expanded={abierto}
        aria-controls={idOpciones}
        aria-label={`Letra: ${actual}`}
        onClick={() => setAbierto((antes) => !antes)}
      >
        {/* Corto para que la barra quede en una fila (Auditora 13e); aria-label: «Letra: Grande» */}
        <span className={estilos.aa} aria-hidden="true">
          Aa
        </span>{' '}
        Letra
      </button>
      {abierto && opciones}
    </div>
  )
}
