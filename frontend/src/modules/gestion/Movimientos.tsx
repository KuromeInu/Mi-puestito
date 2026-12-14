import { useEffect, useMemo, useState, type FormEvent } from 'react'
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
import {
  calcularReposicionesVenta,
  cantidadSugeridaParaOrigen,
  type OrigenDisponible,
  type SugerenciaReposicion,
} from './reposicion'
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
  const [vista, setVista] = useState<'traslado' | 'minimos'>('traslado')
  const [origen, setOrigen] = useState<string | null>(null)
  const [destino, setDestino] = useState<string | null>(puestoDelEquipo)
  const [lista, setLista] = useState<{ producto: ProductoCable; milesimas: number }[]>([])
  const [producto, setProducto] = useState<ProductoCable | null>(null)
  const [cantidad, setCantidad] = useState('')
  const [nota, setNota] = useState('')
  const [preparadoAviso, setPreparadoAviso] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)

  useEffect(() => {
    void cargarTraslados()
  }, [cargarTraslados])

  const sugerencias = useMemo(
    () => calcularReposicionesVenta(productos, ubicaciones),
    [productos, ubicaciones],
  )
  const puestosVenta = useMemo(
    () => ubicaciones.filter((u) => u.activa && u.nivel === 'puesto' && u.vende),
    [ubicaciones],
  )

  const prepararDesdeMinimo = (sugerencia: SugerenciaReposicion, lugarOrigen: OrigenDisponible) => {
    const milesimasSugeridas = cantidadSugeridaParaOrigen(
      sugerencia.minimoMilesimas,
      sugerencia.stockEnVentaMilesimas,
      lugarOrigen.disponibleMilesimas,
    )
    const mismoRecorrido = origen === lugarOrigen.ubicacionUuid && destino === sugerencia.destinoPuesto.uuid
    const siguienteLista = mismoRecorrido
      ? [
          ...lista.filter((i) => i.producto.uuid !== sugerencia.producto.uuid),
          { producto: sugerencia.producto, milesimas: milesimasSugeridas },
        ]
      : [{ producto: sugerencia.producto, milesimas: milesimasSugeridas }]

    setOrigen(lugarOrigen.ubicacionUuid)
    setDestino(sugerencia.destinoPuesto.uuid)
    setLista(siguienteLista)
    setProducto(null)
    setCantidad('')
    setError(null)
    setHecho(null)
    setPreparadoAviso(
      `Traslado preparado: ${formatearCantidad(milesimasSugeridas, sugerencia.producto.unidad)} de ${sugerencia.producto.nombre} desde ${lugarOrigen.etiqueta} hacia ${sugerencia.destinoPuesto.corto} · ${sugerencia.destinoPuesto.nombre}. Revisa y toca «Guardar traslado».`,
    )
    setVista('traslado')
  }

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
    setPreparadoAviso(null)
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
      <div className={estilos.pestanas} role="tablist" aria-label="Vistas de traslados">
        <Boton
          aiId="traslados.tab-traslado"
          variante="secundario"
          presionado={vista === 'traslado'}
          onClick={() => setVista('traslado')}
        >
          Registrar traslado
        </Boton>
        <Boton
          aiId="traslados.tab-minimos"
          variante="secundario"
          presionado={vista === 'minimos'}
          onClick={() => setVista('minimos')}
        >
          {`Mínimos por trasladar (${sugerencias.length})`}
        </Boton>
      </div>

      {vista === 'minimos' ? (
        <div className={estilos.grupo} data-ai-id="traslados.minimos">
          <Nota>
            Productos agotados o en mínimo en tu puesto de ventas que tienen stock disponible en otro puesto o
            estante para trasladar.
          </Nota>
          {activas.length < 2 || puestosVenta.length === 0 ? (
            <div className={estilos.fila}>
              <Aviso tipo="info" aiId="traslados.minimos-sin-puestos">
                {puestosVenta.length === 0
                  ? 'No tienes un puesto marcado para vender. Configúralo en «Puestos y estantes».'
                  : 'Necesitas al menos 2 puestos o estantes activos para ver traslados pendientes entre ubicaciones.'}
              </Aviso>
              <Boton
                aiId="traslados.minimos-ir-puestos"
                variante="secundario"
                onClick={() => useNavegacion.getState().irA('puestos')}
              >
                Ir a Puestos y estantes
              </Boton>
            </div>
          ) : sugerencias.length === 0 ? (
            <div className={estilos.fila}>
              <Aviso tipo="exito" aiId="traslados.minimos-al-dia">
                Todo al día: no hay productos en mínimo en el puesto de ventas esperando traslado desde otro
                stand.
              </Aviso>
              <Boton
                aiId="traslados.minimos-ir-productos"
                variante="secundario"
                onClick={() => useNavegacion.getState().irA('inventario')}
              >
                Ir a Productos
              </Boton>
            </div>
          ) : (
            <ul className={estilos.lista} data-ai-id="traslados.minimos-lista">
              {sugerencias.map((sugerencia) => (
                <li key={`${sugerencia.producto.uuid}-${sugerencia.destinoPuesto.uuid}`}>
                  <Tarjeta aiId={`traslados.minimo-${sugerencia.producto.uuid}`}>
                    <div className={estilos.fila}>
                      <strong>{sugerencia.producto.nombre}</strong>
                      <span
                        className={sugerencia.sinStockEnVenta ? estilos.estadoSinStock : estilos.estadoBajo}
                      >
                        {sugerencia.sinStockEnVenta ? 'Sin stock en venta' : 'Bajo mínimo en venta'}
                      </span>
                    </div>
                    <Nota>
                      {`En ${sugerencia.destinoPuesto.corto} · ${sugerencia.destinoPuesto.nombre}: ${formatearCantidad(sugerencia.stockEnVentaMilesimas, sugerencia.producto.unidad)}`}
                      {sugerencia.minimoMilesimas !== null && sugerencia.minimoMilesimas > 0
                        ? ` (mínimo: ${formatearCantidad(sugerencia.minimoMilesimas, sugerencia.producto.unidad)})`
                        : ''}
                    </Nota>
                    <div className={estilos.origenLista}>
                      {sugerencia.origenes.map((lugarOrigen) => (
                        <div key={lugarOrigen.ubicacionUuid} className={estilos.origenFila}>
                          <div>
                            <strong>{`Recoger en: ${lugarOrigen.etiqueta}`}</strong>
                            <Nota>
                              {`Disponible: ${formatearCantidad(lugarOrigen.disponibleMilesimas, sugerencia.producto.unidad)}`}
                              {lugarOrigen.venceMasProximo ? ` · vence ${lugarOrigen.venceMasProximo}` : ''}
                            </Nota>
                          </div>
                          <Boton
                            aiId={`traslados.preparar-${sugerencia.producto.uuid}-${lugarOrigen.corto}`}
                            variante="secundario"
                            onClick={() => prepararDesdeMinimo(sugerencia, lugarOrigen)}
                          >
                            Preparar traslado
                          </Boton>
                        </div>
                      ))}
                    </div>
                  </Tarjeta>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <>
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
          {sugerencias.length > 0 && (
            <div className={estilos.fila}>
              <Aviso tipo="pendiente" aiId="traslados.aviso-minimos">
                {sugerencias.length === 1
                  ? 'Hay 1 producto en mínimo en el puesto de ventas con stock disponible en otro stand.'
                  : `Hay ${sugerencias.length} productos en mínimo en el puesto de ventas con stock disponible en otro stand.`}
              </Aviso>
              <Boton aiId="traslados.ver-minimos" variante="secundario" onClick={() => setVista('minimos')}>
                Ver mínimos por trasladar
              </Boton>
            </div>
          )}
          <Tarjeta aiId="traslados.formulario">
            <form className={estilos.formulario} onSubmit={guardar} noValidate>
              {error && <Aviso tipo="error">{error}</Aviso>}
              {preparadoAviso && (
                <Aviso tipo="info" aiId="traslados.preparado-aviso">
                  {preparadoAviso}
                </Aviso>
              )}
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
              <ElegirProducto
                id="traslados"
                productos={productos}
                elegido={producto}
                alElegir={setProducto}
              />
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
        </>
      )}
    </Pantalla>
  )
}
