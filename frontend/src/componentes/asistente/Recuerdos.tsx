import { useState } from 'react'
import { ErrorApi, SinConexion, pedir } from '../../api/cliente'
import type { RecuerdoCable } from '../../api/contrato'
import { Aviso, Boton, Nota } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import estilos from './Asistente.module.css'

/** Por qué no se pudo, en palabras del operador */
export function motivoDeFallo(fallo: unknown, queSeQuiso: string): string {
  if (fallo instanceof SinConexion) return `Para ${queSeQuiso} necesitas internet.`
  if (fallo instanceof ErrorApi) return fallo.detalle
  return `No se pudo ${queSeQuiso}.`
}

/**
 * "Lo que el Asistente recuerda" (D-26, ADR-052): las cosas que el operador le pidió recordar,
 * con el texto completo, y un botón para olvidar cada una o todas. Vive en el apartado, no en la
 * ventana, para no recargarla. Los recuerdos están en la computadora del negocio: sin red no se
 * ven (el Asistente tampoco responde sin red, D-15).
 */
export function Recuerdos() {
  const [abierto, setAbierto] = useState(false)
  const [lista, setLista] = useState<RecuerdoCable[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  const cargar = async () => {
    setLista(null)
    setError(null)
    try {
      setLista(await pedir<RecuerdoCable[]>('GET', '/api/asistente/memoria'))
    } catch (fallo) {
      setError(motivoDeFallo(fallo, 'ver lo que recuerda'))
    }
  }

  const abrir = () => {
    setAbierto(true)
    setConfirmando(false)
    void cargar()
  }

  const olvidar = async (ruta: string, queSeQuiso: string) => {
    setOcupado(true)
    setError(null)
    try {
      await pedir('DELETE', ruta)
      setConfirmando(false)
      await cargar()
    } catch (fallo) {
      setError(motivoDeFallo(fallo, queSeQuiso))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <Boton aiId="asistente.ver-recuerdos" variante="discreto" corto="Lo que recuerda" onClick={abrir}>
        Lo que recuerda de tu negocio
      </Boton>
      <Modal
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        titulo="Lo que el Asistente recuerda"
        aiId="asistente.recuerdos"
      >
        <Nota>
          Son cosas que le pediste recordar, como «acuérdate que los sábados vendo menú». Se guardan en la
          computadora de tu negocio. Si una ya no sirve, olvídala.
        </Nota>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {lista === null && !error && <Nota>Buscando lo que recuerda…</Nota>}
        {lista?.length === 0 && <Nota>Todavía no recuerda nada.</Nota>}
        {lista && lista.length > 0 && (
          <ul className={estilos.listaRecuerdos}>
            {lista.map((recuerdo, indice) => (
              <li key={recuerdo.uuid} className={estilos.recuerdo}>
                <span>{recuerdo.texto}</span>
                <Boton
                  aiId={`asistente.olvidar-${indice}`}
                  variante="discreto"
                  deshabilitado={ocupado}
                  onClick={() => void olvidar(`/api/asistente/memoria/${recuerdo.uuid}`, 'olvidarlo')}
                >
                  Olvidar
                </Boton>
              </li>
            ))}
          </ul>
        )}
        <div className={estilos.pie}>
          {lista && lista.length > 0 && !confirmando && (
            <Boton aiId="asistente.olvidar-todo" variante="discreto" onClick={() => setConfirmando(true)}>
              Olvidar todo
            </Boton>
          )}
          {confirmando && (
            <div className={estilos.recuerdos} data-ai-id="asistente.confirmar-olvidar-todo">
              <Aviso tipo="pendiente">
                El Asistente olvidará todo lo que recuerda de tu negocio. No se puede deshacer.
              </Aviso>
              <div className={estilos.pie}>
                <Boton
                  aiId="asistente.olvidar-todo-si"
                  variante="peligro"
                  deshabilitado={ocupado}
                  onClick={() => void olvidar('/api/asistente/memoria', 'olvidar todo')}
                >
                  Sí, olvidar todo
                </Boton>
                <Boton
                  aiId="asistente.olvidar-todo-no"
                  variante="discreto"
                  onClick={() => setConfirmando(false)}
                >
                  No, dejarlo así
                </Boton>
              </div>
            </div>
          )}
          <Boton aiId="asistente.cerrar-recuerdos" variante="discreto" onClick={() => setAbierto(false)}>
            Cerrar lo que recuerda
          </Boton>
        </div>
      </Modal>
    </>
  )
}
