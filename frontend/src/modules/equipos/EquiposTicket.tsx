import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ErrorApi, SinConexion, pedir } from '../../api/cliente'
import type { EstadoEquipoCable, ImpresionCable, TicketCable } from '../../api/contrato'
import { usePerifericos } from '../perifericos/almacen'
import { useSesion } from '../../stores/sesion'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloPagina, TituloSeccion } from '../../ui/componentes'
import { Pantalla } from '../../ui/Pantalla'
import estilos from './EquiposTicket.module.css'
import { ProbarPermisos } from './ProbarPermisos'

/**
 * Equipos y ticket (pedido del owner, 2026-12-12), solo para el dueño. Muestra qué equipos
 * tiene el puesto y deja escribir lo que dice el ticket: el nombre y un mensaje al pie con el
 * contacto. La vista previa la arma el servidor con el mismo código que imprime: lo que se ve
 * aquí es lo que sale en el rollo. Los textos viven en el equipo del puesto, no en el repo.
 */

const EQUIPOS: { clave: 'balanza' | 'impresora_tickets' | 'impresora_etiquetas'; nombre: string }[] = [
  { clave: 'balanza', nombre: 'Balanza' },
  { clave: 'impresora_tickets', nombre: 'Impresora de tickets' },
  { clave: 'impresora_etiquetas', nombre: 'Etiquetas de estantes' },
]

/** El estado en palabras: "simulada" es la de práctica, "archivo" guarda en vez de imprimir */
export function estadoEnPalabras(equipo: EstadoEquipoCable, esBalanza = false): string {
  if (!equipo.conectada)
    return esBalanza ? 'Sin conectar: el peso se escribe a mano' : 'Sin conectar: no se imprime'
  if (equipo.tipo === 'simulada') return 'De práctica: da siempre el mismo peso'
  if (equipo.tipo === 'archivo') return 'De práctica: guarda lo que imprimiría en un archivo'
  return 'Conectada'
}

function mensajeDe(error: unknown): string {
  if (error instanceof SinConexion) return 'Para esto hace falta conexión con el equipo del puesto.'
  if (error instanceof ErrorApi) return error.detalle
  return 'No se pudo. Intenta de nuevo.'
}

export function EquiposTicket() {
  const estado = usePerifericos((e) => e.estado)
  const cargarEstado = usePerifericos((e) => e.cargarEstado)
  const esReal = useSesion((e) => e.esReal)
  const [ticket, setTicket] = useState<TicketCable | null>(null)
  const [vista, setVista] = useState<TicketCable | null>(null)
  const [nombre, setNombre] = useState('')
  const [linea1, setLinea1] = useState('')
  const [linea2, setLinea2] = useState('')
  const [ancho, setAncho] = useState<58 | 80>(80)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  // En un teléfono el rollo entero no cabe legible: se desliza, y se avisa solo si hace falta
  const papel = useRef<HTMLPreElement>(null)
  const [noCabe, setNoCabe] = useState(false)
  useEffect(() => {
    const elemento = papel.current
    if (!elemento) return
    const medir = () => setNoCabe(elemento.scrollWidth > elemento.clientWidth + 1)
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(medir)
    observador.observe(elemento)
    return () => observador.disconnect()
  }, [vista])

  const mostrar = (datos: TicketCable) => {
    setTicket(datos)
    setVista(datos)
    setNombre(datos.nombre)
    const [primera = '', segunda = ''] = datos.mensaje.split('\n')
    setLinea1(primera)
    setLinea2(segunda)
    setAncho(datos.ancho_mm >= 72 ? 80 : 58)
  }

  // Vista previa en vivo (re-auditoría O7 7c): cambia al escribir o elegir el rollo, sin guardar
  useEffect(() => {
    if (!ticket || !nombre.trim()) return
    const mensaje = [linea1.trim(), linea2.trim()].filter(Boolean).join('\n')
    const espera = setTimeout(() => {
      pedir<TicketCable>('POST', '/api/perifericos/ticket/vista', {
        nombre: nombre.trim(),
        mensaje,
        ancho_mm: ancho,
      })
        .then((vista) => {
          setVista(vista)
          setError(null)
        })
        .catch((fallo: unknown) => {
          setHecho(null)
          setError(mensajeDe(fallo))
        })
    }, 350)
    return () => clearTimeout(espera)
  }, [nombre, linea1, linea2, ancho]) // eslint-disable-line react-hooks/exhaustive-deps -- ticket solo marca que ya cargó

  const cargarTicket = useCallback(() => {
    void cargarEstado()
    pedir<TicketCable>('GET', '/api/perifericos/ticket')
      .then((datos) => {
        mostrar(datos)
        setError(null)
      })
      .catch((fallo: unknown) => setError(mensajeDe(fallo)))
  }, [cargarEstado])

  useEffect(() => {
    cargarTicket()
  }, [cargarTicket])

  const guardar = async (evento: FormEvent) => {
    evento.preventDefault()
    setError(null)
    setHecho(null)
    setOcupado(true)
    try {
      const mensaje = [linea1.trim(), linea2.trim()].filter(Boolean).join('\n')
      mostrar(
        await pedir<TicketCable>('PATCH', '/api/perifericos/ticket', {
          nombre: nombre.trim(),
          mensaje,
          ancho_mm: ancho,
        }),
      )
      setHecho('Guardado. Así saldrá cada ticket desde ahora.')
    } catch (fallo) {
      setError(mensajeDe(fallo))
    } finally {
      setOcupado(false)
    }
  }

  const imprimirPrueba = async () => {
    setError(null)
    setHecho(null)
    setOcupado(true)
    try {
      setHecho((await pedir<ImpresionCable>('POST', '/api/perifericos/ticket/prueba')).mensaje)
    } catch (fallo) {
      setError(mensajeDe(fallo))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Pantalla ancho="amplio" aiId="equipos">
      <TituloPagina ayuda="Qué equipos tiene el puesto y qué dice cada ticket">Equipos y ticket</TituloPagina>
      {error && (
        <div className={estilos.acciones}>
          <Aviso tipo="error" aiId="equipos.error">
            {error}
          </Aviso>
          <Boton aiId="equipos.reintentar" variante="secundario" onClick={cargarTicket}>
            Volver a intentar
          </Boton>
        </div>
      )}
      {hecho && (
        <Aviso tipo="exito" aiId="equipos.hecho">
          {hecho}
        </Aviso>
      )}

      <Tarjeta aiId="equipos.estado">
        <TituloSeccion>Equipos del puesto</TituloSeccion>
        {estado ? (
          <ul className={estilos.equipos}>
            {EQUIPOS.map(({ clave, nombre: rotulo }) => (
              <li key={clave} className={estilos.equipo} data-ai-id={`equipos.${clave}`}>
                <strong>{rotulo}</strong>
                <span className={estilos.estadoEquipo}>
                  {estadoEnPalabras(estado[clave], clave === 'balanza')}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Nota>No se pudo ver los equipos: revisa la conexión con el equipo del puesto.</Nota>
        )}
        {estado?.error_de_configuracion && (
          <Aviso tipo="pendiente" aiId="equipos.configuracion">
            {estado.error_de_configuracion}
          </Aviso>
        )}
      </Tarjeta>

      <ProbarPermisos />

      <Tarjeta aiId="equipos.ticket">
        <TituloSeccion>Lo que dice el ticket</TituloSeccion>
        <div className={estilos.columnas}>
          <form className={estilos.formulario} onSubmit={(evento) => void guardar(evento)}>
            <Campo
              id="ticket-nombre"
              aiId="equipos.ticket-nombre"
              etiqueta="Nombre del negocio (arriba, en grande)"
              valor={nombre}
              alCambiar={setNombre}
              maxLength={40}
              required
            />
            <Campo
              id="ticket-linea1"
              aiId="equipos.ticket-linea1"
              etiqueta="Mensaje al pie: contacto"
              ayuda="Por ejemplo: Pedidos por WhatsApp: 999 999 999"
              valor={linea1}
              alCambiar={setLinea1}
              maxLength={80}
            />
            <Campo
              id="ticket-linea2"
              aiId="equipos.ticket-linea2"
              etiqueta="Segunda línea (si quieres)"
              ayuda="Por ejemplo: el horario o la dirección"
              valor={linea2}
              alCambiar={setLinea2}
              maxLength={80}
            />
            <fieldset className={estilos.anchos}>
              <legend>Ancho del rollo</legend>
              {([80, 58] as const).map((mm) => (
                <Boton
                  key={mm}
                  aiId={`equipos.ticket-ancho-${mm}`}
                  variante="secundario"
                  presionado={ancho === mm}
                  onClick={() => setAncho(mm)}
                >
                  {`${mm} mm`}
                </Boton>
              ))}
            </fieldset>
            <Nota>
              {esReal
                ? 'El ancho es de la impresora del puesto: vale para los tickets de todos los negocios de este equipo.'
                : 'En la práctica el ancho solo cambia tu ticket de práctica: la impresora del negocio real no se toca.'}
            </Nota>
            <div className={estilos.acciones}>
              <Boton tipo="submit" aiId="equipos.ticket-guardar" deshabilitado={ocupado || !nombre.trim()}>
                Guardar
              </Boton>
              {ticket && (
                <Boton
                  aiId="equipos.ticket-restablecer"
                  variante="discreto"
                  deshabilitado={ocupado}
                  onClick={() => mostrar(ticket)}
                >
                  Descartar cambios
                </Boton>
              )}
              {estado?.impresora_tickets.conectada && (
                <Boton
                  aiId="equipos.ticket-prueba"
                  variante="secundario"
                  deshabilitado={ocupado}
                  onClick={() => void imprimirPrueba()}
                >
                  Imprimir un ticket de prueba
                </Boton>
              )}
            </div>
            <Nota>Siempre dice «No es comprobante de pago»: el ticket no reemplaza a la boleta.</Nota>
          </form>

          {vista && (
            <section
              className={estilos.vista}
              aria-label="Así sale el ticket"
              data-ai-id="equipos.ticket-vista"
            >
              <Nota>Así sale el ticket (con una venta de ejemplo; cambia mientras escribes):</Nota>
              {noCabe && <p className={estilos.desliza}>Desliza el ticket de lado para verlo completo.</p>}
              <pre
                className={`${estilos.papel} ${vista.columnas >= 48 ? estilos.papel80 : estilos.papel58}`}
                ref={papel}
                tabIndex={0}
                aria-label="Ticket de ejemplo"
              >
                {vista.vista_previa.map((renglon, indice) => (
                  <span key={indice} className={estilos[renglon.estilo]}>
                    {renglon.texto || ' '}
                  </span>
                ))}
              </pre>
            </section>
          )}
        </div>
      </Tarjeta>
    </Pantalla>
  )
}
