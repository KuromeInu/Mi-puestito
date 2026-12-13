import { useState } from 'react'
import { useSesion } from '../../stores/sesion'
import { descartarRechazada, encolar, useSincronizacion } from '../../sincronizacion/cola'
import type { Operacion } from '../../sincronizacion/base-local'
import { useCorregir } from '../../stores/corregir'
import { useNavegacion } from '../../stores/navegacion'
import { usePuesto } from '../../stores/puesto'
import { Aviso, Boton } from '../../ui/componentes'
import estilos from './EstadoSincronizacion.module.css'
import { comoCorregir, explicarRechazo, mensajeDescarte, yaEstabaHecho } from './rechazos'

/**
 * Indicador "sin conexión / sincronizando" (Fase 5) y operaciones que el
 * servidor rechazó. Siempre en palabras: el operador debe entender qué pasó
 * con su venta sin saber qué es una cola.
 */
export function IndicadorConexion() {
  const { pendientes, sinConexion, sincronizando } = useSincronizacion()
  if (pendientes === 0 && !sinConexion) return null
  const texto = sinConexion
    ? `Sin conexión. ${pendientes} ${pendientes === 1 ? 'cambio guardado' : 'cambios guardados'} en esta tablet; se enviarán solos.`
    : sincronizando
      ? `Enviando ${pendientes} ${pendientes === 1 ? 'cambio' : 'cambios'}…`
      : `${pendientes} ${pendientes === 1 ? 'cambio' : 'cambios'} por enviar.`
  return (
    <p className={estilos.indicador} data-ai-id="sincronizacion.estado" role="status">
      {texto}
    </p>
  )
}

/**
 * Cambios que anotó OTRA persona en esta tablet y esperan a que ella vuelva
 * a entrar (para no rechazarse con el rol de quien está ahora). No son un
 * rechazo: nada se perdió, así que se muestran en la pantalla del módulo
 * donde se hicieron, no en la barra global.
 */
export function OperacionesRetenidas() {
  const retenidas = useSincronizacion((estado) => estado.retenidas)
  if (retenidas.length === 0) return null
  // Quién anotó cada cosa que espera: "rosa (2)", sin mostrar el detalle de otra persona
  const porAutor = new Map<string, number>()
  for (const op of retenidas) porAutor.set(op.autor ?? '', (porAutor.get(op.autor ?? '') ?? 0) + 1)
  return (
    <div className={estilos.lista} data-ai-id="sincronizacion.retenidas">
      {[...porAutor].map(([autor, cuantas]) => (
        <Aviso key={autor} tipo="info" aiId={`sincronizacion.retenidas-${autor}`}>
          {cuantas === 1 ? 'Hay 1 cambio' : `Hay ${cuantas} cambios`} que anotó «{autor}» en esta tablet sin
          conexión. Se enviarán cuando «{autor}» vuelva a entrar.
        </Aviso>
      ))}
    </div>
  )
}

/** Con más de estos rechazos, los demás se agrupan detrás de «Ver los otros N» (R6) */
export const RECHAZOS_A_LA_VISTA = 2

/**
 * Lo que el servidor rechazó: el operador tiene que enterarse de que eso NO
 * se guardó. Vive bajo la barra superior (visible en cualquier pantalla) y se
 * abre con «Ver qué pasó». Cada rechazo dice qué fue (monto y hora) y qué hacer
 * (`rechazos.ts`); lo que respondió el servidor queda como detalle. «Corregir» lleva
 * a la pantalla con el formulario lleno; «Entendido» lo descarta y deja constancia en
 * Avisos del dueño. Cada botón quita solo ese: los demás siguen a la vista.
 */
export function OperacionesRechazadas() {
  const rechazadas = useSincronizacion((estado) => estado.rechazadas)
  const proyecto = useSesion((estado) => estado.proyecto)
  const usuario = useSesion((estado) => estado.usuario)
  const [verTodas, setVerTodas] = useState(false)
  if (!proyecto || rechazadas.length === 0) return null

  // «Entendido»: se descarta, y el dueño lo ve en Avisos (historial de lo que no se guardó, R4)
  const descartar = (operacion: Operacion) => {
    if (!operacion.id) return
    // Lo que ya estaba hecho (cobrado en otro equipo) no se perdió: no hace falta avisar al dueño
    if (!yaEstabaHecho(operacion))
      void encolar(proyecto, {
        metodo: 'POST',
        ruta: '/api/avisos/al-dueno',
        descripcion: 'Avisar al dueño lo que no se guardó',
        cuerpo: {
          uuid: crypto.randomUUID(),
          mensaje: mensajeDescarte(operacion, usuario),
          puesto_uuid: usePuesto.getState().puestoUuid ?? null,
        },
      })
    void descartarRechazada(proyecto, operacion.id)
  }

  // «Corregir»: lleva a la pantalla con el formulario lleno; se guarda solo cuando la persona lo confirme
  const corregir = (operacion: Operacion, destino: NonNullable<ReturnType<typeof comoCorregir>>) => {
    if (destino.datos) useCorregir.getState().poner(destino.datos)
    useNavegacion.getState().irA(destino.pantalla)
    if (operacion.id) void descartarRechazada(proyecto, operacion.id)
  }
  const visibles = verTodas ? rechazadas : rechazadas.slice(0, RECHAZOS_A_LA_VISTA)
  const ocultas = rechazadas.length - visibles.length
  return (
    <div className={estilos.lista} data-ai-id="sincronizacion.rechazadas">
      {visibles.map((operacion) => {
        const { que, hacer } = explicarRechazo(operacion)
        const destino = comoCorregir(operacion, proyecto)
        return (
          <div
            key={operacion.id}
            className={estilos.fila}
            data-ai-id={`sincronizacion.rechazada-${operacion.id}`}
          >
            <Aviso tipo={yaEstabaHecho(operacion) ? 'info' : 'error'}>
              <strong>{que}</strong> {hacer}
            </Aviso>
            {operacion.error && (
              <details className={estilos.detalle}>
                <summary>Lo que respondió el sistema</summary>
                {operacion.error}
              </details>
            )}
            <div className={estilos.acciones}>
              {destino && (
                <Boton
                  aiId={`sincronizacion.rechazada-${operacion.id}.corregir`}
                  variante="secundario"
                  onClick={() => corregir(operacion, destino)}
                >
                  Corregir
                </Boton>
              )}
              <Boton
                aiId={`sincronizacion.rechazada-${operacion.id}.entendido`}
                variante="discreto"
                onClick={() => descartar(operacion)}
              >
                Entendido
              </Boton>
            </div>
          </div>
        )
      })}
      {ocultas > 0 && (
        <Boton
          aiId="sincronizacion.rechazadas.ver-todas"
          variante="secundario"
          onClick={() => setVerTodas(true)}
        >
          {ocultas === 1 ? 'Ver el otro que no se guardó' : `Ver los otros ${ocultas} que no se guardaron`}
        </Boton>
      )}
    </div>
  )
}
