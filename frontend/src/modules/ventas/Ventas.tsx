import { useEffect, useState } from 'react'
import { OperacionesRetenidas } from '../../componentes/sincronizacion/EstadoSincronizacion'
import { useNavegacion } from '../../stores/navegacion'
import { useSesion } from '../../stores/sesion'
import { Aviso, Boton, Nota, TituloPagina } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import { useVentas } from './almacen'
import { BorradorAsistente } from './BorradorAsistente'
import { DetalleOrden } from './DetalleOrden'
import { FormularioNuevaOrden, FormularioVentaRapida, SelectorCliente } from './formularios'
import { usePerifericos } from '../perifericos/almacen'
import estilos from './Ventas.module.css'
import { VentasRapidas } from './VentasRapidas'
import { PestanasOrdenes } from './PestanasOrdenes'
import { Pantalla } from '../../ui/Pantalla'

/**
 * Ventas (docs/03-modulos/Modulo-Ventas.md): panel de órdenes activas en
 * paralelo, fiado y venta rápida. Funciona sin conexión (ver almacen.ts).
 */

type Formulario = 'ninguno' | 'orden' | 'rapida' | 'fiado'

/** «Imprimir ticket» de lo último que se cobró, si hay impresora en el puesto (D-47) */
function TicketDeLaUltima() {
  const ultima = useVentas((estado) => estado.ultimaCerrada)
  const olvidar = useVentas((estado) => estado.olvidarUltimaCerrada)
  const hayImpresora = usePerifericos((estado) => estado.estado?.impresora_tickets.conectada ?? false)
  const imprimir = usePerifericos((estado) => estado.imprimirTicket)
  const [resultado, setResultado] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null)

  useEffect(() => setResultado(null), [ultima?.uuid])
  if (!ultima || !hayImpresora) return null
  return (
    <div className={estilos.avisoConBoton} data-ai-id="ventas.ticket">
      <Aviso tipo={resultado?.tipo ?? 'info'} aiId="ventas.ticket-estado">
        {resultado?.texto ?? `Listo: ${ultima.descripcion}.`}
      </Aviso>
      <Boton
        aiId="ventas.imprimir-ticket"
        onClick={() =>
          imprimir(ultima.uuid)
            .then((texto) => setResultado({ tipo: 'exito', texto }))
            .catch((fallo: Error) => setResultado({ tipo: 'error', texto: fallo.message }))
        }
      >
        {resultado?.tipo === 'exito' ? 'Imprimir otra vez' : 'Imprimir ticket'}
      </Boton>
      <Boton aiId="ventas.ticket-cerrar" variante="discreto" onClick={olvidar}>
        Sin ticket
      </Boton>
    </div>
  )
}

export function Ventas() {
  const proyecto = useSesion((estado) => estado.proyecto)
  const {
    abiertas,
    seleccionada,
    avisos,
    desdeDispositivo,
    iniciar,
    seleccionar,
    abrirOrden,
    descartarAviso,
  } = useVentas()
  const abrirVentaRapida = useNavegacion((estado) => estado.abrirVentaRapida)
  const ventaRapidaAtendida = useNavegacion((estado) => estado.ventaRapidaAtendida)
  const [formulario, setFormulario] = useState<Formulario>('ninguno')

  useEffect(() => {
    if (proyecto) void iniciar(proyecto)
  }, [proyecto, iniciar])

  // "Venta rápida" desde la Caja de hoy abre directo el formulario
  useEffect(() => {
    if (abrirVentaRapida) {
      setFormulario('rapida')
      ventaRapidaAtendida()
    }
  }, [abrirVentaRapida, ventaRapidaAtendida])

  const actual = abiertas.find((venta) => venta.uuid === seleccionada)
  const cerrar = () => setFormulario('ninguno')

  return (
    <Pantalla ancho="amplio" aiId="ventas">
      <div className={estilos.cabecera}>
        <TituloPagina ayuda="Cada mesa o cliente es una orden. Agrega lo que lleva y, al terminar, cobra o déjalo fiado.">
          Ventas
        </TituloPagina>
        <div className={estilos.accionesCabecera}>
          <Boton aiId="ventas.nueva" onClick={() => setFormulario('orden')}>
            Nueva orden
          </Boton>
          <Boton aiId="ventas.nuevo-fiado" variante="secundario" onClick={() => setFormulario('fiado')}>
            Nuevo fiado
          </Boton>
          <Boton aiId="ventas.rapida" variante="secundario" onClick={() => setFormulario('rapida')}>
            Venta rápida
          </Boton>
        </div>
      </div>

      {/* La orden que llenó el Asistente, arriba de todo hasta guardarla o descartarla (ADR-049) */}
      <BorradorAsistente />
      <OperacionesRetenidas />
      <TicketDeLaUltima />
      {avisos.length > 0 && (
        <div className={estilos.avisos} data-ai-id="ventas.avisos">
          {avisos.map((aviso, indice) => (
            <div key={`${indice}-${aviso}`} className={estilos.avisoConBoton}>
              <Aviso tipo="pendiente">{aviso}</Aviso>
              <Boton
                aiId={`ventas.aviso-${indice}.entendido`}
                variante="discreto"
                onClick={() => descartarAviso(indice)}
              >
                Entendido
              </Boton>
            </div>
          ))}
        </div>
      )}
      {desdeDispositivo && (
        <Aviso tipo="info" aiId="ventas.sin-conexion">
          Mostrando lo guardado en esta tablet. Puedes seguir vendiendo: se envía al volver la conexión.
        </Aviso>
      )}

      <Modal
        abierto={formulario === 'orden'}
        alCerrar={cerrar}
        titulo="Nueva orden"
        aiId="ventas.nueva-orden-modal"
      >
        <FormularioNuevaOrden alTerminar={cerrar} enModal />
      </Modal>
      <Modal
        abierto={formulario === 'rapida'}
        alCerrar={cerrar}
        titulo="Venta rápida"
        aiId="ventas.venta-rapida-modal"
      >
        <FormularioVentaRapida
          alTerminar={cerrar}
          alAbrirOrdenNormal={() => setFormulario('orden')}
          enModal
        />
      </Modal>
      <Modal
        abierto={formulario === 'fiado'}
        alCerrar={cerrar}
        titulo="Nuevo fiado"
        aiId="ventas.nuevo-fiado-modal"
      >
        <SelectorCliente
          titulo="Nuevo fiado"
          enModal
          alElegir={(cliente) => {
            void abrirOrden({ cliente })
            cerrar()
          }}
          alCancelar={cerrar}
        />
      </Modal>

      {abiertas.length === 0 ? (
        <div className={estilos.vacio}>
          <Nota>No hay órdenes abiertas. Toca «Nueva orden» para empezar a vender.</Nota>
        </div>
      ) : (
        <>
          <PestanasOrdenes abiertas={abiertas} seleccionada={seleccionada} seleccionar={seleccionar} />
          {actual && (
            <DetalleOrden key={actual.uuid} cable={actual} posicion={abiertas.indexOf(actual) + 1} />
          )}
        </>
      )}

      <VentasRapidas />
    </Pantalla>
  )
}
