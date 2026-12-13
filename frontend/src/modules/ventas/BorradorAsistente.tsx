import { useEffect, useRef, useState } from 'react'
import { formatearCentimos, leerMontoEscrito, type ProductoCable } from '../../api/contrato'
import { useDictado } from '../../componentes/asistente/dictado'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { useSesion } from '../../stores/sesion'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloSeccion } from '../../ui/componentes'
import {
  aMilesimas,
  formatearCantidad,
  leerCantidadEscrita,
  montoPorCantidad,
  useInventario,
} from '../inventario/almacen'
import { productoPorNombre } from '../inventario/nombres'
import { useVentas } from './almacen'
import estilos from './BorradorAsistente.module.css'
import { clasificarRespuesta } from './respuestaConfirmacion'

/**
 * La orden que llenó el Asistente (ADR-049): el operador la revisa, corrige lo que haga falta
 * y la guarda. Hasta tocar «Guardar orden» no existe ninguna venta.
 *
 * Cada línea se enlaza con su producto del inventario si el nombre calza
 * (`productoPorNombre`): así descuenta stock y, si el operador no dijo el precio, propone el
 * del inventario. El total lo vuelve a calcular el servidor, como en toda venta.
 */

interface Linea {
  nombre: string
  cantidad: string
  precio: string
}

/** Precio de una línea en céntimos y lo que suma, o null si falta algo */
function calcular(linea: Linea): { milesimas: number; precio: number; monto: number } | null {
  const milesimas = leerCantidadEscrita(linea.cantidad)
  const precio = leerMontoEscrito(linea.precio)
  if (!milesimas || precio === null) return null
  return { milesimas, precio, monto: montoPorCantidad(precio, milesimas) }
}

export function BorradorAsistente() {
  const proyecto = useSesion((estado) => estado.proyecto)
  const borrador = useBorradorAsistente((estado) => estado.borrador)
  const ultimaGuardada = useBorradorAsistente((estado) => estado.ultimaGuardada)
  const descartar = useBorradorAsistente((estado) => estado.descartar)
  const marcarGuardada = useBorradorAsistente((estado) => estado.marcarGuardada)
  const limpiarGuardada = useBorradorAsistente((estado) => estado.limpiarGuardada)
  const productos = useInventario((estado) => estado.productos)
  const proyectoInventario = useInventario((estado) => estado.proyecto)
  const iniciarInventario = useInventario((estado) => estado.iniciar)
  const { abrirOrden, agregarItem, seleccionar } = useVentas()
  const [lineas, setLineas] = useState<Linea[]>([])
  const [nombreOrden, setNombreOrden] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  // Candado inmediato: dos toques (o un «sí» y un toque) seguidos guardan una sola vez
  const enCurso = useRef(false)
  const pedidoDeConfirmacion = useBorradorAsistente((estado) => estado.pedidoDeConfirmacion)
  const confirmacionPorVoz = useBorradorAsistente((estado) => estado.confirmacionPorVoz)
  const botonGuardar = useRef<HTMLButtonElement>(null)
  const [confirmando, setConfirmando] = useState(false)
  const yaPedido = useRef(pedidoDeConfirmacion)

  // El operador pidió guardarla al Asistente (Orden 7): se abre "¿Guardo la venta…?"
  useEffect(() => {
    if (pedidoDeConfirmacion === yaPedido.current) return
    yaPedido.current = pedidoDeConfirmacion
    if (borrador) setConfirmando(true)
  }, [pedidoDeConfirmacion, borrador])

  useEffect(() => {
    // Sin red se usa lo guardado en el dispositivo; si falla, la orden va con texto libre
    if (proyecto && proyectoInventario !== proyecto) void iniciarInventario(proyecto).catch(() => {})
  }, [proyecto, proyectoInventario, iniciarInventario])

  // Cada borrador nuevo vuelve a llenar el formulario, con el precio del inventario si falta
  useEffect(() => {
    if (!borrador) return
    setError(null)
    setNombreOrden(borrador.para ?? '')
    setLineas(
      borrador.items.map((item) => {
        const producto = productoPorNombre(useInventario.getState().productos, item.nombre)
        return {
          nombre: producto?.nombre ?? item.nombre,
          cantidad: item.cantidad,
          precio: item.precio ?? producto?.precio_venta ?? '',
        }
      }),
    )
  }, [borrador?.version]) // eslint-disable-line react-hooks/exhaustive-deps -- solo al llegar uno nuevo

  // El aviso de orden guardada se limpia solo a los 10 s si la persona no lo cierra antes
  useEffect(() => {
    if (!ultimaGuardada || ultimaGuardada.proyecto !== proyecto) return
    const espera = setTimeout(() => limpiarGuardada(), 10_000)
    return () => clearTimeout(espera)
  }, [ultimaGuardada, proyecto, limpiarGuardada])

  if (!borrador || borrador.proyecto !== proyecto) {
    if (ultimaGuardada && ultimaGuardada.proyecto === proyecto) {
      return (
        <div className={estilos.guardada} data-ai-id="ventas.borrador-guardado">
          <Aviso tipo="exito">
            Orden guardada: {ultimaGuardada.resumen}. Ya la ves en tus órdenes abiertas.
          </Aviso>
          <Boton aiId="ventas.borrador-guardado-cerrar" variante="discreto" onClick={limpiarGuardada}>
            Entendido
          </Boton>
        </div>
      )
    }
    return null
  }

  const cambiar = (indice: number, campo: keyof Linea, valor: string) =>
    setLineas((actuales) => actuales.map((l, i) => (i === indice ? { ...l, [campo]: valor } : l)))
  const productoDe = (linea: Linea): ProductoCable | null => productoPorNombre(productos, linea.nombre)
  const total = lineas.reduce((suma, linea) => suma + (calcular(linea)?.monto ?? 0), 0)

  /** Lo que falta para poder guardar, o null si está completa */
  const falta = (): string | null => {
    for (const linea of lineas) {
      if (!linea.nombre.trim()) return 'Falta el nombre de un producto.'
      if (!leerCantidadEscrita(linea.cantidad))
        return `Escribe cuántos de «${linea.nombre}» lleva, por ejemplo 2`
      if (leerMontoEscrito(linea.precio) === null)
        return `Escribe el precio de «${linea.nombre}», por ejemplo 4.80`
    }
    return null
  }

  const guardar = async () => {
    if (enCurso.current) return
    const motivo = falta()
    if (motivo) return setError(motivo)
    enCurso.current = true
    setGuardando(true)
    try {
      const orden = await abrirOrden({ nombreOrden: nombreOrden.trim() || undefined })
      for (const linea of lineas) {
        const cuenta = calcular(linea)
        if (!cuenta) continue
        const producto = productoDe(linea)
        await agregarItem(orden, {
          nombre: producto?.nombre ?? linea.nombre.trim(),
          cantidad: producto ? formatearCantidad(cuenta.milesimas, producto.unidad) : linea.cantidad.trim(),
          centimos: cuenta.monto,
          producto: producto ? { uuid: producto.uuid, milesimas: cuenta.milesimas } : undefined,
        })
      }
      const resumenGuardado = nombreOrden.trim()
        ? `${nombreOrden.trim()} · ${formatearCentimos(total)}`
        : formatearCentimos(total)
      seleccionar(orden)
      setConfirmando(false)
      if (proyecto) {
        marcarGuardada(proyecto, resumenGuardado)
      } else {
        descartar()
      }
    } catch {
      setError('No se pudo guardar la orden. Inténtalo de nuevo.')
    } finally {
      enCurso.current = false
      setGuardando(false)
    }
  }

  return (
    <Tarjeta aiId="ventas.borrador-asistente" className={estilos.tarjeta}>
      {confirmando && (
        <ConfirmarGuardado
          resumen={resumenDeLaOrden(nombreOrden, lineas, total)}
          falta={falta()}
          guardando={guardando}
          escucharAlAbrir={confirmacionPorVoz}
          alConfirmar={() => void guardar()}
          alRevisar={() => {
            setConfirmando(false)
            // El foco vuelve a la orden, no al inicio de la página
            requestAnimationFrame(() => botonGuardar.current?.focus())
          }}
        />
      )}
      <TituloSeccion>El Asistente llenó esta orden</TituloSeccion>
      <Nota>
        Revisa cada producto, corrige lo que haga falta y toca «Guardar orden». Aún no se guardó nada.
      </Nota>
      {error && (
        <Aviso tipo="error" aiId="ventas.borrador-error">
          {error}
        </Aviso>
      )}
      {lineas.map((linea, indice) => {
        const producto = productoDe(linea)
        const cuenta = calcular(linea)
        return (
          <div key={indice} className={estilos.linea} data-ai-id={`ventas.borrador-linea-${indice}`}>
            <div className={estilos.campos}>
              <Campo
                id={`borrador-nombre-${indice}`}
                aiId={`ventas.borrador-nombre-${indice}`}
                etiqueta="Producto"
                valor={linea.nombre}
                alCambiar={(valor) => cambiar(indice, 'nombre', valor)}
              />
              <Campo
                id={`borrador-cantidad-${indice}`}
                aiId={`ventas.borrador-cantidad-${indice}`}
                etiqueta={
                  producto
                    ? `Cantidad (${formatearCantidad(1000, producto.unidad).replace(/^1 /, '')})`
                    : 'Cantidad'
                }
                inputMode="decimal"
                valor={linea.cantidad}
                alCambiar={(valor) => cambiar(indice, 'cantidad', valor)}
              />
              <Campo
                id={`borrador-precio-${indice}`}
                aiId={`ventas.borrador-precio-${indice}`}
                etiqueta="Precio de cada uno (S/)"
                inputMode="decimal"
                valor={linea.precio}
                alCambiar={(valor) => cambiar(indice, 'precio', valor)}
              />
            </div>
            <div className={estilos.accionesCabecera}>
              <span className={estilos.detalle}>
                {producto
                  ? `Del inventario · quedan ${formatearCantidad(aMilesimas(producto.stock_actual), producto.unidad)}`
                  : 'No está en el inventario: se anota como texto'}
                {cuenta && ` · ${formatearCentimos(cuenta.monto)}`}
              </span>
              {lineas.length > 1 && (
                <Boton
                  aiId={`ventas.borrador-quitar-${indice}`}
                  variante="discreto"
                  onClick={() => setLineas((actuales) => actuales.filter((_, pos) => pos !== indice))}
                >
                  Quitar
                </Boton>
              )}
            </div>
          </div>
        )
      })}
      <Campo
        id="borrador-nombre-orden"
        aiId="ventas.borrador-nombre-orden"
        etiqueta="Nombre de la orden (opcional)"
        ayuda="Por ejemplo: Sra. Bertha, Mesa 2"
        valor={nombreOrden}
        alCambiar={setNombreOrden}
      />
      <div className={estilos.pie}>
        <span className={estilos.total}>Total {formatearCentimos(total)}</span>
        <div className={estilos.botones}>
          <Boton
            aiId="ventas.borrador-guardar"
            referencia={botonGuardar}
            deshabilitado={guardando}
            onClick={() => void guardar()}
          >
            {guardando ? 'Guardando…' : 'Guardar orden'}
          </Boton>
          <Boton aiId="ventas.borrador-descartar" variante="discreto" onClick={descartar}>
            Descartar
          </Boton>
        </div>
      </div>
    </Tarjeta>
  )
}

/** "¿Guardo la venta de la Sra. Martha: ½ kg de Arroz Costeño, total S/ 2.10?" desde lo que muestra la tarjeta */
export function resumenDeLaOrden(nombreOrden: string, lineas: Linea[], total: number): string {
  const productos = lineas.map((linea) => `${linea.cantidad.trim()} de ${linea.nombre.trim()}`).join(', ')
  const de = nombreOrden.trim() ? ` de ${nombreOrden.trim()}` : ''
  return `¿Guardo la venta${de}: ${productos}, total ${formatearCentimos(total)}?`
}

/**
 * La confirmación de "guárdala" (Orden 7, enmienda ADR-049). El resumen y el total salen de la
 * tarjeta (lo que la persona ve y pudo corregir), nunca del texto del modelo. «Sí, guardar» es el
 * mismo camino que «Guardar orden». Si la persona pidió guardar hablando, escucha la respuesta sola:
 * «sí» guarda, «no» cierra, y si no entiende no hace nada. Si lo escribió, el micrófono se abre solo
 * con «Responder hablando». Fuera de aquí, un "sí" dicho no guarda nada.
 */
function ConfirmarGuardado({
  resumen,
  falta,
  guardando,
  escucharAlAbrir,
  alConfirmar,
  alRevisar,
}: {
  resumen: string
  falta: string | null
  guardando: boolean
  escucharAlAbrir: boolean
  alConfirmar: () => void
  alRevisar: () => void
}) {
  const [noEntendi, setNoEntendi] = useState(false)
  const botonSi = useRef<HTMLButtonElement>(null)
  const botonRevisar = useRef<HTMLButtonElement>(null)
  const dictado = useDictado({
    alEscuchar: () => {},
    alTerminar: (texto) => {
      const respuesta = clasificarRespuesta(texto)
      setNoEntendi(respuesta === null)
      if (respuesta === 'si' && !falta) alConfirmar()
      if (respuesta === 'no') alRevisar()
    },
  })
  const { soportado, empezar, detener } = dictado

  // Foco en «Sí, guardar» (o en «Revisar» si falta algo) y, si se puede, escucha la respuesta
  useEffect(() => {
    ;(falta ? botonRevisar : botonSi).current?.focus()
    if (soportado && !falta && escucharAlAbrir) empezar()
    return detener
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- solo al abrirse

  return (
    <div className={estilos.fondoConfirmar}>
      <div
        className={estilos.confirmar}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmar-guardado-titulo"
        aria-describedby="confirmar-guardado-resumen"
        data-ai-id="ventas.confirmar-guardado"
      >
        <h2 id="confirmar-guardado-titulo" className={estilos.tituloConfirmar}>
          {falta ? 'Falta algo para guardar' : '¿Guardo la venta?'}
        </h2>
        <p id="confirmar-guardado-resumen" className={estilos.resumenConfirmar}>
          {falta ?? resumen}
        </p>
        {!falta && dictado.escuchando && (
          <p className={estilos.escuchaConfirmar} data-ai-id="ventas.confirmar-escuchando" role="status">
            Te escucho: di «sí» o «no».
          </p>
        )}
        {noEntendi && (
          <p className={estilos.escuchaConfirmar} role="status">
            No te entendí: toca «Sí, guardar» o «No, revisar».
          </p>
        )}
        <div className={estilos.botonesConfirmar}>
          {!falta && (
            <Boton
              aiId="ventas.confirmar-si"
              referencia={botonSi}
              deshabilitado={guardando}
              onClick={alConfirmar}
            >
              {guardando ? 'Guardando…' : 'Sí, guardar'}
            </Boton>
          )}
          <Boton
            aiId="ventas.confirmar-no"
            referencia={botonRevisar}
            variante="secundario"
            onClick={alRevisar}
          >
            {falta ? 'Revisar la orden' : 'No, revisar'}
          </Boton>
          {!falta && soportado && !dictado.escuchando && (
            <Boton aiId="ventas.confirmar-hablar" variante="discreto" onClick={empezar}>
              Responder hablando
            </Boton>
          )}
        </div>
      </div>
    </div>
  )
}
