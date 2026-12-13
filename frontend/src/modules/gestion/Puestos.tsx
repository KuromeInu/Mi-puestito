import { useEffect, useState, type FormEvent } from 'react'
import { ErrorApi, SinConexion } from '../../api/cliente'
import type { UbicacionCable } from '../../api/contrato'
import { rolAlcanza, useSesion } from '../../stores/sesion'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloPagina } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import { usePerifericos } from '../perifericos/almacen'
import { useGestion } from './almacen'
import { CodigoQR } from './piezas'
import estilos from './Gestion.module.css'
import { Pantalla } from '../../ui/Pantalla'

/**
 * Puestos y estantes (ADR-060). Un puesto puede vender, almacenar o las dos cosas, y eso
 * lo decide el dueño. Los estantes son espacios dentro de un puesto, con un QR fijo que se
 * pega en el estante: escanearlo dice dónde está la mercadería.
 */

function mensajeDe(error: unknown): string {
  if (error instanceof SinConexion) return 'Para crear o cambiar puestos y estantes hace falta conexión.'
  if (error instanceof ErrorApi) return error.detalle
  return 'No se pudo guardar. Intenta de nuevo.'
}

function NuevoLugar({
  nivel,
  padre,
  alTerminar,
}: {
  nivel: 'puesto' | 'estante'
  padre?: UbicacionCable
  alTerminar: () => void
}) {
  const crear = useGestion((estado) => estado.crearUbicacion)
  const [nombre, setNombre] = useState('')
  const [vende, setVende] = useState(false)
  const [almacena, setAlmacena] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  const guardar = async (evento: FormEvent) => {
    evento.preventDefault()
    if (!nombre.trim())
      return setError(nivel === 'puesto' ? 'Ponle un nombre al puesto.' : 'Di qué hay en el estante.')
    if (nivel === 'puesto' && !vende && !almacena)
      return setError('El puesto tiene que vender, almacenar o las dos.')
    setGuardando(true)
    try {
      await crear({ nivel, nombre: nombre.trim(), padreUuid: padre?.uuid, vende, almacena })
      alTerminar()
    } catch (fallo) {
      setError(mensajeDe(fallo))
    } finally {
      setGuardando(false)
    }
  }

  const id = nivel === 'puesto' ? 'puestos.nuevo' : `puestos.nuevo-estante-${padre?.corto}`
  return (
    <form className={estilos.formulario} onSubmit={guardar} data-ai-id={id} noValidate>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Campo
        id={`${id}-nombre`}
        aiId={`${id}-nombre`}
        etiqueta={nivel === 'puesto' ? 'Nombre del puesto' : `Estante nuevo en ${padre?.nombre}`}
        ayuda={nivel === 'puesto' ? 'Por ejemplo: Puesto 2' : 'Lo que hay en él, por ejemplo: Arroces'}
        valor={nombre}
        alCambiar={setNombre}
        maxLength={60}
      />
      {nivel === 'puesto' && (
        <div className={estilos.opciones}>
          <Boton
            aiId="puestos.nuevo-vende"
            variante="secundario"
            presionado={vende}
            onClick={() => setVende(!vende)}
          >
            {vende ? 'Vende: sí' : 'Vende: no'}
          </Boton>
          <Boton
            aiId="puestos.nuevo-almacena"
            variante="secundario"
            presionado={almacena}
            onClick={() => setAlmacena(!almacena)}
          >
            {almacena ? 'Almacena: sí' : 'Almacena: no'}
          </Boton>
        </div>
      )}
      <div className={estilos.acciones}>
        <Boton aiId={`${id}-guardar`} tipo="submit" deshabilitado={guardando}>
          {nivel === 'puesto' ? 'Guardar puesto' : 'Guardar estante'}
        </Boton>
        <Boton aiId={`${id}-cancelar`} variante="discreto" onClick={alTerminar}>
          Cancelar
        </Boton>
      </div>
    </form>
  )
}

function TarjetaPuesto({
  puesto,
  estantes,
  esDueno,
  alError,
}: {
  puesto: UbicacionCable
  estantes: UbicacionCable[]
  esDueno: boolean
  alError: (mensaje: string | null) => void
}) {
  const editar = useGestion((estado) => estado.editarUbicacion)
  const [nuevoEstante, setNuevoEstante] = useState(false)
  const [confirmarDesactivar, setConfirmarDesactivar] = useState<string | null>(null)
  const [errorLocal, setErrorLocal] = useState<string | null>(null)

  const cambiar = async (uuid: string, cambios: Parameters<typeof editar>[1]) => {
    alError(null)
    setErrorLocal(null)
    try {
      await editar(uuid, cambios)
    } catch (fallo) {
      const msg = mensajeDe(fallo)
      setErrorLocal(msg)
      alError(msg)
    }
  }

  const papeles = [puesto.vende && 'vende', puesto.almacena && 'almacena'].filter(Boolean).join(' y ')
  return (
    <Tarjeta aiId={`puestos.puesto-${puesto.corto}`} className={estilos.grupo}>
      <div className={estilos.fila}>
        <span>
          <strong>
            {puesto.corto} · {puesto.nombre}
          </strong>
          <span className={estilos.nota}>{puesto.activa ? ` · ${papeles}` : ' · desactivado'}</span>
        </span>
      </div>
      {errorLocal && (
        <Aviso tipo="error" aiId={`puestos.error-${puesto.corto}`}>
          {errorLocal}
        </Aviso>
      )}
      {esDueno && (
        <div className={estilos.acciones}>
          <Boton
            aiId={`puestos.vende-${puesto.corto}`}
            variante="secundario"
            presionado={puesto.vende}
            onClick={() => void cambiar(puesto.uuid, { vende: !puesto.vende })}
          >
            {puesto.vende ? 'Vende: sí' : 'Vende: no'}
          </Boton>
          <Boton
            aiId={`puestos.almacena-${puesto.corto}`}
            variante="secundario"
            presionado={puesto.almacena}
            onClick={() => void cambiar(puesto.uuid, { almacena: !puesto.almacena })}
          >
            {puesto.almacena ? 'Almacena: sí' : 'Almacena: no'}
          </Boton>
          {confirmarDesactivar === puesto.uuid ? (
            <>
              <Nota>{`¿Desactivar «${puesto.nombre}»?`}</Nota>
              <Boton
                aiId={`puestos.confirmar-desactivar-${puesto.corto}`}
                variante="peligro"
                onClick={() => {
                  setConfirmarDesactivar(null)
                  void cambiar(puesto.uuid, { activa: false })
                }}
              >
                Sí, desactivar
              </Boton>
              <Boton
                aiId={`puestos.cancelar-desactivar-${puesto.corto}`}
                variante="discreto"
                onClick={() => setConfirmarDesactivar(null)}
              >
                Cancelar
              </Boton>
            </>
          ) : (
            <Boton
              aiId={`puestos.activa-${puesto.corto}`}
              variante="discreto"
              onClick={() =>
                puesto.activa
                  ? setConfirmarDesactivar(puesto.uuid)
                  : void cambiar(puesto.uuid, { activa: true })
              }
            >
              {puesto.activa ? 'Desactivar puesto' : 'Volver a activar'}
            </Boton>
          )}
        </div>
      )}
      <ul className={estilos.estantes}>
        {estantes.map((estante) => (
          <li key={estante.uuid} className={estilos.fila}>
            <span>
              {estante.corto} · {estante.nombre}
              {!estante.activa && <span className={estilos.nota}> · desactivado</span>}
            </span>
            {confirmarDesactivar === estante.uuid ? (
              <div className={estilos.acciones}>
                <Boton
                  aiId={`puestos.estante-confirmar-${estante.corto}`}
                  variante="peligro"
                  onClick={() => {
                    setConfirmarDesactivar(null)
                    void cambiar(estante.uuid, { activa: false })
                  }}
                >
                  Sí, desactivar
                </Boton>
                <Boton
                  aiId={`puestos.estante-cancelar-${estante.corto}`}
                  variante="discreto"
                  onClick={() => setConfirmarDesactivar(null)}
                >
                  Cancelar
                </Boton>
              </div>
            ) : (
              <Boton
                aiId={`puestos.estante-activa-${estante.corto}`}
                variante="discreto"
                onClick={() =>
                  estante.activa
                    ? setConfirmarDesactivar(estante.uuid)
                    : void cambiar(estante.uuid, { activa: true })
                }
              >
                {estante.activa ? 'Desactivar estante' : 'Volver a activar'}
              </Boton>
            )}
          </li>
        ))}
      </ul>
      {puesto.activa && (
        <div className={estilos.acciones}>
          <Boton
            aiId={`puestos.agregar-estante-${puesto.corto}`}
            variante="secundario"
            onClick={() => setNuevoEstante(true)}
          >
            Agregar estante
          </Boton>
        </div>
      )}
      <Modal
        abierto={nuevoEstante}
        alCerrar={() => setNuevoEstante(false)}
        titulo={`Agregar estante en ${puesto.nombre}`}
        aiId={`puestos.formulario-estante-${puesto.corto}`}
      >
        <NuevoLugar nivel="estante" padre={puesto} alTerminar={() => setNuevoEstante(false)} />
      </Modal>
    </Tarjeta>
  )
}

export function Puestos() {
  const proyecto = useSesion((estado) => estado.proyecto)
  const esDueno = rolAlcanza(
    useSesion((estado) => estado.rol),
    'dueno',
  )
  const { ubicaciones, desdeDispositivo, iniciar } = useGestion()
  const [nuevoPuesto, setNuevoPuesto] = useState(false)
  const [verEtiquetas, setVerEtiquetas] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enviadas, setEnviadas] = useState<string | null>(null)
  const etiquetadora = usePerifericos((estado) => estado.estado?.impresora_etiquetas.conectada ?? false)
  const imprimirEtiquetas = usePerifericos((estado) => estado.imprimirEtiquetas)

  useEffect(() => {
    if (proyecto) void iniciar(proyecto)
  }, [proyecto, iniciar])

  const puestos = ubicaciones.filter((u) => u.nivel === 'puesto')
  const activas = ubicaciones.filter((u) => u.activa)

  return (
    <Pantalla ancho="amplio" aiId="puestos">
      <div className={estilos.noImprimir}>
        <TituloPagina ayuda="Cada puesto puede vender, guardar mercadería o las dos cosas. Los estantes llevan un QR para saber dónde está cada cosa.">
          Puestos y estantes
        </TituloPagina>
      </div>
      {desdeDispositivo && <Aviso tipo="pendiente">Sin conexión: ves la última lista guardada.</Aviso>}
      {error && (
        <Aviso tipo="error" aiId="puestos.error">
          {error}
        </Aviso>
      )}

      {verEtiquetas ? (
        <>
          <div className={`${estilos.acciones} ${estilos.noImprimir}`}>
            {etiquetadora && (
              <Boton
                aiId="puestos.imprimir-etiquetadora"
                onClick={() => {
                  setError(null)
                  imprimirEtiquetas(activas.map((u) => u.uuid))
                    .then(setEnviadas)
                    .catch((fallo: Error) => setError(fallo.message))
                }}
              >
                Imprimir en la etiquetadora
              </Boton>
            )}
            <Boton
              aiId="puestos.imprimir"
              variante={etiquetadora ? 'secundario' : 'primario'}
              onClick={() => window.print()}
            >
              {etiquetadora ? 'Imprimir en hoja' : 'Imprimir etiquetas'}
            </Boton>
            <Boton aiId="puestos.cerrar-etiquetas" variante="discreto" onClick={() => setVerEtiquetas(false)}>
              Volver a la lista
            </Boton>
          </div>
          {enviadas && (
            <Aviso tipo="exito" aiId="puestos.etiquetas-enviadas">
              {enviadas}
            </Aviso>
          )}
          <Nota>
            {etiquetadora
              ? 'En la etiquetadora salen listas para pegar: antes, pon el rollo de etiquetas. En hoja, hay que recortarlas.'
              : 'Recorta cada etiqueta y pégala en su estante o en la entrada del puesto.'}
          </Nota>
          <div className={estilos.etiquetas} data-ai-id="puestos.etiquetas">
            {activas.map((u) => (
              <CodigoQR key={u.uuid} ubicacion={u} todas={ubicaciones} />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className={estilos.acciones}>
            {esDueno && (
              <Boton aiId="puestos.agregar-puesto" onClick={() => setNuevoPuesto(true)}>
                Agregar puesto
              </Boton>
            )}
            <Boton aiId="puestos.ver-etiquetas" variante="secundario" onClick={() => setVerEtiquetas(true)}>
              Ver etiquetas QR
            </Boton>
          </div>
          <Modal
            abierto={nuevoPuesto}
            alCerrar={() => setNuevoPuesto(false)}
            titulo="Puesto nuevo"
            aiId="puestos.formulario-puesto"
          >
            <NuevoLugar nivel="puesto" alTerminar={() => setNuevoPuesto(false)} />
          </Modal>
          {!esDueno && <Nota>Qué vende o guarda cada puesto lo decide el dueño.</Nota>}
          {puestos.length === 0 && (
            <Nota>Todavía no creas ningún puesto. Toca «Nuevo puesto» para empezar.</Nota>
          )}
          {puestos.map((puesto) => (
            <TarjetaPuesto
              key={puesto.uuid}
              puesto={puesto}
              estantes={ubicaciones.filter((u) => u.padre_uuid === puesto.uuid)}
              esDueno={esDueno}
              alError={setError}
            />
          ))}
        </>
      )}
    </Pantalla>
  )
}
