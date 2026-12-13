import { useCallback, useEffect, useState } from 'react'
import { SinConexion, pedir } from '../../api/cliente'
import { leerResumen, type ResumenCaja, type ResumenDashboardCable } from '../../api/contrato'
import { baseDe } from '../../sincronizacion/base-local'
import { useSincronizacion } from '../../sincronizacion/cola'
import { rolDePantalla, useNavegacion } from '../../stores/navegacion'
import { rolAlcanza, useSesion } from '../../stores/sesion'
import { Aviso, Boton, Monto, Nota, Tarjeta, TituloPagina, TituloSeccion } from '../../ui/componentes'
import estilos from './Dashboard.module.css'
import { EnCaja } from './EnCaja'
import { ElegirPuesto } from '../../componentes/puesto/ElegirPuesto'
import { OperacionesRetenidas } from '../../componentes/sincronizacion/EstadoSincronizacion'
import { estaAtrasado, formatearFechaLarga, formatearFechaRelativa } from './formato'
import { Icono, type NombreIcono } from '../../ui/iconos'
import type { Pantalla as Destino } from '../../stores/navegacion'
import { Pantalla } from '../../ui/Pantalla'

/**
 * Lo que más se hace en el puesto, en botones grandes con dibujo y explicación.
 * Están arriba de las cifras: abrir la app y vender no debe exigir bajar ni buscar.
 */
const ACCESOS: {
  aiId: string
  icono: NombreIcono
  texto: string
  ayuda: string
  destino: Destino
  ventaRapida?: boolean
}[] = [
  {
    aiId: 'dashboard.registrar-venta',
    icono: 'ventas',
    texto: 'Registrar venta',
    ayuda: 'Anotar lo que lleva',
    destino: 'ventas',
  },
  {
    aiId: 'dashboard.venta-rapida',
    icono: 'rapida',
    texto: 'Venta rápida',
    ayuda: 'Solo el monto',
    destino: 'ventas',
    ventaRapida: true,
  },
  {
    aiId: 'dashboard.anotar-pago',
    icono: 'pago',
    texto: 'Anotar un pago',
    ayuda: 'Alguien pagó lo que debía',
    destino: 'fiados',
  },
  {
    aiId: 'dashboard.llego-pedido',
    icono: 'pedido',
    texto: 'Llegó un pedido',
    ayuda: 'Revisar lo que trajeron',
    destino: 'compras',
  },
  {
    aiId: 'dashboard.gasto',
    icono: 'gastos',
    texto: 'Anotar un gasto',
    ayuda: 'Lo que sale de la caja',
    destino: 'gastos',
  },
  {
    aiId: 'dashboard.preguntar',
    icono: 'asistente',
    texto: 'Preguntar al Asistente',
    ayuda: 'Te responde y te guía',
    destino: 'asistente',
  },
]

/**
 * Dashboard / Caja Diaria — pantalla principal (docs/03-modulos/Modulo-Dashboard.md).
 *
 * Las cifras vienen del backend, calculadas desde las ventas y pedidos
 * reales del proyecto (D-01). Sin conexión se muestra la última caja
 * conocida, guardada en la tablet, y se dice de qué hora es.
 */

interface Instantanea {
  resumen: ResumenCaja
  /** null = recién traída del servidor; si no, la hora en que se guardó */
  guardadaEn: string | null
}

const NOMBRE_SECCION: Record<string, string> = { ventas: 'Ventas', compras: 'Compras' }

function useResumen() {
  const proyecto = useSesion((estado) => estado.proyecto)
  const pendientes = useSincronizacion((estado) => estado.pendientes)
  const [datos, setDatos] = useState<Instantanea | null>(null)
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    if (!proyecto) return
    const base = baseDe(proyecto)
    try {
      const cable = await pedir<ResumenDashboardCable>('GET', '/api/dashboard/resumen')
      setDatos({ resumen: leerResumen(cable), guardadaEn: null })
      setError(null)
      await base.instantaneas.put({ clave: 'resumen', resumen: cable, guardadaEn: new Date().toISOString() })
    } catch (fallo) {
      const guardada = await base.instantaneas.get('resumen')
      if (guardada) setDatos({ resumen: leerResumen(guardada.resumen), guardadaEn: guardada.guardadaEn })
      setError(
        fallo instanceof SinConexion
          ? null
          : fallo instanceof Error
            ? fallo.message
            : 'No se pudo leer la caja.',
      )
      if (!guardada && fallo instanceof SinConexion)
        setError('Sin conexión y todavía no hay una caja guardada en esta tablet.')
    }
  }, [proyecto])

  // Recarga al abrir y cada vez que la cola termina de enviar cambios
  useEffect(() => {
    if (pendientes === 0) void cargar()
  }, [cargar, pendientes])

  return { datos, error, cargar }
}

export function Dashboard() {
  const { datos, error, cargar } = useResumen()
  const irA = useNavegacion((estado) => estado.irA)
  const rol = useSesion((estado) => estado.rol)
  // Solo los atajos que este rol puede abrir (ADR-066)
  const accesos = ACCESOS.filter(({ destino }) => rolAlcanza(rol, rolDePantalla(destino)))

  return (
    <Pantalla aiId="dashboard">
      <div className={estilos.cabecera}>
        <TituloPagina>Caja de hoy</TituloPagina>
        <span className={estilos.fecha} data-ai-id="dashboard.fecha">
          {formatearFechaLarga(new Date())}
        </span>
      </div>

      {/* «Vendiste hoy» arriba de todo: se ve al entrar, con cualquier letra (Auditora 13b) */}
      {datos && <ResumenHoy resumen={datos.resumen} />}

      <ElegirPuesto />

      {/* Lo primero del día: con cuánto se empieza, y luego cuánto hay (D-24) */}
      <EnCaja />

      <OperacionesRetenidas />

      {error && (
        <div className={estilos.filaAviso}>
          <Aviso tipo="error" aiId="dashboard.error">
            {error}
          </Aviso>
          <Boton aiId="dashboard.reintentar" variante="secundario" onClick={() => void cargar()}>
            Volver a intentar
          </Boton>
        </div>
      )}
      {datos?.guardadaEn && (
        <Aviso tipo="info" aiId="dashboard.sin-conexion">
          Sin conexión: estas cifras son de las{' '}
          {new Intl.DateTimeFormat('es-PE', {
            hour: 'numeric',
            minute: '2-digit',
            timeZone: 'America/Lima',
          }).format(new Date(datos.guardadaEn))}
          . Se actualizan solas al volver la red.
        </Aviso>
      )}
      {datos && datos.resumen.seccionesNoDisponibles.length > 0 && (
        <Aviso tipo="pendiente" aiId="dashboard.secciones-no-disponibles">
          No se pudieron leer las cifras de{' '}
          {datos.resumen.seccionesNoDisponibles.map((s) => NOMBRE_SECCION[s] ?? s).join(' y ')}. Lo demás está
          al día.
        </Aviso>
      )}

      {!datos && !error && <Nota>Leyendo la caja…</Nota>}
      {datos && <ContenidoCaja resumen={datos.resumen} />}

      {/* Los accesos van después de las cifras: «Vendiste hoy» se ve sin bajar (Auditora, o5-03) */}
      <section aria-labelledby="que-hacer" className={estilos.accesos} data-ai-id="dashboard.accesos">
        <h2 id="que-hacer" className={estilos.preguntaAccesos}>
          ¿Qué quieres hacer?
        </h2>
        <div className={estilos.cuadriculaAccesos}>
          {accesos.map(({ aiId, icono, texto, ayuda, destino, ventaRapida }) => (
            <button
              key={aiId}
              type="button"
              className={`${estilos.acceso} ${destino === 'asistente' ? estilos.accesoIa : ''}`}
              data-ai-id={aiId}
              onClick={() => irA(destino, { ventaRapida })}
            >
              <span className={estilos.iconoAcceso}>
                <Icono nombre={icono} tamano="2.1rem" />
              </span>
              <span className={estilos.textoAcceso}>{texto}</span>
              <span className={estilos.ayudaAcceso}>{ayuda}</span>
            </button>
          ))}
        </div>
      </section>
    </Pantalla>
  )
}

/** Lo primero que se ve al entrar: cuánto vendiste hoy y cuánto necesitas mañana (Auditora 13b). */
function ResumenHoy({ resumen }: { resumen: ResumenCaja }) {
  return (
    <section className={estilos.resumen}>
      <Tarjeta aiId="dashboard.ventas-hoy">
        <div className={estilos.etiqueta}>Vendiste hoy</div>
        <Monto centimos={resumen.ventasHoy} tamano="grande" tono="ingreso" />
        <Nota>
          {resumen.ventasCerradas} {resumen.ventasCerradas === 1 ? 'venta cobrada' : 'ventas cobradas'}
        </Nota>
      </Tarjeta>
      <Tarjeta aiId="dashboard.proyeccion-manana">
        <div className={estilos.etiqueta}>Mañana necesitas en caja</div>
        <Monto centimos={resumen.proyeccionManana} tamano="grande" tono="pendiente" />
        <Nota>{resumen.motivoProyeccion}</Nota>
      </Tarjeta>
    </section>
  )
}

function ContenidoCaja({ resumen }: { resumen: ResumenCaja }) {
  const irA = useNavegacion((estado) => estado.irA)
  const puedeVerProductos = rolAlcanza(
    useSesion((estado) => estado.rol),
    'gestor',
  )

  return (
    <>
      {resumen.productosPorVencer > 0 && (
        <div className={estilos.filaAviso}>
          <Aviso tipo="pendiente" aiId="dashboard.por-vencer">
            {resumen.productosPorVencer === 1
              ? 'Un producto vence esta semana o ya venció: véndelo primero o retíralo.'
              : `${resumen.productosPorVencer} productos vencen esta semana o ya vencieron: véndelos primero o retíralos.`}
          </Aviso>
          {puedeVerProductos && (
            <Boton aiId="dashboard.ver-por-vencer" variante="secundario" onClick={() => irA('inventario')}>
              Ver en Productos
            </Boton>
          )}
        </div>
      )}
      {resumen.pendientesInventariar > 0 && puedeVerProductos && (
        <div className={estilos.filaAviso}>
          <Aviso tipo="pendiente" aiId="dashboard.pendientes-inventariar">
            {resumen.pendientesInventariar === 1
              ? 'Un producto recibido espera ubicarse en su stand.'
              : `${resumen.pendientesInventariar} productos recibidos esperan ubicarse en su stand.`}
          </Aviso>
          <Boton
            aiId="dashboard.ir-pendientes-inventariar"
            variante="secundario"
            onClick={() => irA('inventario')}
          >
            Ubicar en Productos
          </Boton>
        </div>
      )}

      <TituloSeccion>Órdenes abiertas ahora</TituloSeccion>
      {resumen.ordenesActivas.length === 0 ? (
        <Nota>No hay órdenes abiertas.</Nota>
      ) : (
        <section className={estilos.cuadricula} data-ai-id="dashboard.ordenes-activas">
          {resumen.ordenesActivas.map((orden) => (
            <button
              type="button"
              className={estilos.orden}
              key={orden.uuid}
              data-ai-id={`dashboard.orden-activa-${orden.uuid}`}
              onClick={() => irA('ventas')}
            >
              <span className={estilos.nombre}>{orden.nombre}</span>
              {orden.tipo === 'fiado' ? (
                <span className={estilos.estadoFiado}>
                  Fiado · ya debe <Monto centimos={orden.deudaCliente ?? 0} tono="deuda" />
                </span>
              ) : (
                <span className={estilos.estadoAbierta}>Sigue pidiendo</span>
              )}
              <Monto centimos={orden.monto} tamano="orden" />
            </button>
          ))}
        </section>
      )}

      <section className={`${estilos.resumen} ${estilos.resumenSecundario}`}>
        <button
          type="button"
          className={estilos.orden}
          data-ai-id="dashboard.fiados"
          onClick={() => irA('fiados')}
        >
          <span className={estilos.etiqueta}>Fiados por cobrar</span>
          <Monto centimos={resumen.fiadosPorCobrar} tamano="grande" tono="deuda" />
          <Nota>
            {resumen.clientesConFiado} {resumen.clientesConFiado === 1 ? 'cliente debe' : 'clientes deben'}
          </Nota>
        </button>
        <button
          type="button"
          className={estilos.orden}
          data-ai-id="dashboard.ventas-rapidas"
          onClick={() => irA('ventas')}
        >
          <span className={estilos.etiqueta}>Ventas rápidas por completar</span>
          <span className={estilos.conteo}>{resumen.ventasRapidasPendientes}</span>
          <Nota>Pendientes de registrar el detalle</Nota>
        </button>
      </section>

      <div className={estilos.filaAviso}>
        <TituloSeccion>Pedidos por llegar</TituloSeccion>
        {puedeVerProductos && (
          <Boton aiId="dashboard.ir-compras" variante="discreto" onClick={() => irA('compras')}>
            Ir a Compras
          </Boton>
        )}
      </div>
      {resumen.pedidosPorLlegar.length === 0 ? (
        <Nota>No hay pedidos por llegar.</Nota>
      ) : (
        <section className={estilos.listaPedidos} data-ai-id="dashboard.pedidos-por-llegar">
          {resumen.pedidosPorLlegar.map((pedido) => {
            const atrasado = estaAtrasado(pedido.fechaEstimada)
            return (
              <Tarjeta key={pedido.uuid} aiId={`dashboard.pedido-${pedido.uuid}`} className={estilos.pedido}>
                <div>
                  <div className={estilos.nombre}>{pedido.proveedor}</div>
                  {/* El atraso se dice con palabras, el color solo acompaña */}
                  <div className={atrasado ? estilos.notaAtrasada : estilos.notaPedido}>
                    {atrasado ? 'Debió llegar ' : 'Llega '}
                    {formatearFechaRelativa(pedido.fechaEstimada)}
                  </div>
                </div>
                <Monto centimos={pedido.monto} tamano="orden" tono={atrasado ? 'deuda' : 'pendiente'} />
              </Tarjeta>
            )
          })}
        </section>
      )}
    </>
  )
}
