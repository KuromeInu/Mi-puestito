import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { SinConexion, pedir } from '../../api/cliente'
import {
  aCentimos,
  formatearCentimos,
  leerMontoEscrito,
  type EstadoRecepcion,
  type OrdenCompraCable,
  type ProductoFrecuenteCable,
  type ProveedorCable,
  type UbicacionCable,
} from '../../api/contrato'
import { Aviso, Boton, Campo, Monto, Nota, Tarjeta, TituloPagina, TituloSeccion } from '../../ui/componentes'
import { useNavegacion } from '../../stores/navegacion'
import { usePuesto } from '../../stores/puesto'
import { useSesion } from '../../stores/sesion'
import { useInventario } from '../inventario/almacen'
import { EscanearCodigo } from '../perifericos/EscanearCodigo'
import { EscanearProducto } from '../perifericos/EscanearProducto'
import { esCodigoStand } from '../perifericos/validarCodigo'
import { diaPeruano, useCompras, type EntradaRecepcion, type ItemNuevo } from './almacen'
import estilos from './Compras.module.css'
import { Pantalla } from '../../ui/Pantalla'

// ---------------------------------------------------------------- proveedor

/**
 * Alta de proveedor. Pensada para pasarle la tablet: el proveedor llena sus propios
 * datos, y solo el nombre es obligatorio. El RUC se escribe, no se consulta en SUNAT.
 */
function RegistroProveedor({
  alTerminar,
  alCancelar,
  nombreInicial,
}: {
  alTerminar: (proveedor: ProveedorCable) => void
  alCancelar: () => void
  nombreInicial: string
}) {
  const proveedores = useCompras((estado) => estado.proveedores)
  const registrarProveedor = useCompras((estado) => estado.registrarProveedor)
  const [nombre, setNombre] = useState(nombreInicial)
  const [empresa, setEmpresa] = useState('')
  const [ruc, setRuc] = useState('')
  const [telefono, setTelefono] = useState('')
  const [categoria, setCategoria] = useState('')
  const [error, setError] = useState<string | null>(null)

  const guardar = async (evento: FormEvent) => {
    evento.preventDefault()
    if (!nombre.trim()) return setError('Escribe el nombre del proveedor.')
    const rucLimpio = ruc.trim()
    if (rucLimpio && !/^\d{11}$/.test(rucLimpio)) return setError('El RUC tiene 11 números.')
    const conRuc = rucLimpio && proveedores.find((p) => p.ruc === rucLimpio)
    if (conRuc) return setError(`Ese RUC ya está registrado a nombre de ${conRuc.nombre}.`)
    alTerminar(
      await registrarProveedor({
        nombre: nombre.trim(),
        empresa: empresa.trim(),
        ruc: rucLimpio,
        telefono: telefono.trim(),
        categoria: categoria.trim(),
      }),
    )
  }

  return (
    <form
      className={estilos.formulario}
      onSubmit={(evento) => void guardar(evento)}
      data-ai-id="compras.proveedor"
    >
      <TituloSeccion>Datos del proveedor</TituloSeccion>
      <Nota>Puedes pasarle la tablet para que los llene. Solo el nombre es obligatorio.</Nota>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className={estilos.filaCampos}>
        <Campo
          id="prov-nombre"
          aiId="compras.proveedor-nombre"
          etiqueta="Nombre"
          ayuda="Solo este campo es obligatorio"
          valor={nombre}
          alCambiar={setNombre}
        />
      </div>
      <Nota>Datos opcionales (puedes llenarlos después):</Nota>
      <div className={estilos.filaCampos}>
        <Campo
          id="prov-empresa"
          aiId="compras.proveedor-empresa"
          etiqueta="Empresa (opcional)"
          valor={empresa}
          alCambiar={setEmpresa}
        />
        <Campo
          id="prov-telefono"
          aiId="compras.proveedor-telefono"
          etiqueta="Teléfono (opcional)"
          valor={telefono}
          alCambiar={setTelefono}
          inputMode="tel"
          maxLength={20}
        />
        <Campo
          id="prov-categoria"
          aiId="compras.proveedor-categoria"
          etiqueta="Qué vende (opcional)"
          valor={categoria}
          alCambiar={setCategoria}
          maxLength={80}
        />
        <Campo
          id="prov-ruc"
          aiId="compras.proveedor-ruc"
          etiqueta="RUC (opcional)"
          valor={ruc}
          alCambiar={setRuc}
          inputMode="numeric"
          maxLength={11}
        />
      </div>
      <div className={estilos.acciones}>
        <Boton aiId="compras.proveedor-guardar" tipo="submit">
          Guardar proveedor
        </Boton>
        <Boton aiId="compras.proveedor-cancelar" variante="discreto" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  )
}

function ElegirProveedor({
  alElegir,
  alVolver,
}: {
  alElegir: (proveedor: ProveedorCable) => void
  alVolver?: () => void
}) {
  const proveedores = useCompras((estado) => estado.proveedores)
  const [busqueda, setBusqueda] = useState('')
  const [registrando, setRegistrando] = useState(false)

  const texto = busqueda.trim().toLowerCase()
  const visibles = proveedores.filter(
    (p) =>
      p.nombre.toLowerCase().includes(texto) ||
      (p.empresa ?? '').toLowerCase().includes(texto) ||
      (p.ruc ?? '').includes(texto),
  )

  if (registrando) {
    return (
      <RegistroProveedor
        nombreInicial={busqueda.trim()}
        alTerminar={alElegir}
        alCancelar={() => setRegistrando(false)}
      />
    )
  }
  return (
    <>
      <TituloSeccion>¿A qué proveedor le pides?</TituloSeccion>
      <Campo
        id="buscar-proveedor"
        aiId="compras.buscar-proveedor"
        etiqueta="Buscar por nombre, empresa o RUC"
        valor={busqueda}
        alCambiar={setBusqueda}
      />
      <div className={estilos.opciones}>
        {visibles.map((proveedor) => (
          <Boton
            key={proveedor.uuid}
            aiId={`compras.elegir-${proveedor.uuid}`}
            variante="secundario"
            onClick={() => alElegir(proveedor)}
          >
            {proveedor.empresa ? `${proveedor.nombre} (${proveedor.empresa})` : proveedor.nombre}
          </Boton>
        ))}
      </div>
      {visibles.length === 0 && <Nota>No encontramos a ese proveedor. Puedes registrarlo.</Nota>}
      <div className={estilos.acciones}>
        <Boton aiId="compras.registrar-proveedor" variante="discreto" onClick={() => setRegistrando(true)}>
          Registrar proveedor nuevo
        </Boton>
        {alVolver && (
          <Boton aiId="compras.nuevo-cancelar" variante="discreto" onClick={alVolver}>
            Volver a Compras
          </Boton>
        )}
      </div>
    </>
  )
}

// ---------------------------------------------------------------- pedido

const OPCIONES_LLEGADA = [
  { dias: 0, nombre: 'Hoy' },
  { dias: 1, nombre: 'Mañana' },
  { dias: 2, nombre: 'Pasado mañana' },
]

export function NuevoPedido({ alTerminar }: { alTerminar: () => void }) {
  const crearPedido = useCompras((estado) => estado.crearPedido)
  const [proveedor, setProveedor] = useState<ProveedorCable | null>(null)
  const [frecuentes, setFrecuentes] = useState<ProductoFrecuenteCable[]>([])
  const [items, setItems] = useState<ItemNuevo[]>([])
  const [nombre, setNombre] = useState('')
  const [cantidad, setCantidad] = useState('')
  const [monto, setMonto] = useState('')
  const [fecha, setFecha] = useState(diaPeruano(1))
  const [error, setError] = useState<string | null>(null)
  // Para reconocer el código escaneado (lo guardado en el dispositivo vale sin red)
  const proyecto = useSesion((estado) => estado.proyecto)
  const productosInventario = useInventario((estado) => estado.productos)
  const proyectoInventario = useInventario((estado) => estado.proyecto)
  const iniciarInventario = useInventario((estado) => estado.iniciar)
  useEffect(() => {
    if (proyecto && proyectoInventario !== proyecto) void iniciarInventario(proyecto).catch(() => {})
  }, [proyecto, proyectoInventario, iniciarInventario])

  useEffect(() => {
    if (!proveedor) return
    let vigente = true
    pedir<ProductoFrecuenteCable[]>('GET', `/api/compras/proveedores/${proveedor.uuid}/frecuentes`)
      .then((lista) => {
        if (vigente) setFrecuentes(lista)
      })
      .catch((fallo: unknown) => {
        // Sin red, o un proveedor aún sin enviar: el pedido se arma igual, sin sugerencias
        if (!(fallo instanceof SinConexion)) setFrecuentes([])
      })
    return () => {
      vigente = false
    }
  }, [proveedor])

  const total = items.reduce((suma, item) => suma + item.centimos, 0)
  const sugeridos = frecuentes.filter(
    (f) => !items.some((item) => item.nombre.toLowerCase() === f.nombre_producto.toLowerCase()),
  )

  const agregar = (evento: FormEvent) => {
    evento.preventDefault()
    if (!nombre.trim()) return setError('Escribe qué producto pides.')
    const centimos = leerMontoEscrito(monto)
    if (!centimos) return setError('Escribe cuánto cuesta en total, por ejemplo 180')
    setItems([...items, { nombre: nombre.trim(), cantidad: cantidad.trim(), centimos }])
    setNombre('')
    setCantidad('')
    setMonto('')
    setError(null)
  }

  const guardar = (borrador: boolean) => {
    if (!proveedor || items.length === 0) return
    void crearPedido({ proveedor, items, fechaEstimada: fecha || undefined, borrador })
    alTerminar()
  }

  return (
    <Pantalla aiId="compras.nuevo">
      <TituloPagina>Nuevo pedido</TituloPagina>
      <Nota>
        {!proveedor
          ? 'Paso 1 de 2: elige a quién le vas a pedir o regístralo.'
          : 'Paso 2 de 2: agrega los productos y elige cuándo llega.'}
      </Nota>
      {!proveedor ? (
        <ElegirProveedor alElegir={setProveedor} alVolver={alTerminar} />
      ) : (
        <>
          <div className={estilos.fila}>
            <div className={estilos.nombre}>{proveedor.nombre}</div>
            <Boton aiId="compras.cambiar-proveedor" variante="discreto" onClick={() => setProveedor(null)}>
              Cambiar proveedor
            </Boton>
          </div>

          {sugeridos.length > 0 && (
            <>
              <TituloSeccion>Lo que le sueles pedir</TituloSeccion>
              <div className={estilos.opciones}>
                {sugeridos.map((producto, indice) => (
                  <Boton
                    key={producto.nombre_producto}
                    aiId={`compras.sugerido-${indice}`}
                    variante="secundario"
                    onClick={() => {
                      setNombre(producto.nombre_producto)
                      setCantidad(producto.cantidad ?? '')
                      setMonto(producto.monto)
                    }}
                  >
                    {`${producto.nombre_producto}${producto.cantidad ? ` · ${producto.cantidad}` : ''}`}
                  </Boton>
                ))}
              </div>
            </>
          )}

          <form className={estilos.formulario} onSubmit={agregar}>
            <TituloSeccion>Agregar producto</TituloSeccion>
            {error && <Aviso tipo="error">{error}</Aviso>}
            <div className={estilos.filaCampos}>
              <Campo
                id="item-nombre"
                aiId="compras.item-nombre"
                etiqueta="Producto"
                valor={nombre}
                alCambiar={setNombre}
              />
              <EscanearProducto
                aiId="compras.item-escanear"
                productos={productosInventario}
                alEncontrar={(producto) => setNombre(producto.nombre)}
              />
              <Campo
                id="item-monto"
                aiId="compras.item-monto"
                etiqueta="Monto total en soles"
                valor={monto}
                alCambiar={setMonto}
                inputMode="decimal"
              />
              <Campo
                id="item-cantidad"
                aiId="compras.item-cantidad"
                etiqueta="Cantidad (opcional)"
                ayuda="Opcional, por ejemplo: 2 packs"
                valor={cantidad}
                alCambiar={setCantidad}
                maxLength={60}
              />
            </div>
            <Boton aiId="compras.item-agregar" variante="secundario" tipo="submit">
              Agregar al pedido
            </Boton>
          </form>

          {items.length > 0 && (
            <Tarjeta aiId="compras.resumen-pedido" className={estilos.tarjeta}>
              {items.map((item, indice) => (
                <div key={`${indice}-${item.nombre}`} className={estilos.fila}>
                  <span>
                    {item.nombre}
                    {item.cantidad ? ` · ${item.cantidad}` : ''}
                  </span>
                  <span className={estilos.filaDerecha}>
                    <Monto centimos={item.centimos} />
                    <Boton
                      aiId={`compras.item-quitar-${indice}`}
                      variante="discreto"
                      onClick={() => setItems(items.filter((_, i) => i !== indice))}
                    >
                      Quitar
                    </Boton>
                  </span>
                </div>
              ))}
              <div className={estilos.fila}>
                <span className={estilos.nombre}>Total</span>
                <Monto centimos={total} tamano="orden" tono="pendiente" />
              </div>
            </Tarjeta>
          )}

          <TituloSeccion>¿Cuándo llega?</TituloSeccion>
          <div className={estilos.opciones}>
            {OPCIONES_LLEGADA.map(({ dias, nombre: nombreDia }) => (
              <Boton
                key={dias}
                aiId={`compras.llegada-${dias}`}
                variante="secundario"
                presionado={fecha === diaPeruano(dias)}
                onClick={() => setFecha(diaPeruano(dias))}
              >
                {nombreDia}
              </Boton>
            ))}
          </div>
          <Campo
            id="fecha-llegada"
            aiId="compras.llegada-fecha"
            etiqueta="U otro día"
            type="date"
            valor={fecha}
            alCambiar={setFecha}
          />

          <div className={estilos.acciones}>
            <Boton
              aiId="compras.pedido-guardar"
              deshabilitado={items.length === 0}
              onClick={() => guardar(false)}
            >
              Guardar pedido
            </Boton>
            <Boton
              aiId="compras.pedido-borrador"
              variante="secundario"
              deshabilitado={items.length === 0}
              onClick={() => guardar(true)}
            >
              Guardar como borrador
            </Boton>
            <Boton aiId="compras.pedido-cancelar" variante="discreto" onClick={alTerminar}>
              Cancelar
            </Boton>
          </div>
        </>
      )}
    </Pantalla>
  )
}

// ---------------------------------------------------------------- recepción

interface ProductoInventario {
  nombre: string
  unidad: string
  codigo_barras: string | null
}

interface Marca {
  estado: EstadoRecepcion
  sustituto: string
  montoSustituto: string
  cantidadStock: string
  venceEl: string
}

const MARCA_VACIA: Marca = {
  estado: 'pendiente',
  sustituto: '',
  montoSustituto: '',
  cantidadStock: '',
  venceEl: '',
}

const UNIDADES: Record<string, string> = { unidad: 'unidades', kg: 'kg', litro: 'litros' }

/** Checklist de llegada: recibido, no llegó o cambió. El monto a pagar se recalcula a la vista. */
export function ChecklistRecepcion({
  orden,
  alTerminar,
}: {
  orden: OrdenCompraCable
  alTerminar: (conPendientesInventario?: boolean) => void
}) {
  const recibir = useCompras((estado) => estado.recibir)
  const [marcas, setMarcas] = useState<Record<string, Marca>>({})
  const [enInventario, setEnInventario] = useState<ProductoInventario[]>([])
  // Dónde se descarga (ADR-066). Por defecto, el puesto de este celular
  const [lugares, setLugares] = useState<UbicacionCable[]>([])
  const [destino, setDestino] = useState<string | null>(usePuesto.getState().puestoUuid)
  const [cambiarDestino, setCambiarDestino] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [escaneado, setEscaneado] = useState<string | null>(null)

  // Lo ya confirmado en una llegada anterior no se vuelve a preguntar
  const porConfirmar = orden.items.filter((item) => item.estado_recepcion === 'pendiente')

  useEffect(() => {
    // Inventario es opcional: sin él (o sin red) simplemente no se pregunta la cantidad
    pedir<ProductoInventario[]>('GET', '/api/inventario/productos')
      .then(setEnInventario)
      .catch(() => setEnInventario([]))
    // Igual de opcional: sin la lista, el servidor elige el primer puesto que almacena
    pedir<UbicacionCable[]>('GET', '/api/inventario/ubicaciones')
      .then((todas) => setLugares(todas.filter((u) => u.activa)))
      .catch(() => setLugares([]))
  }, [])

  const marcaDe = (uuid: string) => marcas[uuid] ?? MARCA_VACIA
  const cambiar = (uuid: string, cambio: Partial<Marca>) =>
    setMarcas({ ...marcas, [uuid]: { ...marcaDe(uuid), ...cambio } })
  const productoDe = (nombre: string) =>
    enInventario.find((p) => p.nombre.toLowerCase() === nombre.trim().toLowerCase())

  const montoReal = useMemo(() => {
    let total = 0
    for (const item of orden.items) {
      if (item.estado_recepcion === 'recibido') total += aCentimos(item.monto)
      else if (item.estado_recepcion === 'cambiado') total += aCentimos(item.monto_sustituto ?? '0')
      else if (marcas[item.uuid]?.estado === 'recibido') total += aCentimos(item.monto)
      else if (marcas[item.uuid]?.estado === 'cambiado') {
        total += leerMontoEscrito(marcas[item.uuid].montoSustituto) ?? 0
      }
    }
    return total
  }, [orden.items, marcas])

  const confirmar = () => {
    const entradas: EntradaRecepcion[] = []
    for (const item of porConfirmar) {
      const marca = marcaDe(item.uuid)
      const entrada: EntradaRecepcion = { itemUuid: item.uuid, estado: marca.estado }
      if (marca.estado === 'cambiado') {
        const montoSustituto = leerMontoEscrito(marca.montoSustituto)
        if (!marca.sustituto.trim() || montoSustituto === null) {
          return setError(`Falta qué llegó en lugar de ${item.nombre_producto} y cuánto cuesta.`)
        }
        entrada.productoSustituto = marca.sustituto.trim()
        entrada.montoSustitutoCentimos = montoSustituto
      }
      if (marca.estado === 'recibido' || marca.estado === 'cambiado') {
        if (marca.cantidadStock.trim()) {
          if (!/^\d+([.,]\d{1,3})?$/.test(marca.cantidadStock.trim())) {
            return setError(`La cantidad de ${item.nombre_producto} debe ser un número.`)
          }
          entrada.cantidadStock = marca.cantidadStock.trim().replace(',', '.')
        }
        if (marca.venceEl.trim()) {
          entrada.venceEl = marca.venceEl.trim()
        }
      }
      entradas.push(entrada)
    }
    if (entradas.every((e) => e.estado === 'pendiente')) {
      return setError('Marca al menos un producto: llegó, no llegó o cambió.')
    }
    const conPendientesInventario = entradas.some(
      (e) => (e.estado === 'recibido' || e.estado === 'cambiado') && !e.cantidadStock,
    )
    void recibir(orden.uuid, entradas, destino)
    alTerminar(conPendientesInventario)
  }

  const lugarActual = lugares.find((u) => u.uuid === destino)

  return (
    <Pantalla aiId="compras.recepcion">
      <TituloPagina>{`Llegó el pedido de ${orden.proveedor}`}</TituloPagina>
      <Nota>Revisa cada producto. Lo que marques como pendiente queda para cuando llegue.</Nota>
      {error && <Aviso tipo="error">{error}</Aviso>}

      {lugares.length > 0 && (
        <Tarjeta aiId="compras.recepcion-destino" className={estilos.tarjeta}>
          <fieldset className={estilos.grupoSinBorde}>
            <div className={estilos.fila}>
              <div>
                <legend className={estilos.nombre}>¿En qué stand o puesto se descarga?</legend>
                <Nota>
                  {lugarActual
                    ? `Se descarga en: ${lugarActual.corto} · ${lugarActual.nombre}`
                    : 'Se descargará en el primer puesto que almacena o elige uno abajo.'}
                </Nota>
              </div>
              <div className={estilos.filaDerecha}>
                <EscanearCodigo
                  aiId="compras.recepcion-escanear-destino"
                  etiqueta="Escanear QR del stand destino"
                  tipoEsperado="stand"
                  alEncontrar={(codigo) => {
                    if (!esCodigoStand(codigo)) {
                      setError('Ese código es de un producto, no el QR de un stand o puesto.')
                      return
                    }
                    const limpio = codigo.trim().toUpperCase()
                    const hallado = lugares.find(
                      (u) => u.codigo.toUpperCase() === limpio || u.corto.toUpperCase() === limpio,
                    )
                    if (hallado) {
                      setError(null)
                      setDestino(hallado.uuid)
                      setCambiarDestino(false)
                    } else {
                      setError(`El código «${codigo}» no corresponde a ningún stand o puesto.`)
                    }
                  }}
                />
                {lugares.length > 1 && (
                  <Boton
                    aiId="compras.recepcion-cambiar-destino"
                    variante="discreto"
                    onClick={() => setCambiarDestino((v) => !v)}
                  >
                    {cambiarDestino ? 'Ocultar lista' : 'Cambiar lugar'}
                  </Boton>
                )}
              </div>
            </div>
            {(cambiarDestino || !lugarActual) && (
              <div className={estilos.opciones}>
                {lugares.map((lugar) => {
                  const puesto = lugares.find((u) => u.uuid === lugar.puesto_uuid)
                  const texto =
                    lugar.nivel === 'puesto'
                      ? `${lugar.corto} · ${lugar.nombre}`
                      : `${lugar.corto} · ${lugar.nombre} (${puesto?.nombre ?? ''})`
                  return (
                    <Boton
                      key={lugar.uuid}
                      aiId={`compras.recepcion-destino-${lugar.corto}`}
                      variante="secundario"
                      presionado={destino === lugar.uuid}
                      onClick={() => {
                        setDestino(lugar.uuid)
                        setCambiarDestino(false)
                      }}
                    >
                      {texto}
                    </Boton>
                  )
                })}
              </div>
            )}
            {lugares.length === 1 && (
              <div className={estilos.fila}>
                <Nota>
                  Solo hay 1 puesto creado. Si usas más puestos o estantes, créalos en «Puestos y estantes».
                </Nota>
                <Boton
                  aiId="compras.recepcion-ir-puestos"
                  variante="discreto"
                  onClick={() => useNavegacion.getState().irA('puestos')}
                >
                  Ir a Puestos y estantes
                </Boton>
              </div>
            )}
          </fieldset>
        </Tarjeta>
      )}

      <div className={estilos.bloque} data-ai-id="compras.recepcion-escaneo">
        <EscanearProducto
          aiId="compras.recepcion-escanear"
          etiqueta="Escanear lo que llegó"
          productos={enInventario}
          alEncontrar={(producto) => {
            const item = porConfirmar.find(
              (i) => i.nombre_producto.trim().toLowerCase() === producto.nombre.trim().toLowerCase(),
            )
            if (item) {
              const marcaActual = marcaDe(item.uuid)
              const actualNum = Number((marcaActual.cantidadStock || '0').replace(',', '.'))
              const nuevoStock =
                producto.unidad === 'unidad' && !Number.isNaN(actualNum)
                  ? String(actualNum + 1)
                  : marcaActual.cantidadStock
              cambiar(item.uuid, { estado: 'recibido', cantidadStock: nuevoStock })
            }
            setEscaneado(
              item
                ? `${producto.nombre}: marcado como «Llegó».`
                : `${producto.nombre} no está en este pedido. Si llegó en lugar de otro, marca ese otro como «Cambió».`,
            )
          }}
        />
        {escaneado && <Nota>{escaneado}</Nota>}
      </div>

      {porConfirmar.map((item) => {
        const marca = marcaDe(item.uuid)
        const nombreFinal = marca.estado === 'cambiado' ? marca.sustituto : item.nombre_producto
        const enStock = productoDe(nombreFinal)
        return (
          <Tarjeta key={item.uuid} aiId={`compras.check-${item.uuid}`} className={estilos.tarjeta}>
            <div className={estilos.fila}>
              <div>
                <div className={estilos.nombre}>{item.nombre_producto}</div>
                {item.cantidad && <Nota>{item.cantidad}</Nota>}
              </div>
              <Monto centimos={aCentimos(item.monto)} />
            </div>
            <div className={estilos.opciones}>
              {(
                [
                  ['recibido', 'Llegó'],
                  ['no_recibido', 'No llegó'],
                  ['cambiado', 'Cambió'],
                ] as const
              ).map(([estado, texto]) => (
                <Boton
                  key={estado}
                  aiId={`compras.check-${estado}-${item.uuid}`}
                  variante="secundario"
                  presionado={marca.estado === estado}
                  onClick={() => cambiar(item.uuid, { estado })}
                >
                  {texto}
                </Boton>
              ))}
            </div>

            {marca.estado === 'no_recibido' && (
              <div className={estilos.bloque}>
                <Nota>Se saca del pedido y no se paga.</Nota>
                <div className={estilos.opciones}>
                  {orden.proveedor_telefono && (
                    <a
                      className={estilos.enlaceLlamar}
                      href={`tel:${orden.proveedor_telefono}`}
                      data-ai-id={`compras.llamar-${item.uuid}`}
                    >
                      {`Llamar a ${orden.proveedor}`}
                    </a>
                  )}
                  <Boton
                    aiId={`compras.check-pendiente-${item.uuid}`}
                    variante="discreto"
                    onClick={() => cambiar(item.uuid, { estado: 'pendiente' })}
                  >
                    Mejor dejarlo pendiente
                  </Boton>
                </div>
              </div>
            )}

            {marca.estado === 'cambiado' && (
              <div className={estilos.filaCampos}>
                <Campo
                  id={`sustituto-${item.uuid}`}
                  aiId={`compras.sustituto-${item.uuid}`}
                  etiqueta="¿Qué llegó en su lugar?"
                  valor={marca.sustituto}
                  alCambiar={(valor) => cambiar(item.uuid, { sustituto: valor })}
                />
                <EscanearProducto
                  aiId={`compras.sustituto-escanear-${item.uuid}`}
                  productos={enInventario}
                  alEncontrar={(producto) => cambiar(item.uuid, { sustituto: producto.nombre })}
                />
                <Campo
                  id={`monto-sustituto-${item.uuid}`}
                  aiId={`compras.monto-sustituto-${item.uuid}`}
                  etiqueta="¿Cuánto cuesta?"
                  valor={marca.montoSustituto}
                  alCambiar={(valor) => cambiar(item.uuid, { montoSustituto: valor })}
                  inputMode="decimal"
                />
              </div>
            )}

            {(marca.estado === 'recibido' || marca.estado === 'cambiado') && enStock && (
              <div className={estilos.filaCampos}>
                <Campo
                  id={`stock-${item.uuid}`}
                  aiId={`compras.stock-${item.uuid}`}
                  etiqueta={`¿Cuántos ${UNIDADES[enStock.unidad] ?? ''} entran al stock de ${enStock.nombre}?`}
                  ayuda="Si lo dejas vacío, quedará en «Pendientes de inventariar» para ubicarlo luego en su stand."
                  valor={marca.cantidadStock}
                  alCambiar={(valor) => cambiar(item.uuid, { cantidadStock: valor })}
                  inputMode="decimal"
                />
                <Campo
                  id={`vence-${item.uuid}`}
                  aiId={`compras.vence-${item.uuid}`}
                  etiqueta="Fecha de caducidad de este lote (opcional)"
                  ayuda="Opcional: si este lote vence en otra fecha"
                  type="date"
                  valor={marca.venceEl}
                  alCambiar={(valor) => cambiar(item.uuid, { venceEl: valor })}
                />
              </div>
            )}
          </Tarjeta>
        )
      })}

      <Tarjeta aiId="compras.monto-real" className={estilos.tarjeta}>
        <div className={estilos.fila}>
          <span className={estilos.nombre}>A pagar por lo que llegó</span>
          <Monto centimos={montoReal} tamano="orden" tono="deuda" />
        </div>
        <Nota>Se había pedido por {formatearCentimos(aCentimos(orden.monto_total))}.</Nota>
      </Tarjeta>

      <div className={estilos.acciones}>
        <Boton aiId="compras.recepcion-confirmar" onClick={confirmar}>
          Confirmar lo que llegó
        </Boton>
        <Boton aiId="compras.recepcion-cancelar" variante="discreto" onClick={alTerminar}>
          Volver sin guardar
        </Boton>
      </div>
    </Pantalla>
  )
}
