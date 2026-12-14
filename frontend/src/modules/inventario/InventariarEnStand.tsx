import { useEffect, useState, type FormEvent } from 'react'
import { pedir } from '../../api/cliente'
import type {
  CompletarPendienteEntradaCable,
  PendienteInventariarCable,
  ProductoCable,
  UbicacionCable,
} from '../../api/contrato'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloSeccion } from '../../ui/componentes'
import { EscanearCodigo } from '../perifericos/EscanearCodigo'
import { esCodigoStand } from '../perifericos/validarCodigo'
import { aCantidad, formatearCantidad, leerCantidadEscrita, useInventario } from './almacen'
import estilos from './Inventario.module.css'

/**
 * Guía paso a paso para inventariar un producto en un stand o puesto concreto:
 * 1) Escanear el QR del stand (MP-UB-…) o elegirlo tocando (diferenciando P1 vs P2).
 * 2) Si el producto tiene código de barras por unidad, escanear cada unidad (+1 automático);
 *    si no tiene código o se mide a granel, validar ingresando la cantidad.
 * 3) Indicar opcionalmente la fecha de caducidad propia de ese lote.
 */
export function InventariarEnStand({
  producto,
  pendiente = null,
  alCompletar,
  alTerminar,
  enModal = false,
}: {
  producto: ProductoCable
  pendiente?: PendienteInventariarCable | null
  alCompletar?: (producto: ProductoCable) => void
  alTerminar: () => void
  enModal?: boolean
}) {
  const ingreso = useInventario((estado) => estado.ingreso)
  const cargar = useInventario((estado) => estado.cargar)
  const [lugares, setLugares] = useState<UbicacionCable[]>([])
  const [ubicacionUuid, setUbicacionUuid] = useState<string>(pendiente?.destino_uuid ?? '')
  const [cantidadTexto, setCantidadTexto] = useState(pendiente?.cantidad_sugerida ?? '')
  const [regaloTexto, setRegaloTexto] = useState('')
  const [escaneados, setEscaneados] = useState(0)
  const [venceEl, setVenceEl] = useState(pendiente?.vence_el ?? '')
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [avisoCodigo, setAvisoCodigo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)

  useEffect(() => {
    setUbicacionUuid(pendiente?.destino_uuid ?? '')
    setCantidadTexto(pendiente?.cantidad_sugerida ?? '')
    setVenceEl(pendiente?.vence_el ?? '')
    setRegaloTexto('')
    setEscaneados(0)
    setError(null)
  }, [
    pendiente?.uuid,
    pendiente?.destino_uuid,
    pendiente?.cantidad_sugerida,
    pendiente?.vence_el,
    producto.uuid,
  ])

  useEffect(() => {
    pedir<UbicacionCable[]>('GET', '/api/inventario/ubicaciones')
      .then((lista) => {
        const activos = lista.filter((u) => u.activa)
        setLugares(activos)
        if (!pendiente?.destino_uuid && activos.length === 1) setUbicacionUuid(activos[0].uuid)
      })
      .catch(() => setLugares([]))
  }, [pendiente?.destino_uuid])

  const nombreLugar = (lugar: UbicacionCable): string => {
    if (lugar.nivel === 'puesto') return `${lugar.corto} · ${lugar.nombre}`
    const padre = lugares.find((u) => u.uuid === lugar.puesto_uuid)
    return padre ? `${lugar.corto} · ${lugar.nombre} (${padre.nombre})` : `${lugar.corto} · ${lugar.nombre}`
  }

  const escanearStand = (codigo: string) => {
    setError(null)
    if (!esCodigoStand(codigo)) {
      setError('Ese código es de un producto, no el QR de un stand o puesto.')
      return
    }
    const limpio = codigo.trim().toUpperCase()
    const hallado = lugares.find((u) => u.codigo.toUpperCase() === limpio || u.corto.toUpperCase() === limpio)
    if (!hallado) {
      setError(`El código «${codigo}» no corresponde a ningún stand o puesto activo.`)
      return
    }
    setUbicacionUuid(hallado.uuid)
  }

  const escanearUnidad = (codigo: string) => {
    setError(null)
    const limpio = codigo.trim()
    if (!producto.codigo_barras) return
    if (esCodigoStand(limpio)) {
      setAvisoCodigo('Escaneaste el QR de un stand; aquí escanea el código de barras del producto.')
      return
    }
    if (limpio !== producto.codigo_barras.trim()) {
      setAvisoCodigo(`El código leído (${limpio}) no coincide con «${producto.nombre}».`)
      return
    }
    setAvisoCodigo(null)
    const base = leerCantidadEscrita(cantidadTexto) ?? 0
    const nuevo = base + 1000
    setCantidadTexto(aCantidad(nuevo))
    setEscaneados((n) => n + 1)
  }

  const guardar = async (evento: FormEvent) => {
    evento.preventDefault()
    setError(null)
    if (lugares.length > 0 && !ubicacionUuid) {
      return setError('Escanea o elige primero el stand donde vas a ubicar este lote.')
    }
    const milesimas = leerCantidadEscrita(cantidadTexto)
    if (!milesimas) return setError('Escribe o escanea cuántas unidades entran a este stand.')
    if (pendiente) {
      const regaloLimpio = regaloTexto.trim()
      const regaloMilesimas = regaloLimpio ? leerCantidadEscrita(regaloLimpio) : 0
      if (regaloLimpio && !regaloMilesimas) {
        return setError('Escribe una cantidad válida de regalo o déjalo vacío.')
      }
      setGuardando(true)
      try {
        const cuerpo: CompletarPendienteEntradaCable = {
          cantidad: aCantidad(milesimas),
          cantidad_regalo: regaloMilesimas ? aCantidad(regaloMilesimas) : null,
          ubicacion_uuid: ubicacionUuid || null,
          vence_el: venceEl || null,
          producto_uuid: producto.uuid,
          nota: nota.trim() || null,
        }
        const actualizado = await pedir<ProductoCable>(
          'POST',
          `/api/inventario/pendientes/${pendiente.uuid}/completar`,
          cuerpo,
        )
        await cargar().catch(() => {})
        setHecho(`Regularizado: ${formatearCantidad(milesimas, producto.unidad)} de ${producto.nombre}.`)
        alCompletar?.(actualizado)
        alTerminar()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo completar el pendiente.')
      } finally {
        setGuardando(false)
      }
      return
    }
    void ingreso(
      producto.uuid,
      milesimas,
      'stock_inicial',
      ubicacionUuid || null,
      nota.trim() || 'Inventariado en stand',
      venceEl || null,
    )
    setHecho(`Inventariado: ${formatearCantidad(milesimas, producto.unidad)} de ${producto.nombre}.`)
    alTerminar()
  }

  const usaEscanerPorUnidad = Boolean(producto.codigo_barras) && producto.unidad === 'unidad'
  const unidadMedida = producto.unidad

  const formulario = (
    <form className={estilos.formulario} onSubmit={guardar} data-ai-id="inventario.inventariar-form">
      {!enModal && (
        <TituloSeccion>
          {pendiente
            ? `Ubicar compra: ${producto.nombre} (${pendiente.proveedor_nombre})`
            : `Inventariar: ${producto.nombre}`}
        </TituloSeccion>
      )}
      {pendiente?.cantidad_pedida && (
        <Nota>{`Pedido registrado: ${pendiente.cantidad_pedida}. Confirma cuánto ingresas y agrega si vino regalo.`}</Nota>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {avisoCodigo && <Aviso tipo="pendiente">{avisoCodigo}</Aviso>}
      {hecho && <Aviso tipo="exito">{hecho}</Aviso>}

      <div className={estilos.bloque} data-ai-id="inventario.inv-ubicacion">
        <div className={estilos.fila}>
          <span className={estilos.pregunta}>1. Stand o puesto</span>
          <EscanearCodigo
            aiId="inventario.inv-escanear-stand"
            etiqueta="Escanear QR del stand"
            tipoEsperado="stand"
            alEncontrar={escanearStand}
          />
        </div>
        {lugares.length === 0 ? (
          <Nota>Se guardará en el puesto principal al sincronizar.</Nota>
        ) : (
          <div className={estilos.opciones}>
            {lugares.map((lugar) => (
              <Boton
                key={lugar.uuid}
                aiId={`inventario.inv-lugar-${lugar.corto}`}
                variante="secundario"
                presionado={ubicacionUuid === lugar.uuid}
                onClick={() => setUbicacionUuid(lugar.uuid)}
              >
                {nombreLugar(lugar)}
              </Boton>
            ))}
          </div>
        )}
      </div>

      <div className={estilos.bloque} data-ai-id="inventario.inv-conteo">
        <span className={estilos.pregunta}>2. Cantidad en este stand</span>
        {usaEscanerPorUnidad ? (
          <div className={estilos.acciones}>
            <Nota>{`Código del producto: ${producto.codigo_barras}. Escanea cada unidad para sumar:`}</Nota>
            <EscanearCodigo
              aiId="inventario.inv-escanear-unidad"
              etiqueta="Escanear unidad del producto"
              tipoEsperado="producto"
              mantenerAbierto
              resumenContinuo={`Escaneados ahora: ${escaneados} ${escaneados === 1 ? 'unidad' : 'unidades'}`}
              alEncontrar={escanearUnidad}
            />
          </div>
        ) : (
          <Nota>
            {producto.codigo_barras
              ? 'Producto a granel: escribe la cantidad medida que ingresa a este stand.'
              : 'Este producto no tiene código de barras: valida e ingresa la cantidad manualmente.'}
          </Nota>
        )}
        <Campo
          id="inv-cantidad"
          aiId="inventario.inv-cantidad"
          etiqueta={`Cantidad (${unidadMedida})`}
          ayuda={usaEscanerPorUnidad ? 'También puedes ajustarla a mano' : 'Obligatorio'}
          valor={cantidadTexto}
          alCambiar={setCantidadTexto}
          inputMode="decimal"
        />
        <Nota>Datos opcionales:</Nota>
        <div className={estilos.filaCampos}>
          <Campo
            id="inv-vence"
            aiId="inventario.inv-vence"
            etiqueta="Fecha de caducidad de este lote"
            ayuda="Opcional: cada lote puede tener su propia fecha"
            type="date"
            valor={venceEl}
            alCambiar={setVenceEl}
          />
          {pendiente && (
            <Campo
              id="inv-regalo"
              aiId="inventario.inv-regalo"
              etiqueta="¿Vino regalo o yapa del proveedor?"
              ayuda="Opcional: se registra aparte como bonificación sin costo"
              valor={regaloTexto}
              alCambiar={setRegaloTexto}
              inputMode="decimal"
            />
          )}
        </div>
        <Campo
          id="inv-nota"
          aiId="inventario.inv-nota"
          etiqueta="Nota"
          ayuda="Opcional: lote o detalle"
          valor={nota}
          alCambiar={setNota}
          maxLength={200}
        />
      </div>

      <div className={estilos.acciones}>
        <Boton aiId="inventario.inv-guardar" tipo="submit" deshabilitado={guardando}>
          {guardando ? 'Guardando…' : 'Guardar inventariado'}
        </Boton>
        <Boton aiId="inventario.inv-cancelar" variante="discreto" onClick={alTerminar}>
          Cancelar
        </Boton>
      </div>
    </form>
  )
  return enModal ? (
    formulario
  ) : (
    <Tarjeta aiId="inventario.inventariar-tarjeta" className={estilos.tarjeta}>
      {formulario}
    </Tarjeta>
  )
}
