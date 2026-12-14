import { useEffect } from 'react'
import estilos from './App.module.css'
import { Asistente, AsistenteFlotante } from './componentes/asistente/Asistente'
import { BarraSuperior } from './componentes/barra-superior/BarraSuperior'
import { LimiteErrores } from './componentes/limite-errores/LimiteErrores'
import { Login } from './componentes/login/Login'
import { MenuLateral } from './componentes/menu-lateral/MenuLateral'
import { Compras } from './modules/compras/Compras'
import { Dashboard } from './modules/dashboard/Dashboard'
import { Fiados } from './modules/fiados/Fiados'
import { Gastos } from './modules/gastos/Gastos'
import { Analisis } from './modules/analisis/Analisis'
import { Inventario } from './modules/inventario/Inventario'
import { Ventas } from './modules/ventas/Ventas'
import { Avisos } from './modules/avisos/Avisos'
import { useAjustes } from './modules/ajustes/almacen'
import { useAvisos } from './modules/avisos/almacen'
import { usePerifericos } from './modules/perifericos/almacen'
import { usePuesto } from './stores/puesto'
import { Puestos } from './modules/gestion/Puestos'
import { Ingresos, Salidas, Traslados } from './modules/gestion/Movimientos'
import { Usuarios } from './modules/usuarios/Usuarios'
import { EquiposTicket } from './modules/equipos/EquiposTicket'
import { Ajustes } from './modules/ajustes/Ajustes'
import { pedir } from './api/cliente'
import type { CuentaActualCable } from './api/contrato'
import { iniciarSincronizacion } from './sincronizacion/cola'
import { rolDePantalla, useNavegacion } from './stores/navegacion'
import { usePreferencias } from './stores/preferencias'
import { rolAlcanza, useSesion } from './stores/sesion'

/** Cada cuánto se preguntan los avisos nuevos (en la red local es barato) */
const INTERVALO_AVISOS_MS = 30_000

/**
 * Sin sesión: pantalla de ingreso. Con sesión: el menú a la izquierda, la barra
 * superior y la pantalla elegida, cada una aislada en su propio límite de errores
 * (si Ventas falla, la Caja de hoy y el Asistente siguen vivos).
 */
export function App() {
  const autenticado = useSesion((estado) => estado.autenticado)
  const proyecto = useSesion((estado) => estado.proyecto)
  const rol = useSesion((estado) => estado.rol)
  const usuario = useSesion((estado) => estado.usuario)
  const pedida = useNavegacion((estado) => estado.pantalla)
  // Una pantalla de otro rol (un enlace viejo, #compras) no se abre: se muestra la Caja (ADR-059)
  const pantalla = rolAlcanza(rol ?? 'vendedor', rolDePantalla(pedida)) ? pedida : 'caja'
  const asistenteFlotante = useNavegacion((estado) => estado.asistenteFlotante)
  const asistenteAchicado = useNavegacion((estado) => estado.asistenteAchicado)

  // Letra y menú de quien entró, guardados en este dispositivo; al salir, los del dispositivo (ADR-072)
  useEffect(() => {
    usePreferencias.getState().usarPerfil(autenticado ? proyecto : null, autenticado ? usuario : null)
  }, [autenticado, proyecto, usuario])

  // La cola de cambios offline de ESTE proyecto se envía en segundo plano
  useEffect(() => {
    if (!autenticado || !proyecto) return
    usePuesto.getState().activar(proyecto)
    // Ajustes del proyecto (umbral de confirmación, tope de venta rápida): Orden 11 paso 3
    void useAjustes.getState().iniciar(proyecto)
    // ¿Hay balanza o impresora en este puesto? Decide qué botones se muestran (ADR-057)
    void usePerifericos.getState().cargarEstado()
    return iniciarSincronizacion(proyecto)
    // Cambia la persona → se liberan sus operaciones retenidas
  }, [autenticado, proyecto, usuario])

  // Si el dueño le cambió el rol, el menú se ajusta sin volver a ingresar; y los avisos
  // sin leer se cuentan cada tanto para el número del menú
  useEffect(() => {
    if (!autenticado || !proyecto) return
    const revisar = () => {
      pedir<CuentaActualCable>('GET', '/api/auth/yo')
        .then((cuenta) => useSesion.getState().actualizarRol(cuenta.rol))
        .catch(() => undefined)
      void useAvisos.getState().contarSinLeer()
    }
    // Otra persona en la tablet: no ve ni un instante los avisos de quien salió
    useAvisos.setState({ proyecto, usuario, avisos: [], sinLeer: 0, desdeDispositivo: false })
    revisar()
    const temporizador = window.setInterval(revisar, INTERVALO_AVISOS_MS)
    return () => window.clearInterval(temporizador)
  }, [autenticado, proyecto, usuario])

  if (!autenticado) return <Login />

  const conVentana = asistenteFlotante && pantalla !== 'asistente'
  const claseVentana = conVentana ? (asistenteAchicado ? estilos.conHojaAchicada : estilos.conHoja) : ''
  const claseFija = pantalla === 'asistente' ? estilos.pantallaFija : ''

  return (
    <div className={`${estilos.marco} ${claseVentana} ${claseFija}`.trim()}>
      <MenuLateral />
      <div className={estilos.contenido}>
        <BarraSuperior />
        {pantalla === 'asistente' && (
          <LimiteErrores nombreModulo="Asistente" idModulo="asistente">
            <Asistente />
          </LimiteErrores>
        )}
        {pantalla === 'caja' && (
          <LimiteErrores nombreModulo="Caja de hoy" idModulo="dashboard">
            <Dashboard />
          </LimiteErrores>
        )}
        {pantalla === 'ventas' && (
          <LimiteErrores nombreModulo="Ventas" idModulo="ventas">
            <Ventas />
          </LimiteErrores>
        )}
        {pantalla === 'fiados' && (
          <LimiteErrores nombreModulo="Fiados" idModulo="fiados">
            <Fiados />
          </LimiteErrores>
        )}
        {pantalla === 'compras' && (
          <LimiteErrores nombreModulo="Compras" idModulo="compras">
            <Compras />
          </LimiteErrores>
        )}
        {pantalla === 'gastos' && (
          <LimiteErrores nombreModulo="Gastos" idModulo="gastos">
            <Gastos />
          </LimiteErrores>
        )}
        {pantalla === 'analisis' && (
          <LimiteErrores nombreModulo="¿Cómo me va?" idModulo="analisis">
            <Analisis />
          </LimiteErrores>
        )}
        {pantalla === 'inventario' && (
          <LimiteErrores nombreModulo="Productos" idModulo="inventario">
            <Inventario />
          </LimiteErrores>
        )}
        {pantalla === 'avisos' && (
          <LimiteErrores nombreModulo="Avisos" idModulo="avisos">
            <Avisos />
          </LimiteErrores>
        )}
        {pantalla === 'puestos' && (
          <LimiteErrores nombreModulo="Puestos y estantes" idModulo="puestos">
            <Puestos />
          </LimiteErrores>
        )}
        {pantalla === 'ingresos' && (
          <LimiteErrores nombreModulo="Ingresos" idModulo="ingresos">
            <Ingresos />
          </LimiteErrores>
        )}
        {pantalla === 'salidas' && (
          <LimiteErrores nombreModulo="Salidas sin venta" idModulo="salidas">
            <Salidas />
          </LimiteErrores>
        )}
        {pantalla === 'traslados' && (
          <LimiteErrores nombreModulo="Traslados" idModulo="traslados">
            <Traslados />
          </LimiteErrores>
        )}
        {pantalla === 'usuarios' && (
          <LimiteErrores nombreModulo="Usuarios" idModulo="usuarios">
            <Usuarios />
          </LimiteErrores>
        )}
        {pantalla === 'equipos' && (
          <LimiteErrores nombreModulo="Equipos y ticket" idModulo="equipos">
            <EquiposTicket />
          </LimiteErrores>
        )}
        {pantalla === 'ajustes' && (
          <LimiteErrores nombreModulo="Ajustes" idModulo="ajustes">
            <Ajustes />
          </LimiteErrores>
        )}
      </div>
      {/* Junto a la pantalla actual: el operador llena los datos mientras habla con el Asistente */}
      {conVentana && (
        <LimiteErrores nombreModulo="Asistente" idModulo="asistente-ventana">
          <AsistenteFlotante />
        </LimiteErrores>
      )}
    </div>
  )
}
