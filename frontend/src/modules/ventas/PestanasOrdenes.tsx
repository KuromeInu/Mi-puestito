import { useCallback, useEffect, useRef, useState } from 'react'
import { aCentimos, formatearCentimos, type VentaCable } from '../../api/contrato'
import { Boton } from '../../ui/componentes'
import { nombreVisible } from './DetalleOrden'
import estilos from './Ventas.module.css'

interface Props {
  abiertas: VentaCable[]
  seleccionada: string | null
  seleccionar: (uuid: string) => void
}

/**
 * Las órdenes abiertas, en UNA fila que se desplaza de lado (no una por fila: con letra
 * grande empujaban la orden fuera de la pantalla). Si no caben todas, el borde se
 * desvanece y aparece en palabras «Hay más órdenes» con botones para moverse.
 */
export function PestanasOrdenes({ abiertas, seleccionada, seleccionar }: Props) {
  const fila = useRef<HTMLDivElement>(null)
  const [hayAntes, setHayAntes] = useState(false)
  const [hayDespues, setHayDespues] = useState(false)

  const medir = useCallback(() => {
    const elemento = fila.current
    if (!elemento) return
    setHayAntes(elemento.scrollLeft > 1)
    setHayDespues(elemento.scrollLeft + elemento.clientWidth < elemento.scrollWidth - 1)
  }, [])

  useEffect(() => {
    medir()
    const elemento = fila.current
    if (!elemento || typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(medir)
    observador.observe(elemento)
    return () => observador.disconnect()
  }, [medir, abiertas.length])

  const mover = (sentido: 1 | -1) => {
    const elemento = fila.current
    if (!elemento) return
    elemento.scrollBy?.({ left: sentido * elemento.clientWidth * 0.8, behavior: 'smooth' })
  }

  const clases = [estilos.pestanas, hayAntes && estilos.conAntes, hayDespues && estilos.conDespues]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={estilos.ordenesAbiertas}>
      <div
        ref={fila}
        className={clases}
        role="tablist"
        aria-label="Órdenes abiertas"
        data-ai-id="ventas.ordenes"
        onScroll={medir}
      >
        {abiertas.map((venta, indice) => {
          const activa = venta.uuid === seleccionada
          return (
            <button
              key={venta.uuid}
              type="button"
              role="tab"
              aria-selected={activa}
              className={`${estilos.pestana} ${activa ? estilos.pestanaActiva : ''}`}
              data-ai-id={`ventas.pestana-${venta.uuid}`}
              onClick={() => seleccionar(venta.uuid)}
            >
              <span className={estilos.pestanaNombre}>{nombreVisible(venta, indice + 1)}</span>
              <span className={estilos.pestanaDetalle}>
                {venta.tipo === 'fiado' ? <span className={estilos.estadoFiado}>Fiado · </span> : null}
                {venta.items.length} {venta.items.length === 1 ? 'producto' : 'productos'} ·{' '}
                {formatearCentimos(aCentimos(venta.monto_total))}
              </span>
            </button>
          )
        })}
      </div>
      {(hayAntes || hayDespues) && (
        <div className={estilos.masOrdenes} data-ai-id="ventas.mas-ordenes">
          <span className={estilos.textoMasOrdenes}>
            {hayDespues ? 'Hay más órdenes a la derecha.' : 'Hay más órdenes a la izquierda.'}
          </span>
          {hayAntes && (
            <Boton aiId="ventas.ordenes-anteriores" variante="discreto" onClick={() => mover(-1)}>
              Ver las de antes
            </Boton>
          )}
          {hayDespues && (
            <Boton aiId="ventas.ordenes-siguientes" variante="discreto" onClick={() => mover(1)}>
              Ver más órdenes
            </Boton>
          )}
        </div>
      )}
    </div>
  )
}
