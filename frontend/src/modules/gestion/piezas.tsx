import { useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import type { ProductoCable, UbicacionCable } from '../../api/contrato'
import { useNavegacion } from '../../stores/navegacion'
import { Boton, Campo, Nota } from '../../ui/componentes'
import { aMilesimas, formatearCantidad } from '../inventario/almacen'
import { EscanearCodigo } from '../perifericos/EscanearCodigo'
import { esCodigoStand } from '../perifericos/validarCodigo'
import { nombreDeLugar } from './almacen'
import estilos from './Gestion.module.css'

/**
 * Piezas que comparten las pantallas de Gestionar: elegir un lugar, elegir un producto
 * y dibujar el QR de un puesto o estante. Todo con texto; nada se elige con un ícono solo.
 */

export function ElegirLugar({
  id,
  pregunta,
  lugares,
  todas,
  elegido,
  alElegir,
  excluir,
}: {
  id: string
  pregunta: string
  lugares: UbicacionCable[]
  todas: UbicacionCable[]
  elegido: string | null
  alElegir: (uuid: string) => void
  excluir?: string | null
}) {
  const opciones = lugares.filter((u) => u.activa && u.uuid !== excluir)
  const [noEs, setNoEs] = useState<string | null>(null)
  // El QR de la etiqueta trae el código fijo ("MP-UB-0003"); también vale el corto escrito ("P1-E03")
  const escaneado = (codigo: string) => {
    if (!esCodigoStand(codigo)) {
      setNoEs('Ese código es de un producto, no de un stand o puesto.')
      return
    }
    const lugar = opciones.find((u) => u.codigo === codigo || u.corto.toLowerCase() === codigo.toLowerCase())
    setNoEs(lugar ? null : `El código «${codigo}» no es de ninguno de estos lugares.`)
    if (lugar) alElegir(lugar.uuid)
  }
  return (
    <fieldset className={estilos.grupo} data-ai-id={`${id}.lugares`}>
      <legend className={estilos.pregunta}>{pregunta}</legend>
      <div className={estilos.acciones}>
        <EscanearCodigo
          aiId={`${id}.escanear-lugar`}
          etiqueta="Escanear el QR del lugar"
          tipoEsperado="stand"
          alEncontrar={escaneado}
        />
      </div>
      {noEs && <Nota>{noEs}</Nota>}
      <div className={estilos.opciones}>
        {opciones.map((lugar) => (
          <Boton
            key={lugar.uuid}
            aiId={`${id}.lugar-${lugar.corto}`}
            variante="secundario"
            presionado={elegido === lugar.uuid}
            onClick={() => alElegir(lugar.uuid)}
          >
            {nombreDeLugar(lugar, todas)}
          </Boton>
        ))}
      </div>
      {opciones.length === 0 && (
        <>
          <Nota>Aún no hay lugares: créalos en «Puestos y estantes».</Nota>
          <Boton
            aiId={`${id}.ir-puestos`}
            variante="secundario"
            onClick={() => useNavegacion.getState().irA('puestos')}
          >
            Ir a Puestos y estantes
          </Boton>
        </>
      )}
    </fieldset>
  )
}

/** Buscar un producto por nombre o código de barras y tocarlo */
export function ElegirProducto({
  id,
  productos,
  elegido,
  alElegir,
}: {
  id: string
  productos: ProductoCable[]
  elegido: ProductoCable | null
  alElegir: (producto: ProductoCable | null) => void
}) {
  const [buscar, setBuscar] = useState('')
  const encontrados = useMemo(() => {
    const texto = buscar.trim().toLowerCase()
    if (!texto) return productos.slice(0, 6)
    return productos
      .filter((p) => p.nombre.toLowerCase().includes(texto) || p.codigo_barras === buscar.trim())
      .slice(0, 8)
  }, [buscar, productos])

  if (elegido) {
    return (
      <div className={estilos.elegido} data-ai-id={`${id}.producto-elegido`}>
        <span>
          <strong>{elegido.nombre}</strong> · hay{' '}
          {formatearCantidad(aMilesimas(elegido.stock_actual), elegido.unidad)} en total
        </span>
        <Boton aiId={`${id}.cambiar-producto`} variante="discreto" onClick={() => alElegir(null)}>
          Cambiar producto
        </Boton>
      </div>
    )
  }
  return (
    <div className={estilos.grupo}>
      <Campo
        id={`${id}-buscar`}
        aiId={`${id}.buscar-producto`}
        etiqueta="¿Qué producto?"
        ayuda="Escribe parte del nombre, escanea o pasa el código de barras"
        valor={buscar}
        alCambiar={setBuscar}
        autoComplete="off"
      />
      <div className={estilos.acciones}>
        <EscanearCodigo
          aiId={`${id}.escanear-producto`}
          etiqueta="Escanear el código"
          tipoEsperado="producto"
          alEncontrar={(codigo) => {
            if (esCodigoStand(codigo)) return
            // Un solo producto con ese código: se elige de una vez; si no, queda buscado
            const conEseCodigo = productos.filter((p) => p.codigo_barras === codigo)
            if (conEseCodigo.length === 1) alElegir(conEseCodigo[0])
            else setBuscar(codigo)
          }}
        />
      </div>
      <div className={estilos.opciones}>
        {encontrados.map((producto) => (
          <Boton
            key={producto.uuid}
            aiId={`${id}.producto-${producto.uuid}`}
            variante="secundario"
            onClick={() => alElegir(producto)}
          >
            {producto.nombre}
          </Boton>
        ))}
      </div>
      {(productos.length === 0 || (buscar.trim() && encontrados.length === 0)) && (
        <>
          <Nota>
            {productos.length === 0
              ? 'Todavía no tienes productos registrados. Créalos primero en «Productos».'
              : 'No hay un producto con ese nombre. Regístralo primero en «Productos».'}
          </Nota>
          <Boton
            aiId={`${id}.ir-productos`}
            variante="secundario"
            onClick={() => useNavegacion.getState().irA('inventario')}
          >
            Ir a Productos
          </Boton>
        </>
      )}
    </div>
  )
}

/**
 * El QR de un puesto o estante, en SVG. Lleva solo el código fijo ("MP-UB-0003", ADR-060):
 * no cambia si el estante se mueve ni depende de la red. Debajo, el texto para personas.
 */
export function CodigoQR({ ubicacion, todas }: { ubicacion: UbicacionCable; todas: UbicacionCable[] }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(ubicacion.codigo, 'Alphanumeric')
    qr.make()
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
  }, [ubicacion.codigo])
  return (
    <figure className={estilos.etiqueta} data-ai-id={`puestos.qr-${ubicacion.corto}`}>
      {/* El SVG lo genera la librería a partir del código: no contiene texto del usuario */}
      <div className={estilos.qr} dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption>
        <strong>{nombreDeLugar(ubicacion, todas)}</strong>
        <span className={estilos.codigo}>{ubicacion.codigo}</span>
      </figcaption>
    </figure>
  )
}
