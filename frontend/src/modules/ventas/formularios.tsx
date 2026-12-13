import { useEffect, useState, useRef } from 'react'
import {
  aCentimos,
  aSoles,
  formatearCentimos,
  leerMontoEscrito,
  type ClienteCable,
  type MetodoPago,
  type ProductoCable,
} from '../../api/contrato'
import { ConfirmacionCobro, useAjustes } from '../ajustes'
import { useCorregir } from '../../stores/corregir'
import { useSesion } from '../../stores/sesion'
import { Boton, Campo, Nota, Tarjeta, TituloSeccion } from '../../ui/componentes'
import { useConsultaVentana } from '../../ui/useConsultaVentana'
import {
  aMilesimas,
  formatearCantidad,
  leerCantidadEscrita,
  montoPorCantidad,
  useInventario,
} from '../inventario/almacen'
import { kilosParaEscribir, usePerifericos } from '../perifericos/almacen'
import { EscanearProducto, buscarPorCodigo } from '../perifericos/EscanearProducto'
import { ordenarMasVendidos, useVentas } from './almacen'
import estilos from './Ventas.module.css'

/**
 * Formularios del módulo Ventas. Cada uno valida en palabras simples antes
 * de enviar y deja el foco donde el operador lo necesita.
 */

const MAX_SUGERENCIAS = 4

/**
 * Con mouse y teclado (laptop) el foco salta solo al campo «Producto». En tablet o
 * teléfono no: enfocar un campo sin que la persona lo toque abre el teclado de la
 * pantalla y tapa la orden (Orden 15, N6).
 */
export const CON_TECLADO = '(pointer: fine)'
const MAX_MAS_VENDIDOS = 6

/**
 * Producto vendido. Si coincide con uno del inventario, se puede elegir: entonces la
 * cantidad va en su unidad, el monto se sugiere con su precio y el servidor descuenta
 * el stock (ADR-031). Sin elegir, se vende con texto libre, como siempre: el inventario
 * es opcional.
 */
export function FormularioProducto({
  prefijo,
  alAgregar,
  enfocarAlAbrir = false,
}: {
  /** Distingue los ids cuando hay más de un formulario en pantalla */
  prefijo: string
  /** Al aparecer (abrir o cambiar de orden) el foco cae en «Producto» */
  enfocarAlAbrir?: boolean
  alAgregar: (datos: {
    nombre: string
    cantidad: string
    centimos: number
    producto?: { uuid: string; milesimas: number }
  }) => void
}) {
  const proyecto = useSesion((estado) => estado.proyecto)
  const productos = useInventario((estado) => estado.productos)
  const proyectoInventario = useInventario((estado) => estado.proyecto)
  const iniciarInventario = useInventario((estado) => estado.iniciar)
  const usoProductos = useVentas((estado) => estado.usoProductos)
  const [nombre, setNombre] = useState('')
  const [elegido, setElegido] = useState<ProductoCable | null>(null)
  const [verTodos, setVerTodos] = useState(false)
  const [cantidad, setCantidad] = useState('')
  const [monto, setMonto] = useState('')
  const [montoEscrito, setMontoEscrito] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const conTeclado = useConsultaVentana(CON_TECLADO)
  const campoProducto = useRef<HTMLInputElement>(null)
  // El campo vuelve a montarse al soltar un producto: se enfoca después de dibujarlo
  const [pedidosDeFoco, setPedidosDeFoco] = useState(0)
  const enfocarProducto = (aunqueSeaTactil = false) => {
    if (aunqueSeaTactil || conTeclado) setPedidosDeFoco((n) => n + 1)
  }
  useEffect(() => {
    if (pedidosDeFoco > 0) campoProducto.current?.focus()
  }, [pedidosDeFoco])
  useEffect(() => {
    if (enfocarAlAbrir && conTeclado) campoProducto.current?.focus()
  }, [enfocarAlAbrir, conTeclado])

  // «Corregir» un producto que no se agregó (R4): el formulario de la orden abierta queda lleno
  const porCorregir = useCorregir((estado) => estado.pendiente)
  const [corrigiendo, setCorrigiendo] = useState(false)
  useEffect(() => {
    if (!proyecto || porCorregir?.tipo !== 'item') return
    const datos = useCorregir.getState().tomar('item', proyecto)
    if (!datos) return
    setNombre(datos.nombre)
    setCantidad(datos.cantidad)
    setMonto(datos.monto)
    setMontoEscrito(true)
    setCorrigiendo(true)
  }, [proyecto, porCorregir])
  // Balanza del puesto (ADR-057): el peso llega como sugerencia y se puede corregir
  const hayBalanza = usePerifericos((estado) => estado.estado?.balanza.conectada ?? false)
  const leerPeso = usePerifericos((estado) => estado.leerPeso)
  const [notaPeso, setNotaPeso] = useState<string | null>(null)
  const pesar = () => {
    setNotaPeso('Leyendo la balanza…')
    leerPeso()
      .then(({ kilos, estable }) => {
        const escrito = kilosParaEscribir(kilos)
        // Sin producto elegido la cantidad es texto libre: se dice la unidad
        cambiarCantidad(elegido ? escrito : `${escrito} kg`)
        setNotaPeso(
          estable
            ? `La balanza marcó ${escrito} kg. Revisa y corrige si hace falta.`
            : `La balanza todavía se movía (${escrito} kg): espera que se quede quieta y vuelve a pesar.`,
        )
      })
      .catch((fallo: Error) => setNotaPeso(`${fallo.message} Escribe el peso a mano.`))
  }

  useEffect(() => {
    // Sin red se usa lo guardado en el dispositivo; si falla, se vende con texto libre
    if (proyecto && proyectoInventario !== proyecto) void iniciarInventario(proyecto).catch(() => {})
  }, [proyecto, proyectoInventario, iniciarInventario])

  const texto = nombre.trim().toLowerCase()
  const sugerencias =
    elegido || !texto
      ? []
      : productos.filter((p) => p.nombre.toLowerCase().includes(texto)).slice(0, MAX_SUGERENCIAS)
  const masVendidos =
    elegido || texto || productos.length === 0 ? [] : ordenarMasVendidos(productos, usoProductos)
  const visibles = verTodos ? masVendidos : masVendidos.slice(0, MAX_MAS_VENDIDOS)

  const cambiarCantidad = (valor: string) => {
    setCantidad(valor)
    if (!elegido?.precio_venta || montoEscrito) return
    const milesimas = leerCantidadEscrita(valor)
    setMonto(milesimas ? aSoles(montoPorCantidad(aCentimos(elegido.precio_venta), milesimas)) : '')
  }

  const elegir = (producto: ProductoCable) => {
    setElegido(producto)
    setNombre(producto.nombre)
    setVerTodos(false)
    setCantidad('')
    setNotaPeso(null)
    setMonto('')
    setMontoEscrito(false)
    setError(null)
  }

  const soltar = () => {
    setElegido(null)
    setVerTodos(false)
    setCantidad('')
    setNotaPeso(null)
    setMonto('')
    setMontoEscrito(false)
  }

  const enviar = (evento: React.FormEvent) => {
    evento.preventDefault()
    // El lector USB «escribe» el código en Producto y pulsa Enter: se elige ese producto
    const porCodigo = elegido ? undefined : buscarPorCodigo(productos, nombre)
    if (porCodigo) return elegir(porCodigo)
    const centimos = leerMontoEscrito(monto)
    if (!nombre.trim()) return setError('Escribe qué producto vendiste.')
    let producto: { uuid: string; milesimas: number } | undefined
    if (elegido) {
      const milesimas = leerCantidadEscrita(cantidad)
      if (!milesimas)
        return setError(`Escribe cuántos ${unidadEnPlural(elegido.unidad)} vendiste, por ejemplo 2`)
      producto = { uuid: elegido.uuid, milesimas }
    }
    if (centimos === null) return setError('Escribe el monto en soles, por ejemplo 12.50')
    alAgregar({
      nombre: nombre.trim(),
      cantidad: elegido && producto ? formatearCantidad(producto.milesimas, elegido.unidad) : cantidad.trim(),
      centimos,
      producto,
    })
    setNombre('')
    soltar()
    setError(null)
    setCorrigiendo(false)
    enfocarProducto()
  }

  return (
    <form className={estilos.formulario} onSubmit={enviar} noValidate>
      {corrigiendo && (
        <Nota>
          Es el producto que no se agregó: revísalo y toca «Agregar producto». Aún no se guardó nada.
        </Nota>
      )}
      {elegido ? (
        <div className={estilos.productoElegido} data-ai-id={`${prefijo}.producto-elegido`}>
          <span>
            <strong>{elegido.nombre}</strong>
            {` · quedan ${formatearCantidad(aMilesimas(elegido.stock_actual), elegido.unidad)}`}
          </span>
          <Boton
            aiId={`${prefijo}.soltar-producto`}
            variante="discreto"
            onClick={() => {
              soltar()
              // Lo pidió la persona: el campo recibe el foco también en tablet
              enfocarProducto(true)
            }}
          >
            Escribir otro producto
          </Boton>
        </div>
      ) : (
        <div className={estilos.campoConDictado}>
          <Campo
            id={`${prefijo}-producto`}
            aiId={`${prefijo}.producto`}
            etiqueta="Producto"
            valor={nombre}
            alCambiar={setNombre}
            autoComplete="off"
            maxLength={120}
            referencia={campoProducto}
          />
          <EscanearProducto
            aiId={`${prefijo}.producto.escanear`}
            productos={productos}
            alEncontrar={elegir}
          />
        </div>
      )}
      {visibles.length > 0 && (
        <div className={estilos.masVendidos} data-ai-id={`${prefijo}.mas-vendidos`}>
          <Nota>{verTodos ? 'Todos los productos' : 'Más vendidos'}</Nota>
          <div className={estilos.sugerencias}>
            {visibles.map((producto) => (
              <Boton
                key={producto.uuid}
                aiId={`${prefijo}.mas-vendido-${producto.uuid}`}
                variante="secundario"
                onClick={() => elegir(producto)}
              >
                {producto.nombre}
              </Boton>
            ))}
            {masVendidos.length > MAX_MAS_VENDIDOS && (
              <Boton
                aiId={`${prefijo}.ver-todos`}
                variante="discreto"
                onClick={() => setVerTodos((actual) => !actual)}
              >
                {verTodos ? 'Ver solo los más vendidos' : 'Ver todos'}
              </Boton>
            )}
          </div>
        </div>
      )}
      {sugerencias.length > 0 && (
        <div className={estilos.sugerencias} data-ai-id={`${prefijo}.sugerencias`}>
          {sugerencias.map((producto, indice) => (
            <Boton
              key={producto.uuid}
              aiId={`${prefijo}.sugerido-${indice}`}
              variante="secundario"
              onClick={() => elegir(producto)}
            >
              {`${producto.nombre} (quedan ${formatearCantidad(aMilesimas(producto.stock_actual), producto.unidad)})`}
            </Boton>
          ))}
        </div>
      )}
      <div className={estilos.filaCampos}>
        {elegido ? (
          <>
            <Campo
              id={`${prefijo}-cantidad`}
              aiId={`${prefijo}.cantidad`}
              etiqueta={`¿Cuántos ${unidadEnPlural(elegido.unidad)}?`}
              ayuda="Se descuenta del inventario"
              valor={cantidad}
              alCambiar={cambiarCantidad}
              autoComplete="off"
              inputMode="decimal"
              maxLength={60}
            />
            <Campo
              id={`${prefijo}-monto`}
              aiId={`${prefijo}.monto`}
              etiqueta="Monto en soles"
              ayuda={
                elegido.precio_venta
                  ? 'Calculado con el precio; puedes cambiarlo'
                  : 'Lo que cobras por este producto'
              }
              valor={monto}
              alCambiar={(valor) => {
                setMonto(valor)
                setMontoEscrito(true)
              }}
              inputMode="decimal"
              autoComplete="off"
              error={error}
            />
          </>
        ) : (
          <>
            <Campo
              id={`${prefijo}-monto`}
              aiId={`${prefijo}.monto`}
              etiqueta="Monto en soles"
              ayuda="Lo que cobras por este producto (obligatorio)"
              valor={monto}
              alCambiar={(valor) => {
                setMonto(valor)
                setMontoEscrito(true)
              }}
              inputMode="decimal"
              autoComplete="off"
              error={error}
            />
            <Campo
              id={`${prefijo}-cantidad`}
              aiId={`${prefijo}.cantidad`}
              etiqueta="Cantidad (opcional)"
              ayuda="Por ejemplo: 2 kg"
              valor={cantidad}
              alCambiar={cambiarCantidad}
              autoComplete="off"
              maxLength={60}
            />
          </>
        )}
      </div>
      {hayBalanza && (!elegido || elegido.unidad === 'kg') && (
        <div className={estilos.sugerencias}>
          <Boton aiId={`${prefijo}.usar-balanza`} variante="secundario" onClick={pesar}>
            Usar el peso de la balanza
          </Boton>
          {notaPeso && <Nota>{notaPeso}</Nota>}
        </div>
      )}
      <Boton tipo="submit" aiId={`${prefijo}.agregar`} variante="secundario">
        Agregar producto
      </Boton>
    </form>
  )
}

function unidadEnPlural(unidad: ProductoCable['unidad']): string {
  return unidad === 'unidad' ? 'unidades' : unidad === 'kg' ? 'kilos' : 'litros'
}

export function FormularioNuevaOrden({
  alTerminar,
  enModal = false,
}: {
  alTerminar: () => void
  enModal?: boolean
}) {
  const abrirOrden = useVentas((estado) => estado.abrirOrden)
  const [nombre, setNombre] = useState('')

  const contenido = (
    <form
      className={estilos.formulario}
      data-ai-id={enModal ? 'ventas.nueva-orden' : undefined}
      onSubmit={(evento) => {
        evento.preventDefault()
        void abrirOrden({ nombreOrden: nombre.trim() || undefined })
        alTerminar()
      }}
    >
      {!enModal && <TituloSeccion>Nueva orden</TituloSeccion>}
      <Campo
        id="nueva-orden-nombre"
        aiId="ventas.nueva-orden.nombre"
        etiqueta="Nombre de la orden (opcional)"
        ayuda="Por ejemplo: Mesa 2, Restaurante Doña Carmen"
        valor={nombre}
        alCambiar={setNombre}
        autoFocus
        maxLength={120}
      />
      <div className={estilos.accionesCabecera}>
        <Boton tipo="submit" aiId="ventas.nueva-orden.abrir">
          Abrir orden
        </Boton>
        <Boton aiId="ventas.nueva-orden.cancelar" variante="discreto" onClick={alTerminar}>
          Cancelar
        </Boton>
      </div>
    </form>
  )

  return enModal ? contenido : <Tarjeta aiId="ventas.nueva-orden">{contenido}</Tarjeta>
}

export function FormularioVentaRapida({
  alTerminar,
  alAbrirOrdenNormal,
  enModal = false,
}: {
  alTerminar: () => void
  alAbrirOrdenNormal?: () => void
  enModal?: boolean
}) {
  const ventaRapida = useVentas((estado) => estado.ventaRapida)
  const [monto, setMonto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [superaTope, setSuperaTope] = useState(false)
  // Confirmación grande y tope de venta rápida (Orden 11, paso 3)
  const umbral = useAjustes((estado) => estado.umbralConfirmacionCobro)
  const tope = useAjustes((estado) => estado.topeVentaRapida)
  const [confirmandoCobro, setConfirmandoCobro] = useState<{
    metodo: MetodoPago
    centimos: number
    botonOrigen: React.RefObject<HTMLButtonElement | null>
  } | null>(null)
  const botonCobrarEfectivoRef = useRef<HTMLButtonElement>(null)
  const botonCobrarYapeRef = useRef<HTMLButtonElement>(null)

  const registrar = (metodo: MetodoPago) => {
    setSuperaTope(false)
    const centimos = leerMontoEscrito(monto)
    if (centimos === null || centimos === 0) return setError('Escribe el monto cobrado, por ejemplo 20')
    if (centimos > tope) {
      setSuperaTope(true)
      return setError(`El monto supera el tope de ${formatearCentimos(tope)}. Registra una orden normal.`)
    }
    if (centimos >= umbral) {
      const botonOrigen = metodo === 'efectivo' ? botonCobrarEfectivoRef : botonCobrarYapeRef
      setConfirmandoCobro({ metodo, centimos, botonOrigen })
      return
    }
    void ventaRapida(centimos, metodo)
    alTerminar()
  }

  const cuerpoRapida = (
    <div className={estilos.formulario} data-ai-id={enModal ? 'ventas.venta-rapida' : undefined}>
      {!enModal && <TituloSeccion>Venta rápida</TituloSeccion>}
      <Campo
        id="venta-rapida-monto"
        aiId="ventas.venta-rapida.monto"
        etiqueta="¿Cuánto cobraste?"
        ayuda="Solo el monto. El detalle lo completas después, cuando tengas un momento."
        valor={monto}
        alCambiar={(valor) => {
          setMonto(valor)
          setSuperaTope(false)
        }}
        inputMode="decimal"
        autoFocus
        error={error}
      />
      {superaTope && alAbrirOrdenNormal && (
        <Boton aiId="ventas.venta-rapida.ir-orden" variante="secundario" onClick={alAbrirOrdenNormal}>
          Abrir una orden normal
        </Boton>
      )}
      <div className={estilos.accionesCabecera}>
        <Boton
          referencia={botonCobrarEfectivoRef}
          aiId="ventas.venta-rapida.efectivo"
          onClick={() => registrar('efectivo')}
        >
          Cobré en efectivo
        </Boton>
        <Boton
          referencia={botonCobrarYapeRef}
          aiId="ventas.venta-rapida.yape"
          variante="secundario"
          onClick={() => registrar('yape_plin')}
        >
          Cobré con Yape o Plin
        </Boton>
        <Boton aiId="ventas.venta-rapida.cancelar" variante="discreto" onClick={alTerminar}>
          Cancelar
        </Boton>
      </div>
    </div>
  )

  return (
    <>
      {enModal ? cuerpoRapida : <Tarjeta aiId="ventas.venta-rapida">{cuerpoRapida}</Tarjeta>}
      {/* Confirmación grande de venta rápida (Orden 11, paso 3) */}
      <ConfirmacionCobro
        abierto={confirmandoCobro !== null}
        centimos={confirmandoCobro?.centimos ?? 0}
        que="la venta rápida"
        alConfirmar={() => {
          if (confirmandoCobro) {
            void ventaRapida(confirmandoCobro.centimos, confirmandoCobro.metodo)
            alTerminar()
          }
          setConfirmandoCobro(null)
        }}
        alCancelar={() => setConfirmandoCobro(null)}
        botonOrigen={confirmandoCobro?.botonOrigen ?? null}
      />
    </>
  )
}

/** Elegir (o registrar) el cliente al que se le fía. */
export function SelectorCliente({
  alElegir,
  alCancelar,
  titulo = 'Elegir cliente para fiar',
  enModal = false,
}: {
  alElegir: (cliente: ClienteCable) => void
  alCancelar: () => void
  titulo?: string
  enModal?: boolean
}) {
  const clientes = useVentas((estado) => estado.clientes)
  const buscarClientes = useVentas((estado) => estado.buscarClientes)
  const crearCliente = useVentas((estado) => estado.crearCliente)
  const [buscado, setBuscado] = useState('')
  const [telefono, setTelefono] = useState('')
  const [registrando, setRegistrando] = useState(false)

  useEffect(() => {
    const espera = window.setTimeout(() => void buscarClientes(buscado), 250)
    return () => window.clearTimeout(espera)
  }, [buscado, buscarClientes])

  const cuerpo = (
    <div className={estilos.formulario} data-ai-id={enModal ? 'ventas.selector-cliente' : undefined}>
      {!enModal && <TituloSeccion>{titulo}</TituloSeccion>}
      <Campo
        id="selector-cliente-nombre"
        aiId="ventas.selector-cliente.buscar"
        etiqueta="¿A quién le fías?"
        ayuda="Escribe parte del nombre"
        valor={buscado}
        alCambiar={setBuscado}
        autoFocus
        autoComplete="off"
        maxLength={120}
      />
      <ul className={estilos.resultados} aria-label="Clientes encontrados">
        {clientes.map((cliente) => (
          <li key={cliente.uuid}>
            <Boton
              aiId={`ventas.selector-cliente.cliente-${cliente.uuid}`}
              variante="discreto"
              anchoCompleto
              onClick={() => alElegir(cliente)}
            >
              {cliente.nombre}
            </Boton>
          </li>
        ))}
      </ul>
      {clientes.length === 0 && (
        <Nota>
          {buscado.trim()
            ? 'No hay clientes con ese nombre todavía. Toca el botón de abajo para registrarlo.'
            : 'Todavía no tienes clientes guardados. Escribe el nombre arriba y regístralo abajo.'}
        </Nota>
      )}

      {registrando ? (
        <>
          <Nota>Se registrará al cliente con el nombre escrito arriba en «¿A quién le fías?».</Nota>
          <Campo
            id="selector-cliente-telefono"
            aiId="ventas.selector-cliente.telefono"
            etiqueta="Teléfono (opcional)"
            valor={telefono}
            alCambiar={setTelefono}
            inputMode="tel"
            maxLength={20}
          />
          <div className={estilos.accionesCabecera}>
            <Boton
              aiId="ventas.selector-cliente.guardar"
              deshabilitado={!buscado.trim()}
              onClick={() => void crearCliente(buscado.trim(), telefono.trim()).then(alElegir)}
            >
              {buscado.trim() ? `Registrar a ${buscado.trim()}` : 'Escribe el nombre arriba para registrarlo'}
            </Boton>
            <Boton
              aiId="ventas.selector-cliente.volver-lista"
              variante="discreto"
              onClick={() => setRegistrando(false)}
            >
              Volver a la lista
            </Boton>
          </div>
        </>
      ) : (
        <Boton
          aiId="ventas.selector-cliente.nuevo"
          variante="secundario"
          onClick={() => setRegistrando(true)}
        >
          {buscado.trim() &&
          !clientes.some((c) => c.nombre.trim().toLowerCase() === buscado.trim().toLowerCase())
            ? `Registrar a «${buscado.trim()}» como cliente nuevo`
            : 'Es un cliente nuevo'}
        </Boton>
      )}
      <Boton aiId="ventas.selector-cliente.cancelar" variante="discreto" onClick={alCancelar}>
        Cancelar
      </Boton>
    </div>
  )

  return enModal ? cuerpo : <Tarjeta aiId="ventas.selector-cliente">{cuerpo}</Tarjeta>
}
