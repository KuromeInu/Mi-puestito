import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { SinConexion, pedir } from '../../api/cliente'
import {
  aCentimos,
  aSoles,
  leerMontoEscrito,
  type CausaSalida,
  type MovimientoCable,
  type PendienteInventariarCable,
  type ProductoCable,
  type ProductoWebCable,
  type SugerenciaNegativoCable,
  type Unidad,
} from '../../api/contrato'
import { OperacionesRetenidas } from '../../componentes/sincronizacion/EstadoSincronizacion'
import { useSesion } from '../../stores/sesion'
import { useNavegacion } from '../../stores/navegacion'
import { usePuesto } from '../../stores/puesto'
import { Aviso, Boton, Campo, Monto, Nota, Tarjeta, TituloPagina, TituloSeccion } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import { useDictado } from '../../componentes/asistente/dictado'
import { senalar } from '../../componentes/asistente/senalar'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { aMilesimas, formatearCantidad, leerCantidadEscrita, useInventario } from './almacen'
import { CAUSAS_SALIDA, NOMBRE_CAUSA } from './causas'
import { productoPorNombre } from './nombres'
import { InventariarEnStand } from './InventariarEnStand'
import { KardexDiario } from './KardexDiario'
import { VistaEtiquetasCodigos } from './EtiquetaCodigo'
import { siguienteCodigoInterno } from './codigos'
import estilos from './Inventario.module.css'
import { Pantalla } from '../../ui/Pantalla'
import { EscanearCodigo } from '../perifericos/EscanearCodigo'
import { TomarFoto } from '../perifericos/TomarFoto'
import { esCodigoProductoInterno, esCodigoStand } from '../perifericos/validarCodigo'

/**
 * Inventario: cuánto hay de cada producto (docs/03-modulos/Modulo-Inventario.md). El stock
 * no se escribe a mano: se cuenta lo que hay ("Contar lo que hay") y el servidor calcula
 * la diferencia; las ventas y las compras recibidas lo mueven solas (ADR-031).
 */

const UNIDADES: { clave: Unidad; nombre: string }[] = [
  { clave: 'unidad', nombre: 'Por unidad' },
  { clave: 'kg', nombre: 'Por kilo' },
  { clave: 'litro', nombre: 'Por litro' },
]

const MOTIVOS: Record<MovimientoCable['motivo'], string> = {
  venta: 'Venta',
  anulacion_venta: 'Venta anulada',
  compra: 'Llegó en un pedido',
  ajuste: 'Conteo',
  merma: 'Salida sin venta',
  ingreso: 'Ingreso sin compra',
  traslado: 'Traslado',
}

const NOMBRE_UNIDAD_SUELTA: Record<Unidad, string> = { unidad: 'unidad', kg: 'kilo', litro: 'litro' }

/** "2026-11-24" → "24 nov.": el día peruano, sin hora (D-22) */
function fechaCorta(dia: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    day: 'numeric',
    month: 'short',
    timeZone: 'America/Lima',
  }).format(new Date(`${dia}T12:00:00-05:00`))
}

interface ProductoLlenado {
  codigo: string
  nombre: string
  unidad: Unidad
  precio: string
  stock: string
  minimo: string
  vence: boolean
  version: number
}

function clasificarRespuestaSiNo(texto: string): 'si' | 'no' | null {
  const limpio = texto.trim().toLowerCase()
  if (/^(?:no|cancela|cancelar|revisar|todavía no|aún no|espera)\b/.test(limpio)) return 'no'
  if (/^(?:s[ií]|dale|claro|listo|confirmo|gu[aá]rdalo|guardar)\b/.test(limpio)) return 'si'
  return null
}

function NuevoProducto({
  alTerminar,
  llenado,
  enModal = false,
}: {
  alTerminar: (nombreCreado?: string) => void
  llenado?: ProductoLlenado | null
  enModal?: boolean
}) {
  const proyecto = useSesion((estado) => estado.proyecto)
  const productos = useInventario((estado) => estado.productos)
  const crear = useInventario((estado) => estado.crear)
  const marcarProductoPendiente = useBorradorAsistente((estado) => estado.marcarProductoPendiente)
  const limpiarProductoPendiente = useBorradorAsistente((estado) => estado.limpiarProductoPendiente)
  const marcarProductoGuardado = useBorradorAsistente((estado) => estado.marcarProductoGuardado)
  const pedidoConfirmacionProducto = useBorradorAsistente((estado) => estado.pedidoConfirmacionProducto)
  const confirmacionProductoPorVoz = useBorradorAsistente((estado) => estado.confirmacionProductoPorVoz)
  const [codigo, setCodigo] = useState(llenado?.codigo ?? '')
  const [nombre, setNombre] = useState(llenado?.nombre ?? '')
  const [unidad, setUnidad] = useState<Unidad>(llenado?.unidad ?? 'unidad')
  const [precio, setPrecio] = useState(llenado?.precio ?? '')
  const [stock, setStock] = useState(llenado?.stock ?? '')
  const [minimo, setMinimo] = useState(llenado?.minimo ?? '')
  const [vence, setVence] = useState(llenado?.vence ?? false)
  const [foto, setFoto] = useState<string | null>(null)
  const [buscandoWeb, setBuscandoWeb] = useState(false)
  const [errorRedWeb, setErrorRedWeb] = useState(false)
  const [sugerenciaWeb, setSugerenciaWeb] = useState<ProductoWebCable | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [noEntendi, setNoEntendi] = useState(false)
  const yaPedido = useRef(pedidoConfirmacionProducto)

  const codigoLimpio = codigo.trim()
  const codigoEsStand = Boolean(codigoLimpio) && esCodigoStand(codigoLimpio)
  const codigoEsInterno = Boolean(codigoLimpio) && esCodigoProductoInterno(codigoLimpio)
  const existentePorCodigo = codigoLimpio
    ? productos.find((p) => p.codigo_barras?.trim() === codigoLimpio)
    : undefined

  const consultarWeb = async (valorCodigo: string) => {
    const limpio = valorCodigo.trim().slice(0, 32)
    if (!limpio) return
    if (esCodigoStand(limpio)) {
      setSugerenciaWeb(null)
      setErrorRedWeb(false)
      setError(
        'Ese código es de un stand o puesto, no de un producto. Escribe o escanea el código de barras del producto.',
      )
      return
    }
    if (esCodigoProductoInterno(limpio)) {
      setSugerenciaWeb(null)
      setErrorRedWeb(false)
      return
    }
    setError(null)
    setErrorRedWeb(false)
    setBuscandoWeb(true)
    setSugerenciaWeb(null)
    try {
      const resultado = await pedir<ProductoWebCable>(
        'GET',
        `/api/inventario/codigo/${encodeURIComponent(limpio)}`,
      )
      setSugerenciaWeb(resultado)
    } catch {
      setErrorRedWeb(true)
      setSugerenciaWeb({
        encontrado: false,
        codigo: limpio,
        nombre: null,
        unidad: 'unidad',
        foto: null,
        fuente: null,
      })
    } finally {
      setBuscandoWeb(false)
    }
  }

  useEffect(() => {
    if (llenado?.codigo) void consultarWeb(llenado.codigo)
  }, [llenado?.version]) // eslint-disable-line react-hooks/exhaustive-deps -- solo al abrir la ficha asistida con código

  useEffect(() => {
    if (!llenado || !proyecto) {
      limpiarProductoPendiente()
      return
    }
    marcarProductoPendiente(proyecto, nombre.trim())
  }, [llenado, proyecto, nombre, marcarProductoPendiente, limpiarProductoPendiente])

  useEffect(() => () => limpiarProductoPendiente(), [limpiarProductoPendiente])

  useEffect(() => {
    if (pedidoConfirmacionProducto === yaPedido.current) return
    yaPedido.current = pedidoConfirmacionProducto
    setNoEntendi(false)
    setConfirmando(true)
  }, [pedidoConfirmacionProducto])

  const ejecutarGuardado = () => {
    setError(null)
    if (codigoEsStand) {
      setConfirmando(false)
      return setError(
        'Ese código es de un stand o puesto, no de un producto. Escanea el código de barras del producto.',
      )
    }
    const limpio = nombre.trim()
    if (!limpio) {
      setConfirmando(false)
      return setError('Escribe el nombre del producto.')
    }
    if (productos.some((p) => p.nombre.toLowerCase() === limpio.toLowerCase())) {
      setConfirmando(false)
      return setError(`Ya existe un producto llamado «${limpio}».`)
    }
    const centimos = precio.trim() ? leerMontoEscrito(precio) : null
    if (precio.trim() && !centimos) {
      setConfirmando(false)
      return setError('Escribe el precio en soles, por ejemplo 3.50')
    }
    const stockInicial = stock.trim() ? leerCantidadEscrita(stock) : null
    if (stock.trim() && stockInicial === null) {
      setConfirmando(false)
      return setError('Escribe cuánto hay con números, por ejemplo 12')
    }
    const stockMinimo = minimo.trim() ? leerCantidadEscrita(minimo) : null
    if (minimo.trim() && stockMinimo === null) {
      setConfirmando(false)
      return setError('Escribe el mínimo con números, por ejemplo 5')
    }
    void crear({
      nombre: limpio,
      unidad,
      precioVenta: centimos ? aSoles(centimos) : undefined,
      stockInicial: stockInicial ?? undefined,
      stockMinimo: stockMinimo ?? undefined,
      tieneVencimiento: vence,
      codigoBarras: codigoLimpio || undefined,
      foto,
    })
    if (llenado && proyecto) marcarProductoGuardado(proyecto, limpio)
    else limpiarProductoPendiente()
    alTerminar(limpio)
  }

  const dictadoConfirmacion = useDictado({
    alEscuchar: () => {},
    alTerminar: (texto) => {
      const respuesta = clasificarRespuestaSiNo(texto)
      setNoEntendi(respuesta === null)
      if (respuesta === 'si') ejecutarGuardado()
      if (respuesta === 'no') setConfirmando(false)
    },
  })
  const { soportado: vozSoportada, empezar: empezarEscucha, detener: detenerEscucha } = dictadoConfirmacion

  useEffect(() => {
    if (!confirmando) {
      detenerEscucha()
      return
    }
    if (vozSoportada && confirmacionProductoPorVoz) empezarEscucha()
    return detenerEscucha
  }, [confirmando, confirmacionProductoPorVoz, vozSoportada, empezarEscucha, detenerEscucha])

  const guardar = (evento: FormEvent) => {
    evento.preventDefault()
    ejecutarGuardado()
  }

  const contenido = (
    <form className={estilos.formulario} onSubmit={guardar} data-ai-id="inventario.nuevo">
      {!enModal && <TituloSeccion>Nuevo producto</TituloSeccion>}
      {llenado && (
        <Aviso tipo="info" aiId="inventario.nuevo-asistente">
          El Asistente llenó esta ficha. Revísala, toma foto o ajusta lo que falte, y toca «Guardar producto».
        </Aviso>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {/* Primero el código de barras para consultar datos y validar antes de llenar a mano */}
      <div className={estilos.filaBuscar}>
        <Campo
          id="prod-codigo"
          aiId="inventario.codigo-barras"
          etiqueta="Código de barras"
          ayuda="Opcional: cámara, lector o a mano"
          valor={codigo}
          alCambiar={(valor) => {
            setCodigo(valor)
            setSugerenciaWeb(null)
            setErrorRedWeb(false)
          }}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter' && codigoLimpio && !nombre.trim()) {
              evento.preventDefault()
              void consultarWeb(codigoLimpio)
            }
          }}
          maxLength={32}
          inputMode="numeric"
        />
        <EscanearCodigo
          aiId="inventario.escanear-codigo"
          etiqueta="Escanear el código"
          tipoEsperado="producto"
          alEncontrar={(leido) => {
            const limpio = leido.slice(0, 32)
            setCodigo(limpio)
            void consultarWeb(limpio)
          }}
        />
        <Boton
          aiId="inventario.buscar-codigo-web"
          variante="secundario"
          deshabilitado={!codigoLimpio || buscandoWeb || codigoEsStand}
          onClick={() => void consultarWeb(codigo)}
        >
          {buscandoWeb ? 'Buscando…' : 'Buscar datos'}
        </Boton>
        <Boton
          aiId="inventario.generar-codigo"
          variante="secundario"
          onClick={() => {
            setCodigo(siguienteCodigoInterno(productos.map((p) => p.codigo_barras)))
            setSugerenciaWeb(null)
            setErrorRedWeb(false)
            setError(null)
          }}
        >
          Generar código interno
        </Boton>
      </div>
      {buscandoWeb && (
        <Nota data-ai-id="inventario.buscando-web">Buscando el código en catálogos de internet…</Nota>
      )}
      {codigoEsStand && (
        <Aviso tipo="error" aiId="inventario.codigo-es-stand">
          Ese código es de un stand o puesto, no de un producto. Escanea el código de barras del producto.
        </Aviso>
      )}
      {codigoEsInterno && !codigoEsStand && (
        <Nota data-ai-id="inventario.codigo-interno">Código interno propio: no se busca en internet.</Nota>
      )}
      {existentePorCodigo && (
        <Aviso tipo="pendiente" aiId="inventario.codigo-duplicado">
          {`Ya tienes un producto con este código: «${existentePorCodigo.nombre}».`}
        </Aviso>
      )}
      {sugerenciaWeb &&
        (sugerenciaWeb.encontrado ? (
          <div className={estilos.validacionWeb} data-ai-id="inventario.validacion-web">
            {sugerenciaWeb.foto && (
              <img
                src={sugerenciaWeb.foto}
                alt={sugerenciaWeb.nombre ?? 'Producto sugerido'}
                className={estilos.fotoMini}
              />
            )}
            <div className={estilos.validacionTexto}>
              <strong>{sugerenciaWeb.nombre}</strong>
              <Nota>{`¿Es este producto? (${sugerenciaWeb.fuente ?? 'Web'})`}</Nota>
            </div>
            <div className={estilos.acciones}>
              <Boton
                aiId="inventario.usar-datos-web"
                variante="secundario"
                onClick={() => {
                  if (sugerenciaWeb.nombre) setNombre(sugerenciaWeb.nombre)
                  if (sugerenciaWeb.foto) setFoto(sugerenciaWeb.foto)
                  setSugerenciaWeb(null)
                }}
              >
                Sí, usar estos datos
              </Boton>
              <Boton
                aiId="inventario.descartar-datos-web"
                variante="discreto"
                onClick={() => setSugerenciaWeb(null)}
              >
                No, escribirlo yo
              </Boton>
            </div>
          </div>
        ) : (
          <div data-ai-id="inventario.web-no-encontrado">
            <Nota>
              {errorRedWeb
                ? 'No pude consultar internet ahora (sin conexión o sin respuesta). Escribe el nombre tú mismo.'
                : `No encontré el código ${sugerenciaWeb.codigo} en catálogos públicos (Open Food/Beauty/Products Facts ni UPCitemdb). Muchos productos locales no figuran ahí: escribe el nombre una vez y quedará guardado.`}
            </Nota>
          </div>
        ))}
      <div className={estilos.filaNombre} data-ai-id="inventario.fila-nombre">
        <Campo
          id="prod-nombre"
          aiId="inventario.nombre"
          etiqueta="Nombre"
          valor={nombre}
          alCambiar={setNombre}
        />
        <TomarFoto aiId="inventario.tomar-foto" foto={foto} alCambiar={setFoto} mostrarVistaPrevia={false} />
      </div>
      {foto && (
        <div className={estilos.vistaFoto} data-ai-id="inventario.vista-foto">
          <img
            src={foto}
            alt="Foto del producto"
            className={estilos.fotoMini}
            data-ai-id="inventario.tomar-foto-vista"
          />
          <Boton aiId="inventario.tomar-foto-quitar" variante="discreto" onClick={() => setFoto(null)}>
            Quitar foto
          </Boton>
        </div>
      )}
      <div className={estilos.opciones}>
        {UNIDADES.map(({ clave, nombre: texto }) => (
          <Boton
            key={clave}
            aiId={`inventario.unidad-${clave}`}
            variante="secundario"
            presionado={unidad === clave}
            onClick={() => setUnidad(clave)}
          >
            {texto}
          </Boton>
        ))}
      </div>
      <Campo
        id="prod-precio"
        aiId="inventario.precio"
        etiqueta={
          unidad === 'unidad' ? 'Precio de venta' : `Precio por ${unidad === 'kg' ? 'kilo' : 'litro'}`
        }
        ayuda="Recomendado, en soles (ej. 4.50)"
        valor={precio}
        alCambiar={setPrecio}
        inputMode="decimal"
      />
      <Nota>Opcionales (puedes llenarlos después):</Nota>
      <div className={estilos.filaCampos}>
        <Campo
          id="prod-stock"
          aiId="inventario.stock-inicial"
          etiqueta="¿Cuánto hay ahora?"
          ayuda="Opcional (supuesto); luego puedes inventariarlo en un stand"
          valor={stock}
          alCambiar={setStock}
          inputMode="decimal"
        />
        <Campo
          id="prod-minimo"
          aiId="inventario.minimo"
          etiqueta="Avisarme cuando queden"
          ayuda="Opcional"
          valor={minimo}
          alCambiar={setMinimo}
          inputMode="decimal"
        />
      </div>
      <Boton
        aiId="inventario.vence"
        variante="secundario"
        presionado={vence}
        onClick={() => setVence(!vence)}
      >
        {vence ? 'Este producto vence: sí' : 'Este producto vence: no'}
      </Boton>
      {confirmando && (
        <div className={estilos.confirmacion} data-ai-id="inventario.confirmar-guardar" role="alertdialog">
          <p className={estilos.preguntaConfirmacion}>
            {`¿Guardo el producto «${nombre.trim() || 'sin nombre'}»?`}
          </p>
          {dictadoConfirmacion.escuchando && (
            <div data-ai-id="inventario.confirmar-escuchando">
              <Nota>Te escucho: di «sí» o «no».</Nota>
            </div>
          )}
          {noEntendi && <Nota>No te entendí: toca «Sí, guardar» o «No, revisar».</Nota>}
          <div className={estilos.acciones}>
            <Boton aiId="inventario.confirmar-si" onClick={ejecutarGuardado}>
              Sí, guardar
            </Boton>
            <Boton aiId="inventario.confirmar-no" variante="secundario" onClick={() => setConfirmando(false)}>
              No, revisar
            </Boton>
            {vozSoportada && !dictadoConfirmacion.escuchando && (
              <Boton aiId="inventario.confirmar-hablar" variante="discreto" onClick={empezarEscucha}>
                Responder hablando
              </Boton>
            )}
          </div>
        </div>
      )}
      <div className={estilos.acciones}>
        <Boton aiId="inventario.nuevo-guardar" tipo="submit">
          Guardar producto
        </Boton>
        <Boton aiId="inventario.nuevo-cancelar" variante="discreto" onClick={() => alTerminar()}>
          Cancelar
        </Boton>
      </div>
    </form>
  )
  return enModal ? (
    contenido
  ) : (
    <Tarjeta aiId="inventario.nuevo-tarjeta" className={estilos.tarjeta}>
      {contenido}
    </Tarjeta>
  )
}

type Accion = 'contar' | 'merma' | 'precio' | 'movimientos'

function AccionProducto({
  producto,
  accion,
  alTerminar,
  llenado,
}: {
  producto: ProductoCable
  accion: Accion
  alTerminar: () => void
  /** Merma que llenó el Asistente (D-28): cantidad y qué pasó */
  llenado?: { cantidad: string; nota: string } | null
}) {
  const contar = useInventario((estado) => estado.contar)
  const merma = useInventario((estado) => estado.merma)
  const editar = useInventario((estado) => estado.editar)
  const todosProductos = useInventario((estado) => estado.productos)
  const [valor, setValor] = useState(llenado?.cantidad ?? '')
  const [minimo, setMinimo] = useState(producto.stock_minimo ?? '')
  const [venceEl, setVenceEl] = useState(producto.vence_el ?? '')
  const [codigoBarras, setCodigoBarras] = useState(producto.codigo_barras ?? '')
  const [foto, setFoto] = useState<string | null>(producto.foto)
  const [nota, setNota] = useState(llenado?.nota ?? '')
  const [causa, setCausa] = useState<CausaSalida>('otro')
  const [error, setError] = useState<string | null>(null)
  const [movimientos, setMovimientos] = useState<MovimientoCable[] | null>(null)
  const puesto = usePuesto((estado) => estado.nombre)

  useEffect(() => {
    if (accion !== 'movimientos') return
    pedir<MovimientoCable[]>('GET', `/api/inventario/productos/${producto.uuid}/movimientos`)
      .then(setMovimientos)
      .catch((fallo: unknown) => {
        setMovimientos([])
        setError(
          fallo instanceof SinConexion
            ? 'El historial se ve cuando vuelva la red.'
            : 'No se pudo leer el historial.',
        )
      })
  }, [accion, producto.uuid])

  if (accion === 'movimientos') {
    return (
      <div className={estilos.bloque} data-ai-id={`inventario.movimientos-${producto.uuid}`}>
        {error && <Aviso tipo="info">{error}</Aviso>}
        {movimientos === null && <Nota>Leyendo el historial…</Nota>}
        {movimientos?.length === 0 && !error && <Nota>Aún no hay movimientos.</Nota>}
        <ul className={estilos.lista}>
          {movimientos?.map((m, indice) => (
            <li key={`${m.creado_en}-${indice}`} className={estilos.fila}>
              <span>
                {/* El stock inicial se guarda como ajuste: se nombra por su origen */}
                {m.origen_tipo === 'stock_inicial' ? 'Stock inicial' : MOTIVOS[m.motivo]}
                {m.causa ? ` · ${NOMBRE_CAUSA[m.causa] ?? m.causa}` : ''}
                {m.nota && m.origen_tipo !== 'stock_inicial' ? ` · ${m.nota}` : ''}
                {m.ubicacion ? ` · ${m.ubicacion}` : ''}
                {m.vence_el ? ` · vence ${fechaCorta(m.vence_el)}` : ''}
                {m.registrado_por ? ` · lo anotó ${m.registrado_por}` : ''}
              </span>
              <span className={aMilesimas(m.delta) < 0 ? estilos.negativo : estilos.positivo}>
                {aMilesimas(m.delta) > 0 ? '+' : ''}
                {formatearCantidad(aMilesimas(m.delta), producto.unidad)}
              </span>
            </li>
          ))}
        </ul>
        <Boton aiId="inventario.movimientos-cerrar" variante="discreto" onClick={alTerminar}>
          Cerrar historial
        </Boton>
      </div>
    )
  }

  const guardar = (evento: FormEvent) => {
    evento.preventDefault()
    if (accion === 'precio') {
      const centimos = valor.trim() ? leerMontoEscrito(valor) : null
      if (valor.trim() && !centimos) return setError('Escribe el precio en soles, por ejemplo 3.50')
      const nuevoMinimo = String(minimo).trim() ? leerCantidadEscrita(String(minimo)) : null
      if (String(minimo).trim() && nuevoMinimo === null) return setError('Escribe el mínimo con números.')
      const fechaCambio = venceEl !== (producto.vence_el ?? '')
      const fotoCambio = foto !== producto.foto
      const codigoLimpio = codigoBarras.trim()
      if (codigoLimpio && esCodigoStand(codigoLimpio)) {
        return setError('Ese código es de un stand o puesto, no de un producto.')
      }
      const codigoCambio = codigoLimpio !== (producto.codigo_barras ?? '')
      if (!centimos && nuevoMinimo === null && !fechaCambio && !fotoCambio && !codigoCambio)
        return setError('No hay nada que cambiar.')
      void editar(producto.uuid, {
        precioVenta: centimos ? aSoles(centimos) : undefined,
        stockMinimo: nuevoMinimo ?? undefined,
        // Vaciar la fecha la borra (ya no queda ese lote); no tocarla la deja igual
        venceEl: fechaCambio ? venceEl || null : undefined,
        foto: fotoCambio ? foto : undefined,
        codigoBarras: codigoCambio ? codigoLimpio || null : undefined,
      })
      return alTerminar()
    }
    const cantidad = leerCantidadEscrita(valor)
    if (cantidad === null) return setError('Escribe la cantidad con números, por ejemplo 12 o 1.5')
    if (accion === 'contar') void contar(producto.uuid, cantidad)
    else {
      if (cantidad === 0) return setError('La salida tiene que ser más que cero.')
      void merma(producto.uuid, cantidad, nota.trim(), causa)
    }
    alTerminar()
  }

  const etiqueta =
    accion === 'contar'
      ? `¿Cuánto hay de verdad? (${formatearCantidad(2000, producto.unidad).split(' ')[1]})`
      : accion === 'merma'
        ? '¿Cuánto salió sin venderse?'
        : 'Precio de venta nuevo'

  return (
    <form className={estilos.bloque} onSubmit={guardar} data-ai-id={`inventario.${accion}-${producto.uuid}`}>
      <TituloSeccion>
        {accion === 'contar'
          ? `Contar: ${producto.nombre}`
          : accion === 'merma'
            ? `Salida sin venta: ${producto.nombre}`
            : `Cambiar datos de ${producto.nombre}`}
      </TituloSeccion>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {llenado && (
        <Nota>Lo llenó el Asistente: revísalo y toca «Guardar salida». Aún no se guardó nada.</Nota>
      )}
      {accion === 'contar' && (
        <Nota>
          Cuenta lo que hay en {puesto ?? 'el puesto'}. El sistema calcula la diferencia y la guarda como
          conteo.
        </Nota>
      )}
      {accion === 'merma' && (
        <fieldset className={estilos.grupoCausa}>
          <legend className={estilos.pregunta}>¿Por qué salió?</legend>
          <div className={estilos.acciones}>
            {CAUSAS_SALIDA.map(({ clave, nombre }) => (
              <Boton
                key={clave}
                aiId={`inventario.merma-causa-${clave}`}
                variante="secundario"
                presionado={causa === clave}
                onClick={() => setCausa(clave)}
              >
                {nombre}
              </Boton>
            ))}
          </div>
          {causa === 'perdida' && <Nota>Una pérdida le llega como aviso solo al dueño.</Nota>}
        </fieldset>
      )}
      <div className={estilos.filaCampos}>
        <Campo
          id={`${accion}-${producto.uuid}`}
          aiId={`inventario.${accion}-valor`}
          etiqueta={etiqueta}
          ayuda={
            accion === 'precio'
              ? producto.precio_venta
                ? `Precio actual: S/ ${producto.precio_venta}`
                : 'Aún no tiene precio'
              : undefined
          }
          valor={valor}
          alCambiar={setValor}
          inputMode="decimal"
        />
        {accion === 'merma' && (
          <Campo
            id={`nota-${producto.uuid}`}
            aiId="inventario.merma-nota"
            etiqueta="¿Qué pasó?"
            ayuda="Opcional: vencido, roto…"
            valor={nota}
            alCambiar={setNota}
            maxLength={200}
          />
        )}
        {accion === 'precio' && (
          <Campo
            id={`minimo-${producto.uuid}`}
            aiId="inventario.precio-minimo"
            etiqueta="Avisarme cuando queden"
            valor={String(minimo)}
            alCambiar={setMinimo}
            inputMode="decimal"
          />
        )}
        {accion === 'precio' && producto.tiene_vencimiento && (
          <Campo
            id={`vence-${producto.uuid}`}
            aiId="inventario.precio-vence"
            etiqueta="Vence el"
            ayuda="Lo más antiguo que queda. Vacíalo si ya no queda ese lote"
            type="date"
            valor={venceEl}
            alCambiar={setVenceEl}
          />
        )}
        {accion === 'precio' && (
          <div className={estilos.filaCodigo}>
            <Campo
              id={`codigo-${producto.uuid}`}
              aiId="inventario.precio-codigo"
              etiqueta="Código de barras"
              ayuda="Escanea o genera un código interno para imprimir"
              valor={codigoBarras}
              alCambiar={setCodigoBarras}
              maxLength={32}
              inputMode="numeric"
            />
            <EscanearCodigo
              aiId={`inventario.precio-escanear-${producto.uuid}`}
              etiqueta="Escanear el código"
              tipoEsperado="producto"
              alEncontrar={(leido) => setCodigoBarras(leido.slice(0, 32))}
            />
            <Boton
              aiId={`inventario.generar-codigo-${producto.uuid}`}
              variante="secundario"
              onClick={() =>
                setCodigoBarras(siguienteCodigoInterno(todosProductos.map((p) => p.codigo_barras)))
              }
            >
              Generar código interno
            </Boton>
          </div>
        )}
      </div>
      {accion === 'precio' && <TomarFoto aiId="inventario.editar-foto" foto={foto} alCambiar={setFoto} />}
      <div className={estilos.acciones}>
        <Boton aiId={`inventario.${accion}-guardar`} tipo="submit">
          {accion === 'contar' ? 'Guardar conteo' : accion === 'merma' ? 'Guardar salida' : 'Guardar cambios'}
        </Boton>
        <Boton aiId={`inventario.${accion}-cancelar`} variante="discreto" onClick={alTerminar}>
          Cancelar
        </Boton>
      </div>
    </form>
  )
}

function TarjetaProducto({
  producto,
  merma,
  sugerenciaNegativo,
  alInventariar,
  alAsociarPendiente,
  alIrACompras,
}: {
  producto: ProductoCable
  merma?: { cantidad: string; nota: string; version: number } | null
  sugerenciaNegativo?: SugerenciaNegativoCable | null
  alInventariar: (producto: ProductoCable) => void
  alAsociarPendiente?: (pendienteUuid: string) => void
  alIrACompras?: () => void
}) {
  const [accion, setAccion] = useState<Accion | null>(merma ? 'merma' : null)
  useEffect(() => {
    if (merma) setAccion('merma')
  }, [merma])
  const stock = aMilesimas(producto.stock_actual)
  return (
    <Tarjeta aiId={`inventario.producto-${producto.uuid}`} className={estilos.tarjeta}>
      <div className={estilos.fila}>
        <div className={estilos.cabeceraProducto}>
          {producto.foto && <img src={producto.foto} alt={producto.nombre} className={estilos.fotoMini} />}
          <div>
            <div className={estilos.nombre}>{producto.nombre}</div>
            {producto.precio_venta && (
              <Nota>
                Precio <Monto centimos={aCentimos(producto.precio_venta)} />
                {producto.unidad === 'unidad' ? '' : producto.unidad === 'kg' ? ' el kilo' : ' el litro'}
              </Nota>
            )}
            {producto.costo_ultimo && (
              <Nota>
                {/* Lo que costó en la última compra y cuánto queda por cada unidad vendida (D-22) */}
                Costó <Monto centimos={aCentimos(producto.costo_ultimo)} /> en la última compra
                {producto.precio_venta && (
                  <>
                    {' · ganas '}
                    <Monto
                      centimos={aCentimos(producto.precio_venta) - aCentimos(producto.costo_ultimo)}
                      tono={
                        aCentimos(producto.precio_venta) < aCentimos(producto.costo_ultimo)
                          ? 'deuda'
                          : 'ingreso'
                      }
                    />
                    {` por ${NOMBRE_UNIDAD_SUELTA[producto.unidad]}`}
                  </>
                )}
              </Nota>
            )}
          </div>
        </div>
        <div
          className={
            producto.descuadre
              ? estilos.stockDescuadre
              : producto.bajo_minimo
                ? estilos.stockBajo
                : estilos.stock
          }
        >
          {formatearCantidad(stock, producto.unidad)}
        </div>
      </div>
      {/* Cuánto hay en cada puesto (ADR-060): solo si hay más de uno con mercadería */}
      {producto.stock_por_puesto.length > 1 && (
        <p className={estilos.porPuesto} data-ai-id={`inventario.por-puesto-${producto.uuid}`}>
          {producto.stock_por_puesto
            .map((s) => `${s.nombre}: ${formatearCantidad(aMilesimas(s.stock), producto.unidad)}`)
            .join(' · ')}
        </p>
      )}
      {producto.lotes?.length > 0 &&
        (producto.lotes.some((l) => l.vence_el !== null) || producto.lotes.length > 1) && (
          <p className={estilos.porPuesto} data-ai-id={`inventario.lotes-${producto.uuid}`}>
            {'Lotes: '}
            {producto.lotes
              .map(
                (l) =>
                  `${formatearCantidad(aMilesimas(l.cantidad), producto.unidad)} en ${l.ubicacion_corto}` +
                  (l.vence_el ? ` (vence ${fechaCorta(l.vence_el)})` : ''),
              )
              .join(' · ')}
          </p>
        )}
      {/* El estado se dice con palabras: el color solo acompaña (Design-System §1) */}
      {producto.descuadre && (
        <Aviso tipo="error">El sistema dice que hay menos de cero. Cuenta cuánto hay de verdad.</Aviso>
      )}
      {sugerenciaNegativo && (
        <div className={estilos.guardado}>
          <Aviso tipo="pendiente" aiId={`inventario.sugerencia-negativo-${producto.uuid}`}>
            {sugerenciaNegativo.mensaje}
          </Aviso>
          {sugerenciaNegativo.pendiente_uuid && alAsociarPendiente ? (
            <Boton
              aiId={`inventario.asociar-negativo-${producto.uuid}`}
              variante="secundario"
              onClick={() => {
                if (sugerenciaNegativo.pendiente_uuid) {
                  alAsociarPendiente(sugerenciaNegativo.pendiente_uuid)
                }
              }}
            >
              Asociar y ubicar en stand
            </Boton>
          ) : (
            alIrACompras && (
              <Boton
                aiId={`inventario.ir-compras-${producto.uuid}`}
                variante="secundario"
                onClick={alIrACompras}
              >
                Ir a Compras
              </Boton>
            )
          )}
        </div>
      )}
      {producto.vencido && producto.vence_el && (
        <Aviso tipo="error" aiId={`inventario.vencido-${producto.uuid}`}>
          {`Venció el ${fechaCorta(producto.vence_el)}: retíralo y anótalo como merma, o corrige la fecha si ya no queda.`}
        </Aviso>
      )}
      {!producto.vencido && producto.vence_pronto && producto.vence_el && (
        <Aviso tipo="pendiente" aiId={`inventario.vence-pronto-${producto.uuid}`}>
          {`Vence el ${fechaCorta(producto.vence_el)}: véndelo primero.`}
        </Aviso>
      )}
      {!producto.descuadre && producto.bajo_minimo && (
        <Aviso tipo="pendiente">
          Queda poco: el mínimo es{' '}
          {formatearCantidad(aMilesimas(producto.stock_minimo ?? '0'), producto.unidad)}.
        </Aviso>
      )}
      <div className={estilos.acciones}>
        <Boton
          aiId={`inventario.contar-${producto.uuid}`}
          variante="secundario"
          onClick={() => setAccion('contar')}
        >
          Contar lo que hay
        </Boton>
        <Boton
          aiId={`inventario.merma-${producto.uuid}`}
          variante="secundario"
          onClick={() => setAccion('merma')}
        >
          Salida sin venta
        </Boton>
        <Boton
          aiId={`inventario.inventariar-${producto.uuid}`}
          variante="secundario"
          onClick={() => alInventariar(producto)}
        >
          Inventariar en stand
        </Boton>
        <Boton
          aiId={`inventario.precio-${producto.uuid}`}
          variante="discreto"
          onClick={() => setAccion('precio')}
        >
          {producto.tiene_vencimiento ? 'Cambiar precio, mínimo o vencimiento' : 'Cambiar precio o mínimo'}
        </Boton>
        <Boton
          aiId={`inventario.historial-${producto.uuid}`}
          variante="discreto"
          onClick={() => setAccion('movimientos')}
        >
          Ver historial
        </Boton>
      </div>
      <Modal
        abierto={accion !== null}
        alCerrar={() => setAccion(null)}
        titulo={
          accion === 'contar'
            ? `Contar lo que hay · ${producto.nombre}`
            : accion === 'merma'
              ? `Salida sin venta · ${producto.nombre}`
              : accion === 'precio'
                ? `Editar · ${producto.nombre}`
                : `Historial · ${producto.nombre}`
        }
        aiId={`inventario.accion-${producto.uuid}`}
        tamano="amplio"
      >
        {accion && (
          <AccionProducto
            key={merma && accion === 'merma' ? `llenada-${merma.version}` : accion}
            producto={producto}
            accion={accion}
            alTerminar={() => setAccion(null)}
            llenado={accion === 'merma' ? merma : null}
          />
        )}
      </Modal>
    </Tarjeta>
  )
}

export function Inventario() {
  const proyecto = useSesion((estado) => estado.proyecto)
  const irA = useNavegacion((estado) => estado.irA)
  const productos = useInventario((estado) => estado.productos)
  const desdeDispositivo = useInventario((estado) => estado.desdeDispositivo)
  const iniciar = useInventario((estado) => estado.iniciar)
  const [busqueda, setBusqueda] = useState('')
  const [soloPoco, setSoloPoco] = useState(false)
  const [porVencer, setPorVencer] = useState(false)
  const [creando, setCreando] = useState(false)
  const [viendoKardex, setViendoKardex] = useState(false)
  const [viendoEtiquetas, setViendoEtiquetas] = useState(false)
  const [inventariando, setInventariando] = useState<ProductoCable | null>(null)
  const [pendienteActivo, setPendienteActivo] = useState<PendienteInventariarCable | null>(null)
  const [pendientes, setPendientes] = useState<PendienteInventariarCable[]>([])
  const [sugerenciasNegativos, setSugerenciasNegativos] = useState<SugerenciaNegativoCable[]>([])
  const [recienCreado, setRecienCreado] = useState<ProductoCable | null>(null)
  const [productoLlenado, setProductoLlenado] = useState<ProductoLlenado | null>(null)
  const formularioAsistente = useBorradorAsistente((estado) => estado.formulario)
  const ultimoProductoGuardado = useBorradorAsistente((estado) => estado.ultimoProductoGuardado)
  const limpiarProductoGuardado = useBorradorAsistente((estado) => estado.limpiarProductoGuardado)
  const [mermaLlenada, setMermaLlenada] = useState<{
    uuid: string
    cantidad: string
    nota: string
    version: number
  } | null>(null)

  // El Asistente dejó una ficha de producto llenada: se abre «Nuevo producto» ya prellenado, sin guardar
  useEffect(() => {
    if (!proyecto || formularioAsistente?.formulario.tipo !== 'producto') return
    const ficha = useBorradorAsistente.getState().tomarFormulario('producto', proyecto)
    if (!ficha) return
    setProductoLlenado({
      codigo: ficha.codigo_barras ?? '',
      nombre: ficha.producto ?? '',
      unidad: ficha.unidad ?? 'unidad',
      precio: ficha.monto ?? '',
      stock: ficha.cantidad ?? '',
      minimo: ficha.stock_minimo ?? '',
      vence: Boolean(ficha.tiene_vencimiento),
      version: Date.now(),
    })
    setCreando(true)
    void senalar('inventario.nuevo-tarjeta')
  }, [proyecto, formularioAsistente])

  useEffect(() => {
    if (!ultimoProductoGuardado || ultimoProductoGuardado.proyecto !== proyecto) return
    const espera = setTimeout(() => limpiarProductoGuardado(), 10_000)
    return () => clearTimeout(espera)
  }, [ultimoProductoGuardado, proyecto, limpiarProductoGuardado])

  // El Asistente dejó una merma llenada (D-28): se abre en la tarjeta de ese producto, sin guardar
  useEffect(() => {
    if (!proyecto || productos.length === 0 || formularioAsistente?.formulario.tipo !== 'merma') return
    const pedido = useBorradorAsistente.getState().tomarFormulario('merma', proyecto)
    if (!pedido?.producto) return
    const producto = productoPorNombre(productos, pedido.producto)
    if (!producto) return
    setBusqueda('')
    setSoloPoco(false)
    setPorVencer(false)
    setMermaLlenada({
      uuid: producto.uuid,
      cantidad: pedido.cantidad ?? '',
      nota: pedido.nota ?? '',
      version: Date.now(),
    })
    void senalar(`inventario.producto-${producto.uuid}`)
  }, [proyecto, productos, formularioAsistente])

  const cargarRegularizaciones = useCallback(async () => {
    if (!proyecto) return
    await Promise.all([
      pedir<PendienteInventariarCable[]>('GET', '/api/inventario/pendientes')
        .then((lista) =>
          setPendientes(
            Array.isArray(lista) ? lista.filter((item) => typeof item?.nombre_producto === 'string') : [],
          ),
        )
        .catch(() => {}),
      pedir<SugerenciaNegativoCable[]>('GET', '/api/inventario/sugerencias-negativos')
        .then((lista) =>
          setSugerenciasNegativos(
            Array.isArray(lista)
              ? lista.filter(
                  (item) => typeof item?.producto_uuid === 'string' && typeof item?.mensaje === 'string',
                )
              : [],
          ),
        )
        .catch(() => {}),
    ])
  }, [proyecto])

  useEffect(() => {
    if (proyecto) void iniciar(proyecto)
  }, [proyecto, iniciar])

  useEffect(() => {
    void cargarRegularizaciones()
  }, [cargarRegularizaciones, productos.length])

  const productoDePendiente = (p: PendienteInventariarCable): ProductoCable | null => {
    if (p.producto_uuid) {
      const porUuid = productos.find((prod) => prod.uuid === p.producto_uuid)
      if (porUuid) return porUuid
    }
    return p.nombre_producto ? (productoPorNombre(productos, p.nombre_producto) ?? null) : null
  }

  const abrirPendiente = (p: PendienteInventariarCable) => {
    const prod = productoDePendiente(p)
    window.scrollTo?.({ top: 0, behavior: 'smooth' })
    if (prod) {
      setPendienteActivo(p)
      setInventariando(prod)
      setRecienCreado(null)
      return
    }
    setProductoLlenado({
      codigo: '',
      nombre: p.nombre_producto,
      unidad: 'unidad',
      precio: '',
      stock: '',
      minimo: '',
      vence: Boolean(p.vence_el),
      version: Date.now(),
    })
    setCreando(true)
  }

  const omitirPendiente = async (p: PendienteInventariarCable) => {
    await pedir('POST', `/api/inventario/pendientes/${p.uuid}/descartar`).catch(() => {})
    await cargarRegularizaciones()
  }

  const texto = busqueda.trim().toLowerCase()
  // Por nombre o por código de barras: un lector USB o Bluetooth "escribe" el código (D-22)
  const visibles = productos.filter(
    (p) =>
      (p.nombre.toLowerCase().includes(texto) || (texto !== '' && p.codigo_barras === texto)) &&
      (!soloPoco || p.bajo_minimo || p.descuadre) &&
      (!porVencer || p.vence_pronto),
  )
  const conAviso = productos.filter((p) => p.bajo_minimo || p.descuadre).length
  const cuantosPorVencer = productos.filter((p) => p.vence_pronto).length

  return (
    <Pantalla aiId="inventario">
      <div className={viendoEtiquetas ? estilos.noImprimir : undefined}>
        <TituloPagina ayuda="Cuánto te queda de cada producto. Baja solo al vender y sube cuando llega un pedido.">
          Productos
        </TituloPagina>
        <OperacionesRetenidas />
      </div>
      {desdeDispositivo && (
        <Aviso tipo="info" aiId="inventario.sin-conexion">
          Mostrando lo guardado en este dispositivo. Lo que registres se envía cuando vuelva la red.
        </Aviso>
      )}
      {ultimoProductoGuardado && ultimoProductoGuardado.proyecto === proyecto && (
        <div className={estilos.guardado} data-ai-id="inventario.producto-guardado">
          <Aviso tipo="exito">Producto guardado: {ultimoProductoGuardado.resumen}.</Aviso>
          <Boton
            aiId="inventario.producto-guardado-cerrar"
            variante="discreto"
            onClick={limpiarProductoGuardado}
          >
            Entendido
          </Boton>
        </div>
      )}
      {recienCreado && !inventariando && (
        <div className={estilos.guardado} data-ai-id="inventario.post-crear">
          <Aviso tipo="info">
            {`«${recienCreado.nombre}» aún no está ubicado en un stand. ¿Quieres inventariarlo ahora?`}
          </Aviso>
          <Boton
            aiId="inventario.ir-a-inventariar"
            variante="secundario"
            onClick={() => {
              setInventariando(recienCreado)
              setRecienCreado(null)
            }}
          >
            Inventariar en un stand
          </Boton>
          <Boton
            aiId="inventario.post-crear-omitir"
            variante="discreto"
            onClick={() => setRecienCreado(null)}
          >
            Más tarde
          </Boton>
        </div>
      )}
      <Modal
        abierto={inventariando !== null}
        alCerrar={() => {
          setInventariando(null)
          setPendienteActivo(null)
        }}
        titulo={
          inventariando
            ? pendienteActivo
              ? `Ubicar compra: ${inventariando.nombre} (${pendienteActivo.proveedor_nombre})`
              : `Inventariar: ${inventariando.nombre}`
            : 'Inventariar en un stand'
        }
        aiId="inventario.inventariar-modal"
        tamano="amplio"
      >
        {inventariando && (
          <InventariarEnStand
            producto={inventariando}
            pendiente={pendienteActivo}
            enModal
            alCompletar={() => void cargarRegularizaciones()}
            alTerminar={() => {
              setInventariando(null)
              setPendienteActivo(null)
            }}
          />
        )}
      </Modal>
      {viendoKardex ? (
        <>
          <Boton
            aiId="inventario.volver-productos"
            variante="secundario"
            onClick={() => setViendoKardex(false)}
          >
            Volver a productos
          </Boton>
          <KardexDiario />
        </>
      ) : viendoEtiquetas ? (
        <VistaEtiquetasCodigos productos={productos} alVolver={() => setViendoEtiquetas(false)} />
      ) : (
        <>
          <Modal
            abierto={creando}
            alCerrar={() => {
              setProductoLlenado(null)
              setCreando(false)
            }}
            titulo="Nuevo producto"
            aiId="inventario.nuevo-modal"
            tamano="amplio"
          >
            <NuevoProducto
              key={productoLlenado ? `asistido-${productoLlenado.version}` : 'manual'}
              llenado={productoLlenado}
              enModal
              alTerminar={(nombreCreado) => {
                setProductoLlenado(null)
                setCreando(false)
                if (nombreCreado) {
                  const hallado =
                    useInventario.getState().productos.find((p) => p.nombre === nombreCreado) ?? null
                  setRecienCreado(hallado)
                }
              }}
            />
          </Modal>
          <div className={estilos.acciones}>
            <Boton aiId="inventario.nuevo-producto" onClick={() => setCreando(true)}>
              Nuevo producto
            </Boton>
            <Boton aiId="inventario.ver-kardex" variante="secundario" onClick={() => setViendoKardex(true)}>
              Kardex diario
            </Boton>
            <Boton
              aiId="inventario.ver-etiquetas"
              variante="secundario"
              onClick={() => setViendoEtiquetas(true)}
            >
              Etiquetas de códigos
            </Boton>
          </div>

          {pendientes.length > 0 && (
            <Tarjeta aiId="inventario.pendientes" className={estilos.tarjeta}>
              <TituloSeccion>{`Pendientes de inventariar (${pendientes.length})`}</TituloSeccion>
              <Nota>
                Mercadería recibida en Compras que aún falta ubicar en su stand. Si vino regalo o yapa,
                anótalo ahí.
              </Nota>
              {pendientes.map((p) => {
                const prod = productoDePendiente(p)
                return (
                  <div key={p.uuid} className={estilos.guardado}>
                    <div>
                      <div className={estilos.nombre}>{p.nombre_producto}</div>
                      <Nota>
                        {`De ${p.proveedor_nombre}${p.cantidad_pedida ? ` · ${p.cantidad_pedida}` : ''}`}
                      </Nota>
                      {p.en_negativo && (
                        <Aviso tipo="pendiente">
                          Este producto está en negativo: al ubicarlo puedes cubrir ese faltante.
                        </Aviso>
                      )}
                    </div>
                    <div className={estilos.acciones}>
                      {prod ? (
                        <Boton
                          aiId={`inventario.ubicar-pendiente-${p.uuid}`}
                          variante="secundario"
                          onClick={() => abrirPendiente(p)}
                        >
                          Ubicar en stand
                        </Boton>
                      ) : (
                        <Boton
                          aiId={`inventario.crear-pendiente-${p.uuid}`}
                          variante="secundario"
                          onClick={() => abrirPendiente(p)}
                        >
                          Crear producto
                        </Boton>
                      )}
                      <Boton
                        aiId={`inventario.descartar-pendiente-${p.uuid}`}
                        variante="discreto"
                        onClick={() => void omitirPendiente(p)}
                      >
                        Omitir
                      </Boton>
                    </div>
                  </div>
                )
              })}
            </Tarjeta>
          )}

          {productos.length === 0 ? (
            <Nota>
              Aún no hay productos. El inventario es opcional: las ventas y las compras funcionan sin él.
              Cuando registres un producto, las compras que lleguen pueden sumarse a su stock.
            </Nota>
          ) : (
            <>
              <Tarjeta aiId="inventario.filtros" className={estilos.tarjeta}>
                <div className={estilos.filaBuscar}>
                  <Campo
                    id="buscar-producto"
                    aiId="inventario.buscar"
                    etiqueta="Buscar producto"
                    ayuda="Por nombre o por código de barras"
                    valor={busqueda}
                    alCambiar={setBusqueda}
                  />
                  <EscanearCodigo
                    aiId="inventario.escanear"
                    tipoEsperado="producto"
                    alEncontrar={setBusqueda}
                  />
                </div>
                <div className={estilos.acciones}>
                  <Boton
                    aiId="inventario.solo-poco"
                    variante="secundario"
                    presionado={soloPoco}
                    onClick={() => setSoloPoco(!soloPoco)}
                  >
                    {`Solo lo que queda poco (${conAviso})`}
                  </Boton>
                  <Boton
                    aiId="inventario.por-vencer"
                    variante="secundario"
                    presionado={porVencer}
                    onClick={() => setPorVencer(!porVencer)}
                  >
                    {`Solo lo que vence pronto (${cuantosPorVencer})`}
                  </Boton>
                </div>
              </Tarjeta>
              {visibles.length === 0 && (
                <div className={estilos.guardado}>
                  <Nota>Ningún producto coincide con ese filtro.</Nota>
                  {(busqueda || soloPoco || porVencer) && (
                    <Boton
                      aiId="inventario.ver-todos"
                      variante="secundario"
                      onClick={() => {
                        setBusqueda('')
                        setSoloPoco(false)
                        setPorVencer(false)
                      }}
                    >
                      Ver todos los productos
                    </Boton>
                  )}
                </div>
              )}
              {visibles.map((producto) => {
                const sug = sugerenciasNegativos.find((s) => s.producto_uuid === producto.uuid) ?? null
                return (
                  <TarjetaProducto
                    key={producto.uuid}
                    producto={producto}
                    merma={mermaLlenada?.uuid === producto.uuid ? mermaLlenada : null}
                    sugerenciaNegativo={sug}
                    alInventariar={(prod) => {
                      setPendienteActivo(null)
                      setInventariando(prod)
                      setRecienCreado(null)
                    }}
                    alAsociarPendiente={(pendUuid) => {
                      const hallado = pendientes.find((p) => p.uuid === pendUuid)
                      if (hallado) {
                        setPendienteActivo(hallado)
                        setInventariando(producto)
                        setRecienCreado(null)
                      }
                    }}
                    alIrACompras={() => irA('compras')}
                  />
                )
              })}
            </>
          )}
        </>
      )}
    </Pantalla>
  )
}
