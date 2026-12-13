import { useEffect, useState, type FormEvent } from 'react'
import { ErrorApi, SinConexion, pedir } from '../../api/cliente'
import type { UbicacionCable } from '../../api/contrato'
import { useGestion } from '../../modules/gestion/almacen'
import { usePuesto } from '../../stores/puesto'
import { useSesion } from '../../stores/sesion'
import { Aviso, Boton, Campo, Nota, Tarjeta } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import estilos from './ElegirPuesto.module.css'

/**
 * "¿En qué puesto está este celular?" (ADR-060, D-58). Aparece en la Caja de hoy cuando el
 * negocio tiene más de un puesto que vende. Se elige tocando el puesto o escribiendo el
 * código de su QR; queda guardado en el aparato. Con un solo puesto no pregunta nada.
 */
export function ElegirPuesto() {
  const proyecto = useSesion((estado) => estado.proyecto)
  const { ubicaciones, iniciar } = useGestion()
  const { puestoUuid, nombre, elegir, olvidar } = usePuesto()
  const [abierto, setAbierto] = useState(false)
  const [mostrarManual, setMostrarManual] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (proyecto) void iniciar(proyecto).catch(() => undefined)
  }, [proyecto, iniciar])

  const queVenden = ubicaciones.filter((u) => u.nivel === 'puesto' && u.activa && u.vende)
  const elegidoVale = queVenden.some((u) => u.uuid === puestoUuid)

  // El dueño desactivó este puesto o dejó de vender: se olvida, para no seguir vendiendo desde ahí
  useEffect(() => {
    if (ubicaciones.length > 0 && puestoUuid && !elegidoVale) olvidar()
  }, [ubicaciones.length, puestoUuid, elegidoVale, olvidar])

  // Un solo puesto que vende: es ese, sin preguntar
  useEffect(() => {
    if (queVenden.length === 1 && puestoUuid !== queVenden[0].uuid) elegir(queVenden[0])
  }, [queVenden, puestoUuid, elegir])

  if (queVenden.length < 2) return null

  const tomar = (puesto: UbicacionCable) => {
    elegir(puesto)
    setAbierto(false)
    setMostrarManual(false)
    setError(null)
    setCodigo('')
  }

  const porCodigo = async (evento: FormEvent) => {
    evento.preventDefault()
    try {
      const lugar = await pedir<UbicacionCable>(
        'GET',
        `/api/inventario/ubicaciones/codigo/${encodeURIComponent(codigo.trim())}`,
      )
      const puesto = ubicaciones.find((u) => u.uuid === lugar.puesto_uuid)
      if (!puesto?.vende)
        return setError(`${puesto?.nombre ?? 'Ese puesto'} no vende: elige un puesto que venda.`)
      tomar(puesto)
    } catch (fallo) {
      setError(
        fallo instanceof SinConexion
          ? 'Sin conexión: toca el puesto en la lista.'
          : fallo instanceof ErrorApi
            ? fallo.detalle
            : 'No se pudo leer el código.',
      )
    }
  }

  const modalLista = (
    <>
      <Nota>Las ventas que hagas aquí se descuentan del stock de ese puesto.</Nota>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className={estilos.opciones}>
        {queVenden.map((puesto) => (
          <Boton
            key={puesto.uuid}
            aiId={`puesto.elegir-${puesto.corto}`}
            variante="secundario"
            presionado={puesto.uuid === puestoUuid}
            onClick={() => tomar(puesto)}
          >
            {`${puesto.corto} · ${puesto.nombre}`}
          </Boton>
        ))}
      </div>
      <div className={estilos.opciones}>
        {!mostrarManual ? (
          <Boton aiId="puesto.abrir-codigo" variante="discreto" onClick={() => setMostrarManual(true)}>
            Escribir el código del QR
          </Boton>
        ) : (
          <form className={estilos.opciones} onSubmit={porCodigo} noValidate>
            <Campo
              id="puesto-codigo"
              aiId="puesto.codigo"
              etiqueta="O escribe el código del QR"
              ayuda="Está debajo del QR, por ejemplo MP-UB-0002"
              valor={codigo}
              alCambiar={setCodigo}
              autoComplete="off"
            />
            <Boton aiId="puesto.codigo-usar" variante="secundario" tipo="submit">
              Usar este código
            </Boton>
          </form>
        )}
        {abierto && elegidoVale && (
          <Boton
            aiId="puesto.cancelar"
            variante="discreto"
            onClick={() => {
              setAbierto(false)
              setMostrarManual(false)
              setError(null)
            }}
          >
            Cancelar
          </Boton>
        )}
      </div>
    </>
  )

  if (elegidoVale) {
    return (
      <>
        <div className={estilos.fila} data-ai-id="puesto.actual">
          <span>
            Este celular vende en <strong>{nombre}</strong>
          </span>
          <Boton aiId="puesto.cambiar" variante="discreto" onClick={() => setAbierto(true)}>
            Cambiar de puesto
          </Boton>
        </div>
        <Modal
          abierto={abierto}
          alCerrar={() => {
            setAbierto(false)
            setMostrarManual(false)
            setError(null)
          }}
          titulo="¿En qué puesto está este celular?"
          aiId="puesto.elegir"
        >
          {modalLista}
        </Modal>
      </>
    )
  }

  return (
    <Tarjeta aiId="puesto.elegir">
      <p className={estilos.pregunta}>¿En qué puesto está este celular?</p>
      {modalLista}
    </Tarjeta>
  )
}
