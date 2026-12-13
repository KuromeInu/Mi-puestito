import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ErrorApi, SinConexion, pedir } from '../../api/cliente'
import { NOMBRE_ROL, type Rol, type UsuarioCable } from '../../api/contrato'
import { useSesion } from '../../stores/sesion'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloPagina, TituloSeccion } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import estilos from './Usuarios.module.css'
import { Pantalla } from '../../ui/Pantalla'

/**
 * Usuarios del negocio (ADR-059), solo para el dueño. Cada persona entra con su nombre y
 * su PIN, y ve lo que su rol permite. Cambiar el rol vale desde ya, sin volver a ingresar.
 * Necesita conexión: las cuentas viven en el equipo del puesto, no en el celular.
 */

const ROLES: { clave: Rol; explicacion: string }[] = [
  { clave: 'vendedor', explicacion: 'Vende, cobra, fía y anota gastos' },
  { clave: 'gestor', explicacion: 'Además mueve la mercadería: ingresos, salidas, traslados, compras' },
  { clave: 'dueno', explicacion: 'Todo, incluido ¿Cómo me va?, usuarios y copias' },
]

const PERMISOS_ROL: Record<Rol, { obligacion: string; detalle: string }> = {
  dueno: {
    obligacion: 'Administrador (siempre debe haber al menos uno)',
    detalle:
      'Puede hacer todo: vender, mover mercadería, ver ganancias en ¿Cómo me va?, administrar usuarios, impresoras y copias de seguridad.',
  },
  gestor: {
    obligacion: 'Opcional',
    detalle:
      'Vende, cobra, fía y anota gastos; además crea productos, recibe pedidos a proveedores y hace ingresos, salidas o traslados. No ve ganancias totales ni usuarios.',
  },
  vendedor: {
    obligacion: 'Opcional',
    detalle:
      'Solo atiende el mostrador: Caja de hoy, Ventas, Fiados y Gastos. No entra a Productos, Compras, Traslados ni ganancias.',
  },
}

function mensajeDe(error: unknown): string {
  if (error instanceof SinConexion)
    return 'Para cambiar usuarios hace falta conexión con el equipo del puesto.'
  if (error instanceof ErrorApi) return error.detalle
  return 'No se pudo guardar. Intenta de nuevo.'
}

function ElegirRol({ id, rol, alElegir }: { id: string; rol: Rol; alElegir: (rol: Rol) => void }) {
  return (
    <fieldset className={estilos.grupo}>
      <legend className={estilos.pregunta}>¿Qué puede hacer?</legend>
      <div className={estilos.opciones}>
        {ROLES.map(({ clave, explicacion }) => (
          <Boton
            key={clave}
            aiId={`${id}.rol-${clave}`}
            variante="secundario"
            presionado={rol === clave}
            onClick={() => alElegir(clave)}
          >
            {`${NOMBRE_ROL[clave]}: ${explicacion}`}
          </Boton>
        ))}
      </div>
    </fieldset>
  )
}

export function Usuarios() {
  const yo = useSesion((estado) => estado.usuario)
  // En la práctica el PIN 0000 es público: el servidor no deja cambiar cuentas (403)
  const esReal = useSesion((estado) => estado.esReal)
  const [usuarios, setUsuarios] = useState<UsuarioCable[]>([])
  const [cargandoLista, setCargandoLista] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [nombre, setNombre] = useState('')
  const [pin, setPin] = useState('')
  const [rol, setRol] = useState<Rol>('vendedor')
  const [editando, setEditando] = useState<string | null>(null)
  const [creando, setCreando] = useState(false)
  const [confirmandoQuitar, setConfirmandoQuitar] = useState<string | null>(null)
  const [pinNuevo, setPinNuevo] = useState('')

  const cargar = useCallback(async () => {
    setCargandoLista(true)
    try {
      setUsuarios(await pedir<UsuarioCable[]>('GET', '/api/auth/usuarios'))
      setError(null)
    } catch (fallo) {
      setError(mensajeDe(fallo))
    } finally {
      setCargandoLista(false)
    }
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  const hacer = async (accion: () => Promise<unknown>, exito: string) => {
    setError(null)
    setHecho(null)
    try {
      await accion()
      setHecho(exito)
      await cargar()
      return true
    } catch (fallo) {
      setError(mensajeDe(fallo))
      return false
    }
  }

  const crear = async (evento: FormEvent) => {
    evento.preventDefault()
    if (!/^[a-z0-9][a-z0-9_-]{1,29}$/i.test(nombre.trim()))
      return setError('El nombre va sin espacios ni tildes, por ejemplo: rosa o rosa-p1')
    if (!/^\d{4,6}$/.test(pin)) return setError('El PIN son 4 a 6 números.')
    const listo = await hacer(
      () => pedir('POST', '/api/auth/usuarios', { nombre_usuario: nombre.trim(), rol, pin }),
      `Listo: ${nombre.trim().toLowerCase()} ya puede entrar con su PIN.`,
    )
    if (listo) {
      setNombre('')
      setPin('')
      setCreando(false)
    }
  }

  return (
    <Pantalla ancho="amplio" aiId="usuarios">
      <TituloPagina ayuda="Quién entra a la app y qué puede hacer cada uno.">Usuarios</TituloPagina>
      {error && (
        <div className={estilos.opciones}>
          <Aviso tipo="error" aiId="usuarios.error">
            {error}
          </Aviso>
          <Boton aiId="usuarios.reintentar" variante="secundario" onClick={() => void cargar()}>
            Volver a intentar
          </Boton>
        </div>
      )}
      {hecho && (
        <Aviso tipo="exito" aiId="usuarios.hecho">
          {hecho}
        </Aviso>
      )}

      {!esReal && (
        <Aviso tipo="info" aiId="usuarios.practica">
          En la práctica las cuentas no se cambian (el PIN 0000 es público para que cualquiera practique).
          Para probar cada rol, sal y entra como «demo-gestor» o «demo-vende». En tu negocio real podrás
          agregar, editar y quitar personas desde esta pantalla (siempre queda al menos un dueño).
        </Aviso>
      )}

      <Tarjeta aiId="usuarios.permisos-roles">
        <div className={estilos.grupo}>
          <TituloSeccion>Permisos por rol</TituloSeccion>
          {(['dueno', 'gestor', 'vendedor'] as const).map((clave) => (
            <div key={clave}>
              <strong>{`${NOMBRE_ROL[clave]} · ${PERMISOS_ROL[clave].obligacion}`}</strong>
              <Nota>{PERMISOS_ROL[clave].detalle}</Nota>
            </div>
          ))}
        </div>
      </Tarjeta>

      {esReal && (
        <div className={estilos.opciones}>
          <Boton
            aiId="usuarios.abrir-nuevo"
            onClick={() => {
              setError(null)
              setCreando(true)
            }}
          >
            Agregar una persona
          </Boton>
        </div>
      )}

      {cargandoLista && usuarios.length === 0 && <Nota>Cargando usuarios…</Nota>}

      <ul className={estilos.lista} data-ai-id="usuarios.lista">
        {usuarios.map((u) => (
          <li key={u.nombre_usuario}>
            <Tarjeta aiId={`usuarios.usuario-${u.nombre_usuario}`}>
              <div className={estilos.fila}>
                <strong>
                  {u.nombre_usuario}
                  {u.nombre_usuario === yo ? ' (tú)' : ''}
                </strong>
                <span>{NOMBRE_ROL[u.rol]}</span>
              </div>
              <Nota>{PERMISOS_ROL[u.rol].detalle}</Nota>
              {esReal && (
                <>
                  <Boton
                    aiId={`usuarios.editar-${u.nombre_usuario}`}
                    variante="discreto"
                    onClick={() => {
                      setConfirmandoQuitar(null)
                      setEditando(u.nombre_usuario)
                      setPinNuevo('')
                    }}
                  >
                    Cambiar rol o PIN
                  </Boton>
                  <Modal
                    abierto={editando === u.nombre_usuario}
                    alCerrar={() => {
                      setConfirmandoQuitar(null)
                      setEditando(null)
                    }}
                    titulo={`Editar usuario · ${u.nombre_usuario}`}
                    aiId={`usuarios.editar-modal-${u.nombre_usuario}`}
                    tamano="amplio"
                  >
                    <div className={estilos.grupo}>
                      <ElegirRol
                        id={`usuarios.${u.nombre_usuario}`}
                        rol={u.rol}
                        alElegir={(nuevo) =>
                          void hacer(
                            () => pedir('PATCH', `/api/auth/usuarios/${u.nombre_usuario}`, { rol: nuevo }),
                            `${u.nombre_usuario} ahora es «${NOMBRE_ROL[nuevo]}».`,
                          )
                        }
                      />
                      <Campo
                        id={`pin-${u.nombre_usuario}`}
                        aiId={`usuarios.${u.nombre_usuario}.pin`}
                        etiqueta="PIN nuevo"
                        ayuda="Opcional: 4 a 6 números"
                        inputMode="numeric"
                        type="password"
                        valor={pinNuevo}
                        alCambiar={setPinNuevo}
                      />
                      <div className={estilos.opciones}>
                        <Boton
                          aiId={`usuarios.${u.nombre_usuario}.guardar-pin`}
                          variante="secundario"
                          deshabilitado={!/^\d{4,6}$/.test(pinNuevo)}
                          onClick={() =>
                            void hacer(
                              () =>
                                pedir('PATCH', `/api/auth/usuarios/${u.nombre_usuario}`, { pin: pinNuevo }),
                              `El PIN de ${u.nombre_usuario} cambió.`,
                            ).then(() => setPinNuevo(''))
                          }
                        >
                          Guardar PIN nuevo
                        </Boton>
                        {u.nombre_usuario !== yo &&
                          (confirmandoQuitar === u.nombre_usuario ? (
                            <>
                              <Nota>{`¿Seguro que quieres quitar acceso a «${u.nombre_usuario}»?`}</Nota>
                              <Boton
                                aiId={`usuarios.${u.nombre_usuario}.confirmar-quitar`}
                                variante="peligro"
                                onClick={() =>
                                  void hacer(
                                    () => pedir('DELETE', `/api/auth/usuarios/${u.nombre_usuario}`),
                                    `${u.nombre_usuario} ya no puede entrar.`,
                                  ).then(() => {
                                    setConfirmandoQuitar(null)
                                    setEditando(null)
                                  })
                                }
                              >
                                Sí, quitar acceso
                              </Boton>
                              <Boton
                                aiId={`usuarios.${u.nombre_usuario}.cancelar-quitar`}
                                variante="discreto"
                                onClick={() => setConfirmandoQuitar(null)}
                              >
                                Cancelar
                              </Boton>
                            </>
                          ) : (
                            <Boton
                              aiId={`usuarios.${u.nombre_usuario}.quitar`}
                              variante="peligro"
                              onClick={() => setConfirmandoQuitar(u.nombre_usuario)}
                            >
                              Quitar acceso
                            </Boton>
                          ))}
                        <Boton
                          aiId={`usuarios.${u.nombre_usuario}.cerrar`}
                          variante="discreto"
                          onClick={() => {
                            setConfirmandoQuitar(null)
                            setEditando(null)
                          }}
                        >
                          Listo
                        </Boton>
                      </div>
                    </div>
                  </Modal>
                </>
              )}
            </Tarjeta>
          </li>
        ))}
      </ul>

      {esReal && (
        <Modal
          abierto={creando}
          alCerrar={() => setCreando(false)}
          titulo="Agregar una persona"
          aiId="usuarios.nuevo"
          tamano="amplio"
        >
          <form className={estilos.grupo} onSubmit={crear} noValidate>
            {error && <Aviso tipo="error">{error}</Aviso>}
            <Campo
              id="usuario-nombre"
              aiId="usuarios.nuevo-nombre"
              etiqueta="Nombre para entrar"
              ayuda="Sin espacios ni tildes, por ejemplo: rosa"
              valor={nombre}
              alCambiar={setNombre}
              autoComplete="off"
            />
            <Campo
              id="usuario-pin"
              aiId="usuarios.nuevo-pin"
              etiqueta="PIN"
              ayuda="4 a 6 números. Díselo en persona, no por mensaje."
              inputMode="numeric"
              type="password"
              valor={pin}
              alCambiar={setPin}
              autoComplete="new-password"
            />
            <ElegirRol id="usuarios.nuevo" rol={rol} alElegir={setRol} />
            <div className={estilos.opciones}>
              <Boton aiId="usuarios.nuevo-guardar" tipo="submit">
                Agregar persona
              </Boton>
              <Boton aiId="usuarios.nuevo-cancelar" variante="discreto" onClick={() => setCreando(false)}>
                Cancelar
              </Boton>
            </div>
            <Nota>Siempre queda al menos un dueño: no se puede quitar al último.</Nota>
          </form>
        </Modal>
      )}
    </Pantalla>
  )
}
