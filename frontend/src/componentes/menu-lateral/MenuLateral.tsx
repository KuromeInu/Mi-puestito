import { useEffect, useRef, useState } from 'react'
import { NOMBRE_ROL } from '../../api/contrato'
import { useAvisos } from '../../modules/avisos/almacen'
import { PANTALLAS, ZONAS, useNavegacion } from '../../stores/navegacion'
import { usePreferencias } from '../../stores/preferencias'
import { usePuesto } from '../../stores/puesto'
import { rolAlcanza, useSesion } from '../../stores/sesion'
import { Icono } from '../../ui/iconos'
import { useConsultaVentana } from '../../ui/useConsultaVentana'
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
 *
 * Compacto y plegable (ADR-072):
 * - «Salir» va en el pie, fuera de la lista que se desplaza: siempre a la vista.
 * - Compacto (ícono + nombre, sin la línea de ayuda) por defecto con letra grande, en
 *   ventanas de menos de 80em (1280px) de ancho o de menos de 50em (800px) de alto; «Ver menú completo» / «Achicar menú» lo cambia y
 *   se recuerda por persona. La pantalla actual conserva «Aquí estás».
 * - Plegado (`plegarMenu()`, lo pide el Asistente): en pantalla ancha deja su lugar y se
 *   abre encima con «Menú», como en el teléfono.
 */

/** Desde aquí, con letra Normal, el menú completo cabe a lo ancho (80em = 1280px). */
export const VENTANA_AMPLIA = '(width >= 80em)'
/** Ventana baja (menos de 50em = 800px de alto, p. ej. 1366x768): el menú completo no cabe a lo alto. */
export const VENTANA_BAJA = '(height < 50em)'
export function MenuLateral() {
  const { pantalla, menuAbierto, menuPlegado, irA, cerrarMenu } = useNavegacion()
  const tamanoLetra = usePreferencias((estado) => estado.tamanoLetra)
  const menuCompleto = usePreferencias((estado) => estado.menuCompleto)
  const cambiarMenuCompleto = usePreferencias((estado) => estado.cambiarMenuCompleto)
  const amplia = useConsultaVentana(VENTANA_AMPLIA)
  const baja = useConsultaVentana(VENTANA_BAJA)
  // Automático: compacto con letra grande, ventana mediana o ventana baja (Auditora U2)
  const compacto = menuCompleto === null ? tamanoLetra !== 'normal' || !amplia || baja : !menuCompleto
  const nombreProyecto = useSesion((estado) => estado.nombreProyecto)
  const esReal = useSesion((estado) => estado.esReal)
  const cerrarSesion = useSesion((estado) => estado.cerrarSesion)
  const usuario = useSesion((estado) => estado.usuario)
  const rol = useSesion((estado) => estado.rol)
  const puesto = usePuesto((estado) => estado.nombre)
  const sinLeer = useAvisos((estado) => estado.sinLeer)
  const esDueno = rolAlcanza(rol ?? 'vendedor', 'dueno')
  const visibles = PANTALLAS.filter((p) => rolAlcanza(rol ?? 'vendedor', p.rol))
  const [confirmandoSalir, setConfirmandoSalir] = useState(false)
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
      {menuAbierto && (
        <div
          className={`${estilos.fondo} ${menuPlegado ? estilos.plegado : ''}`}
          onClick={cerrarMenu}
          aria-hidden="true"
        />
      )}
      <nav
        ref={panel}
        className={[
          estilos.menu,
          menuAbierto && estilos.abierto,
          menuPlegado && estilos.plegado,
          compacto && estilos.compacto,
        ]
          .filter(Boolean)
          .join(' ')}
        data-ai-id="menu"
        data-compacto={compacto}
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
          <div className={estilos.botonesCabecera}>
            <button type="button" className={estilos.cerrar} data-ai-id="menu.cerrar" onClick={cerrarMenu}>
              Cerrar menú
            </button>
            <button
              type="button"
              className={estilos.tamano}
              data-ai-id="menu.tamano"
              aria-pressed={!compacto}
              onClick={() => cambiarMenuCompleto(compacto)}
            >
              {compacto ? 'Ver menú completo' : 'Achicar menú'}
            </button>
          </div>
        </div>

        <div className={estilos.lista} data-ai-id="menu.lista">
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
                            <span
                              className={`${estilos.ayuda} ${actual || (clave === 'avisos' && sinLeer > 0) ? estilos.ayudaSiempre : ''}`}
                            >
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

          {/* Copia y reinicio son del dueño: el servidor los niega a los demás (403) */}
          {esDueno && (
            <div className={estilos.extras}>
              <Respaldo />
              {!esReal && <ReiniciarPractica />}
            </div>
          )}
        </div>

        {/* Fuera de la lista que se desplaza: «Salir» siempre a la vista */}
        <div className={estilos.pie}>
          {confirmandoSalir ? (
            <div className={estilos.pieConfirmar}>
              <button
                type="button"
                className={estilos.salir}
                data-ai-id="menu.salir-confirmar"
                onClick={cerrarSesion}
              >
                Sí, salir ahora
              </button>
              <button
                type="button"
                className={estilos.cerrar}
                data-ai-id="menu.salir-cancelar"
                onClick={() => setConfirmandoSalir(false)}
              >
                Seguir aquí
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={estilos.salir}
              data-ai-id="menu.salir"
              onClick={() => setConfirmandoSalir(true)}
            >
              <Icono nombre="salir" tamano="1.4rem" />
              Salir de este negocio
            </button>
          )}
        </div>
      </nav>
    </>
  )
}
