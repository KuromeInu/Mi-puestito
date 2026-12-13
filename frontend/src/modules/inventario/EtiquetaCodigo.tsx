import { useState } from 'react'
import type { ProductoCable } from '../../api/contrato'
import { Boton, Nota, Tarjeta, TituloSeccion } from '../../ui/componentes'
import { esCodigoInterno, generarCodigoInterno, patronBarrasCode128B, patronBarrasEan13 } from './codigos'
import estilos from './Inventario.module.css'

const ZONA_QUIETA = 10
const ALTO_BARRAS = 38

/** Dibuja un código EAN-13 (o Code 128B de respaldo) en SVG con zonas quietas reglamentarias. */
export function CodigoBarrasSvg({ codigo }: { codigo: string }) {
  const bits = patronBarrasEan13(codigo) ?? patronBarrasCode128B(codigo)
  if (!bits) return <Nota>{codigo}</Nota>

  const anchoTotal = bits.length + ZONA_QUIETA * 2
  const barras: { x: number; w: number }[] = []
  let i = 0
  while (i < bits.length) {
    if (bits[i] === '1') {
      const inicio = i
      while (i < bits.length && bits[i] === '1') i += 1
      barras.push({ x: inicio + ZONA_QUIETA, w: i - inicio })
    } else {
      i += 1
    }
  }

  return (
    <div className={estilos.barcodeCaja}>
      <svg
        viewBox={`0 0 ${anchoTotal} ${ALTO_BARRAS}`}
        className={estilos.barcodeSvg}
        role="img"
        aria-label={`Código de barras ${codigo}`}
      >
        <rect x={0} y={0} width={anchoTotal} height={ALTO_BARRAS} fill="var(--color-superficie)" />
        {barras.map((b, idx) => (
          <rect key={idx} x={b.x} y={2} width={b.w} height={ALTO_BARRAS - 4} fill="var(--color-tinta)" />
        ))}
      </svg>
      <span className={estilos.barcodeTexto}>{codigo}</span>
    </div>
  )
}

/**
 * Vista imprimible de códigos de barras: muestra los códigos de los productos y opcionalmente
 * etiquetas comodín internas (prefijo 200...) para pegar en artículos que llegan sin etiqueta.
 */
export function VistaEtiquetasCodigos({
  productos,
  alVolver,
}: {
  productos: ProductoCable[]
  alVolver: () => void
}) {
  const [incluirComodines, setIncluirComodines] = useState(true)
  const conCodigo = productos.filter((p) => Boolean(p.codigo_barras?.trim()))
  const comodines = incluirComodines
    ? generarCodigoInterno(
        productos.map((p) => p.codigo_barras),
        4,
      )
    : []

  return (
    <section className={estilos.bloqueEtiquetas}>
      <div className={`${estilos.acciones} ${estilos.noImprimir}`}>
        <Boton aiId="inventario.imprimir-etiquetas" onClick={() => window.print()}>
          Imprimir etiquetas
        </Boton>
        <Boton
          aiId="inventario.etiquetas-comodines"
          variante="secundario"
          presionado={incluirComodines}
          onClick={() => setIncluirComodines(!incluirComodines)}
        >
          Incluir etiquetas comodín para improvisar
        </Boton>
        <Boton aiId="inventario.cerrar-etiquetas" variante="discreto" onClick={alVolver}>
          Volver a productos
        </Boton>
      </div>

      <div className={estilos.noImprimir}>
        <Nota>
          {conCodigo.length > 0
            ? 'Recorta las etiquetas y pégalas en el envase o en la gaveta de cada producto sin código.'
            : 'Ningún producto tiene código todavía: usa estas etiquetas comodín para improvisar en el puesto.'}
        </Nota>
      </div>

      <Tarjeta aiId="inventario.etiquetas" className={estilos.tarjeta}>
        <div className={estilos.noImprimir}>
          <TituloSeccion>Etiquetas de códigos de barras</TituloSeccion>
        </div>
        <div className={estilos.etiquetasCodigos}>
          {conCodigo.map((prod) => {
            const code = prod.codigo_barras?.trim() ?? ''
            return (
              <figure
                key={prod.uuid}
                className={estilos.etiquetaCodigo}
                data-ai-id={`inventario.etiqueta-${prod.uuid}`}
              >
                <strong className={estilos.etiquetaNombre}>{prod.nombre}</strong>
                {esCodigoInterno(code) && (
                  <span className={estilos.etiquetaTipo}>Código interno del puesto</span>
                )}
                <CodigoBarrasSvg codigo={code} />
              </figure>
            )
          })}
          {comodines.map((codigo, indice) => (
            <figure
              key={codigo}
              className={estilos.etiquetaCodigo}
              data-ai-id={`inventario.etiqueta-comodin-${indice + 1}`}
            >
              <strong className={estilos.etiquetaNombre}>Artículo nuevo: _______________</strong>
              <span className={estilos.etiquetaTipo}>Comodín interno · escanéalo al crear</span>
              <CodigoBarrasSvg codigo={codigo} />
            </figure>
          ))}
        </div>
      </Tarjeta>
    </section>
  )
}
