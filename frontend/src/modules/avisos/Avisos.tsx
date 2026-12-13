import { useEffect, useState, type FormEvent } from 'react'
import { OperacionesRetenidas } from '../../componentes/sincronizacion/EstadoSincronizacion'
import { useNavegacion } from '../../stores/navegacion'
import { rolAlcanza, useSesion } from '../../stores/sesion'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloPagina, TituloSeccion } from '../../ui/componentes'
import { useAvisos } from './almacen'
import estilos from './Avisos.module.css'
import { Pantalla } from '../../ui/Pantalla'

/**
 * Avisos (D-66): lo que el negocio le dice a cada persona (llegó un traslado, falta algo
 * en este puesto, se registró una pérdida) y el botón para escribirle al dueño.
 */

const TITULO_DEL_TIPO: Record<string, string> = {
  traslado: 'Traslado',
  traer_de_otro_puesto: 'Falta en un puesto',
  perdida: 'Pérdida',
  mensaje: 'Mensaje',
}

function AvisarAlDueno() {
  const avisar = useAvisos((estado) => estado.avisarAlDueno)
  const [mensaje, setMensaje] = useState('')
  const [hecho, setHecho] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const enviar = (evento: FormEvent) => {
    evento.preventDefault()
    if (!mensaje.trim()) return setError('Escribe qué le quieres contar.')
    void avisar(mensaje.trim())
    setMensaje('')
    setError(null)
    setHecho(true)
  }

  return (
    <Tarjeta aiId="avisos.al-dueno">
      <form className={estilos.formulario} onSubmit={enviar} noValidate>
        <TituloSeccion>Avisar al dueño</TituloSeccion>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {hecho && (
          <Aviso tipo="exito" aiId="avisos.al-dueno-hecho">
            Listo: el dueño lo verá en sus avisos. Si no hay red, se envía cuando vuelva.
          </Aviso>
        )}
        <Campo
          id="aviso-mensaje"
          aiId="avisos.al-dueno-mensaje"
          etiqueta="¿Qué pasó?"
          ayuda="Por ejemplo: se acabó el azúcar, vino el proveedor, falta sencillo"
          valor={mensaje}
          alCambiar={(valor) => {
            setMensaje(valor)
            setHecho(false)
          }}
          maxLength={300}
        />
        <Boton aiId="avisos.al-dueno-enviar" tipo="submit">
          Enviar aviso
        </Boton>
      </form>
    </Tarjeta>
  )
}

export function Avisos() {
  const proyecto = useSesion((estado) => estado.proyecto)
  const rol = useSesion((estado) => estado.rol)
  const irA = useNavegacion((estado) => estado.irA)
  const puedeGestionar = rolAlcanza(rol, 'gestor')
  const { avisos, desdeDispositivo, iniciar, marcarLeido } = useAvisos()

  useEffect(() => {
    if (proyecto) void iniciar(proyecto)
  }, [proyecto, iniciar])

  return (
    <Pantalla ancho="amplio" aiId="avisos">
      <TituloPagina
        ayuda={
          rol === 'dueno'
            ? 'Avisos de traslados, faltantes y mensajes de tu equipo.'
            : 'Lo que el negocio te avisa, y un botón para escribirle al dueño.'
        }
      >
        Avisos
      </TituloPagina>
      <OperacionesRetenidas />
      {rol !== 'dueno' && <AvisarAlDueno />}
      {desdeDispositivo && <Aviso tipo="pendiente">Sin conexión: ves los últimos avisos guardados.</Aviso>}
      <TituloSeccion>Tus avisos</TituloSeccion>
      {avisos.length === 0 && <Nota>No tienes avisos.</Nota>}
      <ul className={estilos.lista} data-ai-id="avisos.lista">
        {avisos.map((aviso) => (
          <li key={aviso.uuid}>
            <Tarjeta aiId={`avisos.aviso-${aviso.uuid}`}>
              <div className={estilos.fila}>
                <strong>
                  {TITULO_DEL_TIPO[aviso.tipo] ?? 'Aviso'}
                  {aviso.leido ? '' : ' · nuevo'}
                </strong>
                <span className={estilos.nota}>
                  {new Date(aviso.creado_en).toLocaleString('es-PE', { timeZone: 'America/Lima' })}
                  {aviso.autor ? ` · de ${aviso.autor}` : ''}
                </span>
              </div>
              <p className={estilos.mensaje}>{aviso.mensaje}</p>
              <div className={estilos.fila}>
                {!aviso.leido && (
                  <Boton
                    aiId={`avisos.leido-${aviso.uuid}`}
                    variante="discreto"
                    onClick={() => void marcarLeido(aviso.uuid)}
                  >
                    Ya lo vi
                  </Boton>
                )}
                {puedeGestionar && (aviso.tipo === 'traslado' || aviso.tipo === 'traer_de_otro_puesto') && (
                  <Boton
                    aiId={`avisos.ir-traslados-${aviso.uuid}`}
                    variante="secundario"
                    onClick={() => irA('traslados')}
                  >
                    Ir a Traslados
                  </Boton>
                )}
                {puedeGestionar && aviso.tipo === 'perdida' && (
                  <Boton
                    aiId={`avisos.ir-productos-${aviso.uuid}`}
                    variante="secundario"
                    onClick={() => irA('inventario')}
                  >
                    Ir a Productos
                  </Boton>
                )}
              </div>
            </Tarjeta>
          </li>
        ))}
      </ul>
    </Pantalla>
  )
}
