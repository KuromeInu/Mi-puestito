import { useEffect, useState, type FormEvent } from 'react'
import type { CausaIngreso, CausaSalida, ProductoCable } from '../../api/contrato'
import { OperacionesRetenidas } from '../../componentes/sincronizacion/EstadoSincronizacion'
import { useNavegacion } from '../../stores/navegacion'
import { usePuesto } from '../../stores/puesto'
import { useSesion } from '../../stores/sesion'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloPagina, TituloSeccion } from '../../ui/componentes'
import { aMilesimas, formatearCantidad, leerCantidadEscrita, useInventario } from '../inventario/almacen'
import { CAUSAS_SALIDA } from '../inventario/causas'
import { nombreDeLugar, useGestion } from './almacen'
import { ElegirLugar, ElegirProducto } from './piezas'
import estilos from './Gestion.module.css'
import { Pantalla } from '../../ui/Pantalla'

/**
 * Ingresos (D-63) y salidas sin venta (D-64): lo que entra o sale del stock sin una compra
 * ni una venta, siempre con su causa y el lugar. Funcionan sin red: van a la cola.
 */

const CAUSAS_INGRESO: { clave: CausaIngreso; nombre: string }[] = [
  { clave: 'bonificacion', nombre: 'Me lo regaló o yapó el proveedor' },
  { clave: 'devolucion_cliente', nombre: 'Un cliente lo devolvió' },
  { clave: 'stock_inicial', nombre: 'Ya lo tenía antes de usar la app' },
  { clave: 'otro', nombre: 'Otro motivo' },
]

function useDatosDeGestion() {
  const proyecto = useSesion((estado) => estado.proyecto)
  const iniciarInventario = useInventario((estado) => estado.iniciar)
  const iniciarGestion = useGestion((estado) => estado.iniciar)
  useEffect(() => {
    if (!proyecto) return
    void iniciarInventario(proyecto)
    void iniciarGestion(proyecto)
  }, [proyecto, iniciarInventario, iniciarGestion])
  return {
    productos: useInventario((estado) => estado.productos),
    ubicaciones: useGestion((estado) => estado.ubicaciones),
  }
}

function MovimientoSimple({ tipo }: { tipo: 'ingreso' | 'salida' }) {
  const { productos, ubicaciones } = useDatosDeGestion()
  const ingreso = useInventario((estado) => estado.ingreso)
  const merma = useInventario((estado) => estado.merma)
  const puestoDelEquipo = usePuesto((estado) => estado.puestoUuid)
  const [producto, setProducto] = useState<ProductoCable | null>(null)
  const [cantidad, setCantidad] = useState('')
  const [causa, setCausa] = useState<string>(tipo === 'ingreso' ? 'bonificacion' : 'vencido')
  const [lugar, setLugar] = useState<string | null>(puestoDelEquipo)
  const [venceEl, setVenceEl] = useState('')
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const id = tipo === 'ingreso' ? 'ingresos' : 'salidas'
  const causas = tipo === 'ingreso' ? CAUSAS_INGRESO : CAUSAS_SALIDA

  const guardar = (evento: FormEvent) => {
    evento.preventDefault()
    setHecho(null)
    if (!producto) return setError('Elige el producto.')
    const milesimas = leerCantidadEscrita(cantidad)
    if (!milesimas) return setError('Escribe la cantidad con números, por ejemplo 2 o 1.5')
    const texto = `${formatearCantidad(milesimas, producto.unidad)} de ${producto.nombre}`
    if (tipo === 'ingreso') {
      void ingreso(producto.uuid, milesimas, causa as CausaIngreso, lugar, nota.trim(), venceEl || null)
    } else {
      void merma(producto.uuid, milesimas, nota.trim(), causa as CausaSalida, lugar, venceEl || null)
    }
    setHecho(tipo === 'ingreso' ? `Anotado: entraron ${texto}.` : `Anotado: salieron ${texto}.`)
    setProducto(null)
    setCantidad('')
    setVenceEl('')
    setNota('')
    setError(null)
  }

  return (
    <Tarjeta aiId={`${id}.formulario`}>
      <form className={estilos.formulario} onSubmit={guardar} noValidate>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {hecho && (
          <Aviso tipo="exito" aiId={`${id}.hecho`}>
            {hecho}
          </Aviso>
        )}
        <ElegirProducto id={id} productos={productos} elegido={producto} alElegir={setProducto} />
        <Campo
          id={`${id}-cantidad`}
          aiId={`${id}.cantidad`}
          etiqueta={tipo === 'ingreso' ? '¿Cuánto entró?' : '¿Cuánto salió?'}
          valor={cantidad}
          alCambiar={setCantidad}
          inputMode="decimal"
        />
        <fieldset className={estilos.grupo}>
          <legend className={estilos.pregunta}>
            {tipo === 'ingreso' ? '¿Por qué entró?' : '¿Por qué salió?'}
          </legend>
          <div className={estilos.opciones}>
            {causas.map(({ clave, nombre }) => (
              <Boton
                key={clave}
                aiId={`${id}.causa-${clave}`}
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
        <ElegirLugar
          id={id}
          pregunta={tipo === 'ingreso' ? '¿Dónde lo pusiste?' : '¿De dónde salió?'}
          lugares={ubicaciones}
          todas={ubicaciones}
          elegido={lugar}
          alElegir={setLugar}
        />
        <Nota>Datos opcionales:</Nota>
        {(!producto || producto.tiene_vencimiento) && (
          <Campo
            id={`${id}-vence`}
            aiId={`${id}.vence`}
            etiqueta="Fecha de caducidad del lote (opcional)"
            ayuda="Opcional: cada lote puede tener una fecha distinta"
            type="date"
            valor={venceEl}
            alCambiar={setVenceEl}
          />
        )}
        <Campo
          id={`${id}-nota`}
          aiId={`${id}.nota`}
          etiqueta="Nota (opcional)"
          ayuda="Opcional"
          valor={nota}
          alCambiar={setNota}
          maxLength={200}
        />
        <Boton aiId={`${id}.guardar`} tipo="submit">
          {tipo === 'ingreso' ? 'Guardar ingreso' : 'Guardar salida'}
        </Boton>
      </form>
    </Tarjeta>
  )
}

export function Ingresos() {
  const irA = useNavegacion((estado) => estado.irA)
  return (
    <Pantalla ancho="amplio" aiId="ingresos">
      <TituloPagina ayuda="Mercadería que entra sin comprarla: una yapa del proveedor, una devolución, lo que ya tenías.">
        Ingresos
      </TituloPagina>
      <div className={estilos.fila}>
        <Nota>¿Llegó un pedido que le hiciste a un proveedor? Se recibe en Compras y entra solo.</Nota>
        <Boton aiId="ingresos.ir-compras" variante="secundario" onClick={() => irA('compras')}>
          Recibir un pedido
        </Boton>
      </div>
      <OperacionesRetenidas />
      <MovimientoSimple tipo="ingreso" />
    </Pantalla>
  )
}

export function Salidas() {
  return (
    <Pantalla ancho="amplio" aiId="salidas">
      <TituloPagina ayuda="Lo que sale sin venderse: vencido, dañado, regalado, para la casa o perdido.">
        Salidas sin venta
      </TituloPagina>
      <OperacionesRetenidas />
      <MovimientoSimple tipo="salida" />
    </Pantalla>
  )
}

/** Traslados (D-57): una lista de productos que pasa de un lugar a otro */
export function Traslados() {
  const { productos, ubicaciones } = useDatosDeGestion()
  const { traslados, trasladar, cargarTraslados, avisosDelTraslado } = useGestion()
  const puestoDelEquipo = usePuesto((estado) => estado.puestoUuid)
  const [origen, setOrigen] = useState<string | null>(null)
  const [destino, setDestino] = useState<string | null>(puestoDelEquipo)
  const [lista, setLista] = useState<{ producto: ProductoCable; milesimas: number }[]>([])
  const [producto, setProducto] = useState<ProductoCable | null>(null)
  const [cantidad, setCantidad] = useState('')
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)

  useEffect(() => {
    void cargarTraslados()
  }, [cargarTraslados])

  const agregar = () => {
    if (!producto) return setError('Elige el producto.')
    const milesimas = leerCantidadEscrita(cantidad)
    if (!milesimas) return setError('Escribe la cantidad con números, por ejemplo 5 o 2.5')
    setLista([...lista.filter((i) => i.producto.uuid !== producto.uuid), { producto, milesimas }])
    setProducto(null)
    setCantidad('')
    setError(null)
  }

  const guardar = (evento: FormEvent) => {
    evento.preventDefault()
    setHecho(null)
    if (!origen || !destino) return setError('Elige de dónde sale y adónde va.')
    if (origen === destino) return setError('El origen y el destino son el mismo lugar.')
    let itemsParaGuardar = lista
    if (producto && cantidad.trim()) {
      const milesimas = leerCantidadEscrita(cantidad)
      if (!milesimas) return setError('Escribe la cantidad con números, por ejemplo 5 o 2.5')
      itemsParaGuardar = [...lista.filter((i) => i.producto.uuid !== producto.uuid), { producto, milesimas }]
    }
    if (itemsParaGuardar.length === 0) return setError('Agrega al menos un producto a la lista.')
    const de = ubicaciones.find((u) => u.uuid === origen)
    const a = ubicaciones.find((u) => u.uuid === destino)
    const descripcion = `Traslado de ${de?.corto ?? '?'} a ${a?.corto ?? '?'}`
    void trasladar({
      origenUuid: origen,
      destinoUuid: destino,
      items: itemsParaGuardar.map((i) => ({ productoUuid: i.producto.uuid, milesimas: i.milesimas })),
      nota: nota.trim(),
      descripcion,
    }).then(() => cargarTraslados())
    setHecho(
      `${descripcion} anotado: ${itemsParaGuardar.length === 1 ? '1 producto' : `${itemsParaGuardar.length} productos`}.`,
    )
    setLista([])
    setProducto(null)
    setCantidad('')
    setNota('')
    setError(null)
  }

  const activas = ubicaciones.filter((u) => u.activa)

  return (
    <Pantalla ancho="amplio" aiId="traslados">
      <TituloPagina ayuda="Mercadería que ya pasó de un puesto o estante a otro. El total no cambia: solo dónde está.">
        Traslados
      </TituloPagina>
      <OperacionesRetenidas />
      {activas.length < 2 && (
        <div className={estilos.fila}>
          <Aviso tipo="info" aiId="traslados.pocos-lugares">
            Necesitas al menos 2 puestos o estantes activos para trasladar mercadería.
          </Aviso>
          <Boton
            aiId="traslados.ir-puestos"
            variante="secundario"
            onClick={() => useNavegacion.getState().irA('puestos')}
          >
            Ir a Puestos y estantes
          </Boton>
        </div>
      )}
      <Tarjeta aiId="traslados.formulario">
        <form className={estilos.formulario} onSubmit={guardar} noValidate>
          {error && <Aviso tipo="error">{error}</Aviso>}
          {avisosDelTraslado.map((texto) => (
            <Aviso key={texto} tipo="pendiente" aiId="traslados.advertencia">
              {texto}
            </Aviso>
          ))}
          {hecho && (
            <Aviso tipo="exito" aiId="traslados.hecho">
              {hecho}
            </Aviso>
          )}
          <ElegirLugar
            id="traslados.origen"
            pregunta="1. ¿De dónde sale?"
            lugares={ubicaciones}
            todas={ubicaciones}
            elegido={origen}
            alElegir={(uuid) => {
              setOrigen(uuid)
              if (destino === uuid) setDestino(null)
            }}
          />
          <TituloSeccion>2. ¿Qué productos recoges?</TituloSeccion>
          {lista.length > 0 && (
            <ul className={estilos.lista} data-ai-id="traslados.lista">
              {lista.map((item) => (
                <li key={item.producto.uuid} className={estilos.fila}>
                  <span>
                    {formatearCantidad(item.milesimas, item.producto.unidad)} de {item.producto.nombre}
                  </span>
                  <Boton
                    aiId={`traslados.quitar-${item.producto.uuid}`}
                    variante="discreto"
                    onClick={() => setLista(lista.filter((i) => i !== item))}
                  >
                    Quitar
                  </Boton>
                </li>
              ))}
            </ul>
          )}
          <ElegirProducto id="traslados" productos={productos} elegido={producto} alElegir={setProducto} />
          <Campo
            id="traslados-cantidad"
            aiId="traslados.cantidad"
            etiqueta="¿Cuánto se lleva?"
            valor={cantidad}
            alCambiar={setCantidad}
            inputMode="decimal"
          />
          <Boton aiId="traslados.agregar" variante="secundario" onClick={agregar}>
            Agregar a la lista
          </Boton>
          <ElegirLugar
            id="traslados.destino"
            pregunta="3. ¿Adónde va?"
            lugares={ubicaciones}
            todas={ubicaciones}
            elegido={destino}
            alElegir={setDestino}
            excluir={origen}
          />
          <Campo
            id="traslados-nota"
            aiId="traslados.nota"
            etiqueta="Nota"
            ayuda="Opcional: quién lo llevó, para qué"
            valor={nota}
            alCambiar={setNota}
            maxLength={200}
          />
          <Boton aiId="traslados.guardar" tipo="submit">
            Guardar traslado
          </Boton>
        </form>
      </Tarjeta>

      <TituloSeccion>Últimos traslados</TituloSeccion>
      {traslados.length === 0 && <Nota>Aún no hay traslados.</Nota>}
      <ul className={estilos.lista} data-ai-id="traslados.historial">
        {traslados.map((t) => {
          const de = ubicaciones.find((u) => u.uuid === t.origen_uuid)
          const a = ubicaciones.find((u) => u.uuid === t.destino_uuid)
          return (
            <li key={t.uuid}>
              <Tarjeta>
                <div className={estilos.fila}>
                  <strong>
                    {de ? nombreDeLugar(de, ubicaciones) : t.origen} →{' '}
                    {a ? nombreDeLugar(a, ubicaciones) : t.destino}
                  </strong>
                  <span className={estilos.nota}>
                    {new Date(t.creado_en).toLocaleString('es-PE', { timeZone: 'America/Lima' })}
                    {t.registrado_por ? ` · ${t.registrado_por}` : ''}
                  </span>
                </div>
                <Nota>
                  {t.items
                    .map((i) => {
                      const unidad = productos.find((p) => p.uuid === i.producto_uuid)?.unidad ?? 'unidad'
                      return `${formatearCantidad(aMilesimas(i.cantidad), unidad)} de ${i.nombre_producto}`
                    })
                    .join(' · ')}
                </Nota>
                {t.nota && <Nota>{t.nota}</Nota>}
              </Tarjeta>
            </li>
          )
        })}
      </ul>
    </Pantalla>
  )
}
