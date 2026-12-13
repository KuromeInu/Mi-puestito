import { useEffect, useState, type FormEvent } from 'react'
import { SinConexion } from '../../api/cliente'
import { aSoles, leerMontoEscrito } from '../../api/contrato'
import { Pantalla } from '../../ui/Pantalla'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloPagina } from '../../ui/componentes'
import { useAjustes } from './almacen'
import estilos from './Ajustes.module.css'

/**
 * Ajustes del negocio que solo el dueño puede cambiar (Orden 11, paso 3):
 * desde qué monto cobrar pide una confirmación grande, y el tope de una
 * venta rápida. Se guardan en el servidor (PATCH /api/ajustes) y al instante
 * rigen en esta tablet. No hay versión offline: sin conexión no se cambian.
 */

export function Ajustes() {
  const umbral = useAjustes((estado) => estado.umbralConfirmacionCobro)
  const tope = useAjustes((estado) => estado.topeVentaRapida)
  const cargando = useAjustes((estado) => estado.cargando)
  const errorCarga = useAjustes((estado) => estado.error)
  const recargar = useAjustes((estado) => estado.recargar)
  const guardar = useAjustes((estado) => estado.guardar)

  const [umbralTexto, setUmbralTexto] = useState('')
  const [topeTexto, setTopeTexto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  // Los campos se llenan desde el servidor cuando llegan (o cambian al guardar)
  useEffect(() => {
    if (!cargando) {
      setUmbralTexto(aSoles(umbral))
      setTopeTexto(aSoles(tope))
    }
  }, [cargando, umbral, tope])

  const alGuardar = async (evento: FormEvent) => {
    evento.preventDefault()
    setError(null)
    setHecho(null)
    const nuevoUmbral = leerMontoEscrito(umbralTexto)
    if (nuevoUmbral === null)
      return setError('Escribe el umbral en soles, por ejemplo 100. Puede ser 0 para confirmar siempre.')
    const nuevoTope = leerMontoEscrito(topeTexto)
    if (nuevoTope === null || nuevoTope === 0)
      return setError('Escribe el tope de la venta rápida en soles, por ejemplo 500.')
    setGuardando(true)
    try {
      await guardar(nuevoUmbral, nuevoTope)
      setHecho('Listo: los ajustes ya rigen en este negocio.')
    } catch (fallo) {
      setError(
        fallo instanceof SinConexion
          ? 'Sin conexión: los ajustes se guardan en el equipo del puesto. Vuelve a intentarlo con conexión.'
          : 'No se pudieron guardar. Intenta de nuevo.',
      )
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Pantalla aiId="ajustes">
      <TituloPagina ayuda="Qué monto pide confirmación al cobrar, y hasta cuánto llega una venta rápida.">
        Ajustes
      </TituloPagina>
      {errorCarga && (
        <div className={estilos.acciones}>
          <Aviso tipo="error" aiId="ajustes.error-carga">
            {errorCarga}
          </Aviso>
          <Boton aiId="ajustes.reintentar" variante="secundario" onClick={() => void recargar()}>
            Volver a intentar
          </Boton>
        </div>
      )}
      {error && (
        <Aviso tipo="error" aiId="ajustes.error">
          {error}
        </Aviso>
      )}
      {hecho && (
        <Aviso tipo="exito" aiId="ajustes.hecho">
          {hecho}
        </Aviso>
      )}
      <Tarjeta aiId="ajustes.formulario">
        <form className={estilos.formulario} onSubmit={(evento) => void alGuardar(evento)} noValidate>
          <Campo
            id="ajustes-umbral"
            aiId="ajustes.umbral"
            etiqueta="Confirmar el cobro desde (en soles)"
            ayuda="Cobrar S/ 100 o más pide «¿Cobraste…?» antes de cerrar. Pon 0 para confirmar siempre."
            valor={umbralTexto}
            alCambiar={setUmbralTexto}
            inputMode="decimal"
            autoComplete="off"
            deshabilitado={cargando || guardando}
          />
          <Campo
            id="ajustes-tope"
            aiId="ajustes.tope"
            etiqueta="Tope de la venta rápida (en soles)"
            ayuda="Una venta rápida no puede pasar de este monto: encima se abre una orden normal."
            valor={topeTexto}
            alCambiar={setTopeTexto}
            inputMode="decimal"
            autoComplete="off"
            deshabilitado={cargando || guardando}
          />
          <div className={estilos.acciones}>
            <Boton tipo="submit" aiId="ajustes.guardar" deshabilitado={cargando || guardando}>
              {guardando ? 'Guardando…' : 'Guardar ajustes'}
            </Boton>
            {(umbralTexto !== aSoles(umbral) || topeTexto !== aSoles(tope)) && (
              <Boton
                aiId="ajustes.descartar"
                variante="discreto"
                deshabilitado={guardando}
                onClick={() => {
                  setUmbralTexto(aSoles(umbral))
                  setTopeTexto(aSoles(tope))
                  setError(null)
                }}
              >
                Descartar cambios
              </Boton>
            )}
          </div>
        </form>
      </Tarjeta>
      <Nota>
        Nadie más que el dueño puede cambiar esto. Si escribes 0 en el tope, no se guarda: una venta rápida
        siempre necesita un monto mayor que cero.
      </Nota>
    </Pantalla>
  )
}
