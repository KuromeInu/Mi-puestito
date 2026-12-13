import { useEffect, useState, useRef } from 'react'
import { formatearCentimos, leerVenta, type VentaCable } from '../../api/contrato'
import { Boton, Monto, Nota, Tarjeta, TituloSeccion } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { useSesion } from '../../stores/sesion'
import { useVentas } from './almacen'
import { FormularioProducto, SelectorCliente } from './formularios'
import { ConfirmacionCobro, useAjustes } from '../ajustes'
import estilos from './Ventas.module.css'

export function nombreVisible(venta: VentaCable, posicion: number): string {
  return venta.cliente_nombre ?? venta.nombre_orden ?? `Orden ${posicion}`
}

/** Una orden abierta: sus productos, su total y cómo cerrarla. */
export function DetalleOrden({ cable, posicion }: { cable: VentaCable; posicion: number }) {
  const venta = leerVenta(cable)
  const { agregarItem, quitarItem, cobrar, fiar, anular } = useVentas()
  const [eligiendoCliente, setEligiendoCliente] = useState(false)
  const [confirmandoAnular, setConfirmandoAnular] = useState(false)
  const nombre = nombreVisible(cable, posicion)
  const esFiado = venta.tipo === 'fiado'
  const vacia = venta.items.length === 0
  const id = `ventas.orden-${venta.uuid}`
  const proyecto = useSesion((estado) => estado.proyecto)
  // Con la orden que llenó el Asistente arriba, cobrar AQUÍ cobraría otra orden (Auditora o6-01)
  const hayBorrador = useBorradorAsistente(
    (estado) => estado.borrador !== null && estado.borrador.proyecto === proyecto,
  )
  // Atajo al cobro cuando la zona no es fija (teléfono con letra Muy grande o Extra grande, O11-2):
  // se esconde mientras la zona de cobro ya está a la vista
  const zonaCobro = useRef<HTMLDivElement>(null)
  const [cobroALaVista, setCobroALaVista] = useState(false)
  useEffect(() => {
    const zona = zonaCobro.current
    if (!zona || typeof IntersectionObserver === 'undefined') return
    const observador = new IntersectionObserver(([entrada]) => setCobroALaVista(entrada.isIntersecting))
    observador.observe(zona)
    return () => observador.disconnect()
  }, [hayBorrador, eligiendoCliente])
  // Confirmación grande de cobro (Orden 11, paso 3)
  const umbral = useAjustes((estado) => estado.umbralConfirmacionCobro)
  const [confirmandoCobro, setConfirmandoCobro] = useState<{
    metodo: 'efectivo' | 'yape_plin'
    centimos: number
    botonOrigen: React.RefObject<HTMLButtonElement | null>
  } | null>(null)
  const botonCobrarEfectivoRef = useRef<HTMLButtonElement>(null)
  const botonCobrarYapeRef = useRef<HTMLButtonElement>(null)

  const intentarCobrar = (metodo: 'efectivo' | 'yape_plin') => {
    const botonOrigen = metodo === 'efectivo' ? botonCobrarEfectivoRef : botonCobrarYapeRef
    if (venta.montoTotal >= umbral) {
      setConfirmandoCobro({ metodo, centimos: venta.montoTotal, botonOrigen })
    } else {
      void cobrar(venta.uuid, metodo)
    }
  }

  return (
    <>
      <section className={estilos.orden} data-ai-id={id} aria-label={`Orden ${nombre}`}>
        <div className={estilos.detalle}>
          <Tarjeta className={estilos.columna}>
            <div className={estilos.encabezadoOrden}>
              <h2 className={estilos.nombreOrden}>{nombre}</h2>
              <span className={estilos.tipoOrden}>
                {esFiado ? (
                  <span className={estilos.estadoFiado}>Fiado: se cobra después</span>
                ) : (
                  'Orden abierta'
                )}
              </span>
            </div>

            {vacia ? (
              <Nota>Todavía no tiene productos. Agrégalos con «Producto».</Nota>
            ) : (
              <ul className={estilos.items}>
                {venta.items.map((item) => (
                  <li key={item.uuid} className={estilos.item} data-ai-id={`${id}.item-${item.uuid}`}>
                    <span className={estilos.itemTexto}>
                      <span className={estilos.itemNombre}>{item.nombreProducto}</span>
                      {item.cantidad && <span className={estilos.itemCantidad}>{item.cantidad}</span>}
                    </span>
                    <Monto centimos={item.monto} />
                    <Boton
                      aiId={`${id}.quitar-${item.uuid}`}
                      variante="discreto"
                      onClick={() => void quitarItem(venta.uuid, item.uuid)}
                    >
                      Quitar
                    </Boton>
                  </li>
                ))}
              </ul>
            )}

            <div className={estilos.total} data-ai-id={`${id}.total`}>
              <span className={estilos.totalEtiqueta}>Total</span>
              <Monto centimos={venta.montoTotal} tamano="grande" tono={esFiado ? 'deuda' : 'pendiente'} />
            </div>
            {esFiado && venta.deudaCliente !== null && venta.deudaCliente > 0 && (
              <Nota>
                {venta.clienteNombre} ya debía <Monto centimos={venta.deudaCliente} tono="deuda" /> antes de
                esta orden.
              </Nota>
            )}
          </Tarjeta>

          <div className={estilos.columna}>
            <Tarjeta>
              <TituloSeccion>Agregar producto a esta orden</TituloSeccion>
              <FormularioProducto
                prefijo={`ventas-orden-${venta.uuid}`}
                enfocarAlAbrir
                alAgregar={(item) => void agregarItem(venta.uuid, item)}
              />
            </Tarjeta>
          </div>
        </div>
      </section>

      {/* Confirmación grande de cobro (Orden 11, paso 3) */}
      <ConfirmacionCobro
        abierto={confirmandoCobro !== null}
        centimos={confirmandoCobro?.centimos ?? 0}
        que={`la orden de ${nombre}`}
        alConfirmar={() => {
          if (confirmandoCobro) {
            void cobrar(venta.uuid, confirmandoCobro.metodo)
          }
          setConfirmandoCobro(null)
        }}
        alCancelar={() => setConfirmandoCobro(null)}
        botonOrigen={confirmandoCobro?.botonOrigen ?? null}
      />

      <Modal
        abierto={eligiendoCliente}
        alCerrar={() => setEligiendoCliente(false)}
        titulo="Elegir cliente para fiar"
        aiId={`${id}.selector-cliente-modal`}
      >
        <SelectorCliente
          enModal
          alElegir={(cliente) => {
            setEligiendoCliente(false)
            void fiar(venta.uuid, cliente)
          }}
          alCancelar={() => setEligiendoCliente(false)}
        />
      </Modal>

      {/* Hija directa de la Pantalla: el cobro queda fijo abajo desde que se entra a Ventas,
          encima de la hoja del Asistente (--hueco-inferior). El total y «Cobrar en efectivo» van
          al final: si falta alto, lo que se corta es lo de arriba (ADR-069). */}
      {hayBorrador ? (
        <div data-ai-id={`${id}.zona-cobro`} className={estilos.cobroEnEspera}>
          <Nota>
            Para cobrar «{nombre}», primero guarda o descarta la orden que llenó el Asistente, arriba.
          </Nota>
        </div>
      ) : (
        <>
          {/* Solo se ve cuando la zona de cobro deja de ser fija (CSS): un toque y baja al cobro */}
          {!cobroALaVista && (
            <div className={estilos.atajoCobro}>
              <Boton
                aiId={`${id}.ir-a-cobrar`}
                anchoCompleto
                onClick={() => zonaCobro.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })}
              >
                {`Cobrar ${formatearCentimos(venta.montoTotal)} a ${nombre}`}
              </Boton>
            </div>
          )}
          <div
            ref={zonaCobro}
            className={estilos.zonaCobro}
            data-ai-id={`${id}.zona-cobro`}
            role="region"
            aria-label={`Cobrar ${nombre}`}
          >
            <Tarjeta className={estilos.cobro}>
              <div className={estilos.otrosCobros}>
                <Boton
                  referencia={botonCobrarYapeRef}
                  aiId={`${id}.cobrar-yape`}
                  variante="secundario"
                  anchoCompleto
                  deshabilitado={vacia}
                  onClick={() => intentarCobrar('yape_plin')}
                >
                  Cobrar con Yape o Plin
                </Boton>
                <Boton
                  aiId={`${id}.fiar`}
                  variante="secundario"
                  anchoCompleto
                  deshabilitado={vacia}
                  onClick={() => (esFiado ? void fiar(venta.uuid) : setEligiendoCliente(true))}
                >
                  {esFiado ? `Fiar a ${venta.clienteNombre ?? 'este cliente'}` : 'Fiar a un cliente'}
                </Boton>
                {confirmandoAnular ? (
                  <>
                    <Boton
                      aiId={`${id}.anular-si`}
                      variante="peligro"
                      anchoCompleto
                      onClick={() => {
                        setConfirmandoAnular(false)
                        void anular(venta.uuid)
                      }}
                    >
                      Sí, anular esta orden
                    </Boton>
                    <Boton
                      aiId={`${id}.anular-no`}
                      variante="discreto"
                      anchoCompleto
                      onClick={() => setConfirmandoAnular(false)}
                    >
                      No, seguir
                    </Boton>
                  </>
                ) : (
                  <Boton
                    aiId={`${id}.anular`}
                    variante="peligro"
                    anchoCompleto
                    onClick={() => setConfirmandoAnular(true)}
                  >
                    Anular esta orden
                  </Boton>
                )}
              </div>
              <div className={estilos.cobroPrincipal}>
                {/* De quién es el total, siempre junto a él: con letra grande la pestaña queda tapada (O10-1b) */}
                <span className={estilos.totalCobro} data-ai-id={`${id}.total-cobro`}>
                  <span className={estilos.aQuienCobrar}>{`Cobrar a ${nombre}`}</span>
                  <Monto centimos={venta.montoTotal} tamano="grande" tono={esFiado ? 'deuda' : 'pendiente'} />
                </span>
                <span className={estilos.botonPrincipal}>
                  <Boton
                    referencia={botonCobrarEfectivoRef}
                    aiId={`${id}.cobrar-efectivo`}
                    anchoCompleto
                    deshabilitado={vacia}
                    onClick={() => intentarCobrar('efectivo')}
                  >
                    Cobrar en efectivo
                  </Boton>
                </span>
              </div>
            </Tarjeta>
          </div>
        </>
      )}
    </>
  )
}
