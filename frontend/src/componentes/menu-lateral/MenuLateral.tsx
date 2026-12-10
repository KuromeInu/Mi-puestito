import { useEffect, useRef } from 'react'
import { NOMBRE_ROL } from '../../api/contrato'
import { useAvisos } from '../../modules/avisos/almacen'
import { PANTALLAS, ZONAS, useNavegacion } from '../../stores/navegacion'
import { usePuesto } from '../../stores/puesto'
import { rolAlcanza, useSesion } from '../../stores/sesion'
import { Icono } from '../../ui/iconos'
import { ReiniciarPractica } from '../barra-superior/AccionesBarra'
import { Respaldo } from '../barra-superior/Respaldo'
import estilos from './MenuLateral.module.css'

/**
 * Menú a la izquierda, siempre en el mismo lugar (Design-System §6).
 *
 * - Pantalla ancha (computadora, tablet echada): fijo y siempre visible.
 * - Pantalla angosta (teléfono, tablet parada): el mismo panel entra desde la izquierda
 *   con el botón "Menú" y se cierra tocando fuera, con "Cerrar menú" o con Escape.
 *
 * Cada opción lleva ícono, nombre y para qué sirve, y la pantalla actual se marca
 * con color y con la palabra "Aquí estás" (no solo con color).
 *
 * Agrupado por zonas (ADR-066) y filtrado por rol (ADR-059): quien vende solo ve
 * "Vender" y la ayuda; lo que mueve mercadería está aparte, en "Gestionar".
 */
export function MenuLateral() {
  const { pantalla, menuAbierto, irA, cerrarMenu } = useNavegacion()
  const nombreProyecto = useSesion((estado) => estado.nombreProyecto)
  const esReal = useSesion((estado) => estado.esReal)
  const cerrarSesion = useSesion((estado) => estado.cerrarSesion)
  const usuario = useSesion((estado) => estado.usuario)
  const rol = useSesion((estado) => estado.rol)
  const puesto = usePuesto((estado) => estado.nombre)
  const sinLeer = useAvisos((estado) => estado.sinLeer)
  const esDueno = rolAlcanza(rol ?? 'vendedor', 'dueno')
  const visibles = PANTALLAS.filter((p) => rolAlcanza(rol ?? 'vendedor', p.rol))
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!menuAbierto) return
    // Al abrirse en el teléfono: el foco entra al panel y Escape lo cierra
    panel.current?.focus()
    const alPresionar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') cerrarMenu()
    }
    window.addEventListener('keydown', alPresionar)
    return () => window.removeEventListener('keydown', alPresionar)
  }, [menuAbierto, cerrarMenu])

  return (
    <>
      {menuAbierto && <div className={estilos.fondo} onClick={cerrarMenu} aria-hidden="true" />}
      <nav
        ref={panel}
        className={`${estilos.menu} ${menuAbierto ? estilos.abierto : ''}`}
        data-ai-id="menu"
        aria-label="Menú principal"
        tabIndex={-1}
      >
        <div className={estilos.cabecera}>
          <p className={estilos.marca}>Mi Puestito</p>
          <p className={estilos.negocio} data-ai-id="menu.negocio">
            {esReal ? nombreProyecto : `${nombreProyecto}: datos de práctica`}
          </p>
          {usuario && rol && (
            <p className={estilos.cuenta} data-ai-id="menu.cuenta">
              {usuario} · {NOMBRE_ROL[rol]}
              {puesto ? ` · ${puesto}` : ''}
            </p>
          )}
          <button type="button" className={estilos.cerrar} data-ai-id="menu.cerrar" onClick={cerrarMenu}>
            Cerrar menú
          </button>
        </div>

        {ZONAS.map((zona) => {
          const deLaZona = visibles.filter((p) => p.zona === zona.clave)
          if (deLaZona.length === 0) return null
          return (
            <section
              key={zona.clave}
              aria-labelledby={`zona-${zona.clave}`}
              data-ai-id={`menu.zona-${zona.clave}`}
            >
              <h2 id={`zona-${zona.clave}`} className={estilos.zona}>
                {zona.nombre}
              </h2>
              <ul className={estilos.opciones}>
                {deLaZona.map(({ clave, nombre, ayuda }) => {
                  const actual = pantalla === clave
                  return (
                    <li key={clave}>
                      <button
                        type="button"
                        className={`${estilos.opcion} ${actual ? estilos.actual : ''} ${clave === 'asistente' ? estilos.opcionIa : ''}`}
                        data-ai-id={`menu.ir-${clave}`}
                        aria-current={actual ? 'page' : undefined}
                        onClick={() => irA(clave)}
                      >
                        <span className={estilos.icono}>
                          <Icono nombre={clave} />
                        </span>
                        <span className={estilos.textos}>
                          <span className={estilos.nombre}>{nombre}</span>
                          <span className={estilos.ayuda}>
                            {actual
                              ? 'Aquí estás'
                              : clave === 'avisos' && sinLeer > 0
                                ? `${sinLeer} sin leer`
                                : ayuda}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}

        <div className={estilos.extras}>
          {/* Copia y reinicio son del dueño: el servidor los niega a los demás (403) */}
          {esDueno && <Respaldo />}
          {esDueno && !esReal && <ReiniciarPractica />}
          <button type="button" className={estilos.salir} data-ai-id="menu.salir" onClick={cerrarSesion}>
            <Icono nombre="salir" tamano="1.4rem" />
            Salir de este negocio
          </button>
        </div>
      </nav>
    </>
  )
}
