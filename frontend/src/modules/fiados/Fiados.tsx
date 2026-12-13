import { useCallback, useEffect, useState } from 'react'
import { SinConexion, pedir } from '../../api/cliente'
import {
  aSoles,
  formatearCentimos,
  leerClienteConDeuda,
  leerMontoEscrito,
  leerSaldoAFavor,
  type ClienteConDeudaCable,
} from '../../api/contrato'
import { OperacionesRetenidas } from '../../componentes/sincronizacion/EstadoSincronizacion'
import { alAplicarOperacion, encolar } from '../../sincronizacion/cola'
import { senalar } from '../../componentes/asistente/senalar'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { useNavegacion } from '../../stores/navegacion'
import { useSesion } from '../../stores/sesion'
import { Aviso, Boton, Campo, Monto, Nota, Tarjeta, TituloPagina } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import { productoPorNombre } from '../inventario/nombres'
import { useVentas } from '../ventas/almacen'
import { SelectorCliente } from '../ventas/formularios'
import estilos from './Fiados.module.css'
import { Pantalla } from '../../ui/Pantalla'
import { contiene } from '../../texto/normalizar'
import { CuentaCliente } from './CuentaCliente'
import { useCorregir } from '../../stores/corregir'

/**
 * Fiados: quién debe y cuánto (deuda derivada en el servidor: Σ fiado −
 * Σ abonos), y registrar un abono. El abono se guarda aunque no haya red.
 */
export function Fiados() {
  const proyecto = useSesion((estado) => estado.proyecto)
  const [clientes, setClientes] = useState<ClienteConDeudaCable[]>([])
  const [sinConexion, setSinConexion] = useState(false)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [abonando, setAbonando] = useState<string | null>(null)
  const [monto, setMonto] = useState('')
  // En efectivo o por Yape: así el abono suma en el lugar correcto de la caja (D-24)
  const [medio, setMedio] = useState<'efectivo' | 'yape_plin'>('efectivo')
  const [error, setError] = useState<string | null>(null)
  const [avisos, setAvisos] = useState<string[]>([])
  const [llenadoPorAsistente, setLlenadoPorAsistente] = useState(false)
  // Abono mayor que la deuda: la pregunta abierta (Orden 11, paso 2). Guarda el
  // monto escrito para ofrecer «Dejar a favor» por ese monto exacto
  const [preguntarPagoTodo, setPreguntarPagoTodo] = useState<{ uuid: string; centimos: number } | null>(null)
  const formularioAsistente = useBorradorAsistente((estado) => estado.formulario)
  // Buscador sin tildes (Orden 15.4) y la cuenta abierta de un cliente («Ver qué llevó»)
  const [busqueda, setBusqueda] = useState('')
  const [viendoCuenta, setViendoCuenta] = useState<string | null>(null)
  const [creandoFiado, setCreandoFiado] = useState(false)
  // Un pago que el servidor rechazó y la persona eligió «Corregir» (R4)
  const [corrigiendo, setCorrigiendo] = useState(false)
  const porCorregir = useCorregir((estado) => estado.pendiente)

  const cargar = useCallback(async () => {
    try {
      setClientes(await pedir<ClienteConDeudaCable[]>('GET', '/api/ventas/fiados'))
      setSinConexion(false)
      setErrorCarga(null)
    } catch (fallo) {
      if (fallo instanceof SinConexion) {
        setSinConexion(true)
        setErrorCarga(null)
      } else {
        setErrorCarga('No se pudo cargar la lista de fiados.')
      }
    }
  }, [])

  useEffect(() => {
    void cargar()
    return alAplicarOperacion((operacion, respuesta) => {
      if (operacion.ruta !== '/api/ventas/abonos') return
      const avisosAbono = (respuesta as { avisos?: string[] } | undefined)?.avisos ?? []
      if (avisosAbono.length) setAvisos((actuales) => [...actuales, ...avisosAbono])
      void cargar()
    })
  }, [cargar])

  // El Asistente dejó un pago llenado (D-28): se abre en la tarjeta de ese cliente, sin guardar
  useEffect(() => {
    if (!proyecto || clientes.length === 0 || formularioAsistente?.formulario.tipo !== 'abono') return
    const pedido = useBorradorAsistente.getState().tomarFormulario('abono', proyecto)
    if (!pedido?.cliente) return
    const cliente = productoPorNombre(clientes, pedido.cliente)
    if (!cliente) {
      setAvisos((actuales) => [...actuales, `No encontré a «${pedido.cliente}» entre los que te deben.`])
      return
    }
    setAbonando(cliente.uuid)
    setMonto(pedido.monto ?? '')
    setMedio(pedido.medio ?? 'efectivo')
    setError(null)
    setLlenadoPorAsistente(true)
    void senalar(`fiados.cliente-${cliente.uuid}`)
  }, [proyecto, clientes, formularioAsistente])

  const visibles = clientes.filter((cliente) => contiene(cliente.nombre, busqueda))
  // «Corregir» un pago rechazado: se abre la tarjeta de ese cliente con el monto y el medio, sin guardar
  useEffect(() => {
    if (!proyecto || clientes.length === 0 || porCorregir?.tipo !== 'abono') return
    const datos = useCorregir.getState().tomar('abono', proyecto)
    if (!datos) return
    const cliente = clientes.find((c) => c.uuid === datos.clienteUuid)
    if (!cliente) {
      setAvisos((actuales) => [
        ...actuales,
        'Ese cliente ya no debe nada: revisa si el pago se anotó después.',
      ])
      return
    }
    setAbonando(cliente.uuid)
    setMonto(datos.monto)
    setMedio(datos.medio)
    setError(null)
    setLlenadoPorAsistente(false)
    setCorrigiendo(true)
    void senalar(`fiados.cliente-${cliente.uuid}`)
  }, [proyecto, clientes, porCorregir])

  const total = clientes.reduce((suma, cliente) => suma + leerClienteConDeuda(cliente).deuda, 0)

  // Actualiza la fila cable (deuda en soles, siempre puede ser negativa =
  // saldo a favor): al guardar solo `deuda` se pierde el saldo en la pantalla
  const actualizarDeuda = (uuid: string, nuevaDeudaCentimos: number) =>
    setClientes((actuales) =>
      actuales.map((c) => (c.uuid === uuid ? { ...c, deuda: aSoles(nuevaDeudaCentimos) } : c)),
    )

  const cerrarFormulario = () => {
    setPreguntarPagoTodo(null)
    setAbonando(null)
    setMonto('')
    setMedio('efectivo')
    setError(null)
    setLlenadoPorAsistente(false)
    setCorrigiendo(false)
  }

  // Guarda el abono en la cola offline y refleja la nueva deuda en pantalla
  const guardarAbono = (cliente: ClienteConDeudaCable, centimos: number, aFavor: boolean) => {
    if (!proyecto) return
    void encolar(proyecto, {
      metodo: 'POST',
      ruta: '/api/ventas/abonos',
      descripcion: `Abono de ${cliente.nombre}`,
      cuerpo: {
        uuid: crypto.randomUUID(),
        cliente_uuid: cliente.uuid,
        monto: aSoles(centimos),
        metodo_pago: medio,
        ...(aFavor ? { a_favor: true } : {}),
      },
    })
    // Se refleja al instante; el servidor confirma al sincronizar
    actualizarDeuda(cliente.uuid, leerClienteConDeuda(cliente).deuda - centimos)
    cerrarFormulario()
  }

  const registrarAbono = (cliente: ClienteConDeudaCable) => {
    const centimos = leerMontoEscrito(monto)
    if (!centimos) return setError('Escribe cuánto pagó, por ejemplo 10')
    if (!proyecto) return

    const deuda = leerClienteConDeuda(cliente).deuda
    // Abono mayor que la deuda (Orden 11, paso 2): NUNCA se envía así nomás.
    // El formulario se queda abierto con lo escrito y el operador elige:
    // «Pagó todo» (exacto, sin dejar a favor), «Dejar a favor» (consciente,
    // a_favor=true) o corrige el monto. El servidor igual rechaza 422 si llega
    // sin a_favor: la pantalla es la primera defensa.
    if (centimos > deuda) {
      setError(null)
      setPreguntarPagoTodo({ uuid: cliente.uuid, centimos })
      return
    }
    guardarAbono(cliente, centimos, false)
  }

  return (
    <Pantalla aiId="fiados">
      <div className={estilos.cabecera}>
        <TituloPagina ayuda="Quién te debe y cuánto. Cuando alguien te pague, toca su nombre y anota el pago.">
          Fiados
        </TituloPagina>
        <Boton
          aiId="fiados.nuevo-fiado"
          onClick={() => {
            if (proyecto) void useVentas.getState().iniciar(proyecto)
            setCreandoFiado(true)
          }}
        >
          Nuevo fiado
        </Boton>
      </div>
      <Modal
        abierto={creandoFiado}
        alCerrar={() => setCreandoFiado(false)}
        titulo="Nuevo fiado"
        aiId="fiados.nuevo-fiado-modal"
      >
        <SelectorCliente
          titulo="Nuevo fiado"
          enModal
          alElegir={(cliente) => {
            setCreandoFiado(false)
            void useVentas
              .getState()
              .abrirOrden({ cliente })
              .then(() => useNavegacion.getState().irA('ventas'))
          }}
          alCancelar={() => setCreandoFiado(false)}
        />
      </Modal>
      <OperacionesRetenidas />
      {avisos.map((aviso, indice) => (
        <div key={`${indice}-${aviso}`} className={estilos.fila}>
          <Aviso tipo="pendiente">{aviso}</Aviso>
          <Boton
            aiId={`fiados.aviso-${indice}`}
            variante="discreto"
            onClick={() => setAvisos((actuales) => actuales.filter((_, i) => i !== indice))}
          >
            Entendido
          </Boton>
        </div>
      ))}
      {errorCarga && (
        <div className={estilos.fila}>
          <Aviso tipo="error" aiId="fiados.error-carga">
            {errorCarga}
          </Aviso>
          <Boton aiId="fiados.reintentar" variante="secundario" onClick={() => void cargar()}>
            Volver a intentar
          </Boton>
        </div>
      )}
      {sinConexion && (
        <Aviso tipo="info" aiId="fiados.sin-conexion">
          Sin conexión: la lista se actualiza al volver la red. Los abonos que registres se guardan igual.
        </Aviso>
      )}

      <Tarjeta aiId="fiados.total" className={estilos.resumen}>
        <span className={estilos.etiqueta}>Te deben en total</span>
        <Monto centimos={total} tamano="grande" tono="deuda" />
        <Nota>
          {clientes.length} {clientes.length === 1 ? 'cliente debe' : 'clientes deben'}
        </Nota>
      </Tarjeta>

      {clientes.length === 0 && !sinConexion && (
        <Nota>Nadie te debe. ¡Buen trabajo cobrando! Si quieres anotar uno, toca «Nuevo fiado».</Nota>
      )}

      {clientes.length > 0 && (
        <Tarjeta aiId="fiados.filtros" className={estilos.buscador}>
          <Campo
            id="fiados-buscar"
            aiId="fiados.buscar"
            etiqueta="Buscar cliente"
            ayuda="Escribe parte del nombre; no importan las tildes"
            valor={busqueda}
            alCambiar={setBusqueda}
            autoComplete="off"
            maxLength={80}
          />
        </Tarjeta>
      )}
      {clientes.length > 0 && visibles.length === 0 && (
        <div className={estilos.fila}>
          <Nota>{`Nadie que te deba se llama «${busqueda.trim()}».`}</Nota>
          <Boton aiId="fiados.ver-todos" variante="secundario" onClick={() => setBusqueda('')}>
            Ver todos
          </Boton>
        </div>
      )}

      <ul className={estilos.lista}>
        {visibles.map((cable) => {
          const cliente = leerClienteConDeuda(cable)
          const saldoAFavor = leerSaldoAFavor(cable)
          const id = `fiados.cliente-${cliente.uuid}`
          const tieneSaldoAFavor = saldoAFavor > 0
          return (
            <li key={cliente.uuid}>
              <Tarjeta aiId={id} className={estilos.cliente}>
                <div className={estilos.fila}>
                  <span className={estilos.nombre}>{cliente.nombre}</span>
                  <span>
                    {tieneSaldoAFavor ? (
                      <>
                        tiene <Monto centimos={saldoAFavor} tamano="orden" tono="ingreso" /> a favor
                      </>
                    ) : (
                      <>
                        debe <Monto centimos={cliente.deuda} tamano="orden" tono="deuda" />
                      </>
                    )}
                  </span>
                </div>
                {cliente.limiteCredito !== null && (
                  <Nota>
                    Límite de crédito: <Monto centimos={cliente.limiteCredito} />
                    {cliente.deuda > cliente.limiteCredito ? ' (lo superó)' : ''}
                  </Nota>
                )}
                <div className={estilos.fila}>
                  <Boton
                    aiId={`${id}.abonar`}
                    variante="secundario"
                    onClick={() => {
                      setPreguntarPagoTodo(null)
                      setAbonando(cliente.uuid)
                      setMonto('')
                      setMedio('efectivo')
                      setError(null)
                      setLlenadoPorAsistente(false)
                    }}
                  >
                    Registrar un pago
                  </Boton>
                  <Boton
                    aiId={`${id}.ver-cuenta`}
                    variante="discreto"
                    presionado={viendoCuenta === cliente.uuid}
                    onClick={() => setViendoCuenta(viendoCuenta === cliente.uuid ? null : cliente.uuid)}
                  >
                    {viendoCuenta === cliente.uuid ? 'Ocultar lo que llevó' : 'Ver qué llevó'}
                  </Boton>
                </div>
                <Modal
                  abierto={abonando === cliente.uuid}
                  alCerrar={cerrarFormulario}
                  titulo={`Registrar pago · ${cliente.nombre}`}
                  aiId={`${id}.abono-modal`}
                >
                  <form
                    className={estilos.abono}
                    onSubmit={(evento) => {
                      evento.preventDefault()
                      registrarAbono(cable)
                    }}
                    noValidate
                  >
                    <Campo
                      id={`abono-${cliente.uuid}`}
                      aiId={`${id}.monto-abono`}
                      etiqueta={`¿Cuánto pagó ${cliente.nombre}?`}
                      valor={monto}
                      alCambiar={(valor) => {
                        setMonto(valor)
                        // Al escribir otro monto, la pregunta anterior ya no aplica
                        if (preguntarPagoTodo) setPreguntarPagoTodo(null)
                      }}
                      inputMode="decimal"
                      autoFocus
                      error={error}
                    />
                    {corrigiendo && (
                      <Nota>
                        Es el pago que no se guardó: revísalo y toca «Guardar abono». Aún no se guardó nada.
                      </Nota>
                    )}
                    {llenadoPorAsistente && (
                      <Nota>
                        Lo llenó el Asistente: revísalo y toca «Guardar abono». Aún no se guardó nada.
                      </Nota>
                    )}
                    <div className={estilos.fila}>
                      {(['efectivo', 'yape_plin'] as const).map((opcion) => (
                        <Boton
                          key={opcion}
                          aiId={`${id}.medio-${opcion}`}
                          variante="secundario"
                          presionado={medio === opcion}
                          onClick={() => setMedio(opcion)}
                        >
                          {opcion === 'efectivo' ? 'Pagó en efectivo' : 'Pagó por Yape o Plin'}
                        </Boton>
                      ))}
                    </div>
                    {preguntarPagoTodo?.uuid === cliente.uuid && (
                      <Aviso tipo="pendiente" aiId={`${id}.abono-mayor-que-deuda`}>
                        {cliente.nombre} debe <Monto centimos={cliente.deuda} tamano="orden" tono="deuda" /> y
                        escribiste <Monto centimos={preguntarPagoTodo.centimos} tamano="orden" />.
                        {cliente.deuda > 0
                          ? ' Elige una opción: no se guardó nada todavía.'
                          : ' No tiene deuda: este pago quedará a su favor.'}
                      </Aviso>
                    )}
                    {preguntarPagoTodo?.uuid === cliente.uuid ? (
                      <div className={estilos.fila}>
                        {cliente.deuda > 0 && (
                          <Boton
                            aiId={`${id}.pago-todo`}
                            onClick={() => guardarAbono(cable, cliente.deuda, false)}
                          >
                            {'Pagó todo (' + formatearCentimos(cliente.deuda) + ')'}
                          </Boton>
                        )}
                        <Boton
                          aiId={`${id}.dejar-a-favor`}
                          variante="secundario"
                          onClick={() => guardarAbono(cable, preguntarPagoTodo.centimos, true)}
                        >
                          {'Dejar ' +
                            formatearCentimos(preguntarPagoTodo.centimos - cliente.deuda) +
                            ' a favor'}
                        </Boton>
                        <Boton
                          aiId={`${id}.corregir-monto`}
                          variante="discreto"
                          onClick={() => setPreguntarPagoTodo(null)}
                        >
                          Corregir el monto
                        </Boton>
                      </div>
                    ) : (
                      <div className={estilos.fila}>
                        {cliente.deuda > 0 && (
                          <Boton
                            aiId={`${id}.pago-todo-atajo`}
                            variante="secundario"
                            onClick={() => setMonto(aSoles(cliente.deuda))}
                          >
                            {`Pagó todo (${formatearCentimos(cliente.deuda)})`}
                          </Boton>
                        )}
                        <Boton tipo="submit" aiId={`${id}.guardar-abono`}>
                          Guardar abono
                        </Boton>
                        <Boton aiId={`${id}.cancelar-abono`} variante="discreto" onClick={cerrarFormulario}>
                          Cancelar
                        </Boton>
                      </div>
                    )}
                  </form>
                </Modal>
                <Modal
                  abierto={viendoCuenta === cliente.uuid}
                  alCerrar={() => setViendoCuenta(null)}
                  titulo={`Lo que llevó ${cliente.nombre}`}
                  aiId={`${id}.cuenta-modal`}
                  tamano="amplio"
                >
                  <CuentaCliente uuid={cliente.uuid} nombre={cliente.nombre} aiId={`${id}.cuenta`} />
                </Modal>
              </Tarjeta>
            </li>
          )
        })}
      </ul>
    </Pantalla>
  )
}
