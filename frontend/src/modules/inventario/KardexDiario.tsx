import { useCallback, useEffect, useState } from 'react'
import { SinConexion, pedir } from '../../api/cliente'
import type { KardexFilaCable, UbicacionCable } from '../../api/contrato'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloSeccion } from '../../ui/componentes'
import { EscanearCodigo } from '../perifericos/EscanearCodigo'
import { aMilesimas, formatearCantidad } from './almacen'
import { NOMBRE_CAUSA } from './causas'
import estilos from './Inventario.module.css'

const MOTIVOS_KARDEX: Record<KardexFilaCable['motivo'], string> = {
  venta: 'Venta (salida)',
  anulacion_venta: 'Devolución / venta anulada',
  compra: 'Compra recibida',
  ajuste: 'Conteo físico',
  merma: 'Retiro sin venta',
  ingreso: 'Ingreso sin compra',
  traslado: 'Traslado',
}

function hoyLima(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
}

function fechaCorta(dia: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    day: 'numeric',
    month: 'short',
    timeZone: 'America/Lima',
  }).format(new Date(`${dia}T12:00:00-05:00`))
}

/**
 * Kardex diario: movimientos del día con fecha, hora peruana, stand/puesto, operario y lote,
 * enriquecidos desde las tablas de dimensión de productos y ubicaciones.
 */
export function KardexDiario() {
  const [dia, setDia] = useState(hoyLima)
  const [ubicacionUuid, setUbicacionUuid] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [ubicaciones, setUbicaciones] = useState<UbicacionCable[]>([])
  const [filas, setFilas] = useState<KardexFilaCable[]>([])
  const [cargando, setCargando] = useState(true)
  const [sinRed, setSinRed] = useState(false)

  useEffect(() => {
    pedir<UbicacionCable[]>('GET', '/api/inventario/ubicaciones')
      .then((lista) => setUbicaciones(lista.filter((u) => u.activa)))
      .catch(() => setUbicaciones([]))
  }, [])

  const cargarMovimientos = useCallback(() => {
    setCargando(true)
    setSinRed(false)
    const params = new URLSearchParams({ dia })
    if (ubicacionUuid) params.set('ubicacion_uuid', ubicacionUuid)
    return pedir<KardexFilaCable[]>('GET', `/api/inventario/kardex?${params.toString()}`)
      .then((datos) => {
        setFilas(datos)
      })
      .catch((error: unknown) => {
        setFilas([])
        if (error instanceof SinConexion) setSinRed(true)
      })
      .finally(() => {
        setCargando(false)
      })
  }, [dia, ubicacionUuid])

  useEffect(() => {
    void cargarMovimientos()
  }, [cargarMovimientos])

  const filtro = busqueda.trim().toLowerCase()
  const visibles = filas.filter((f) => {
    if (!filtro) return true
    return (
      f.producto_nombre.toLowerCase().includes(filtro) ||
      (f.producto_codigo_barras ?? '').toLowerCase().includes(filtro) ||
      (f.usuario ?? '').toLowerCase().includes(filtro) ||
      (f.ubicacion_corto ?? '').toLowerCase().includes(filtro) ||
      (f.ubicacion_nombre ?? '').toLowerCase().includes(filtro)
    )
  })

  return (
    <div className={estilos.bloque} data-ai-id="inventario.kardex">
      <Tarjeta aiId="inventario.kardex-filtros" className={estilos.tarjeta}>
        <TituloSeccion>Kardex diario</TituloSeccion>
        <Nota>Todo lo que entró y salió de tus productos en el día elegido.</Nota>
        <div className={estilos.filaCampos}>
          <Campo
            id="kardex-dia"
            aiId="inventario.kardex-dia"
            etiqueta="Fecha"
            type="date"
            valor={dia}
            alCambiar={setDia}
          />
          <div className={estilos.filaBuscar}>
            <Campo
              id="kardex-buscar"
              aiId="inventario.kardex-buscar"
              etiqueta="Filtrar producto, stand u operario"
              valor={busqueda}
              alCambiar={setBusqueda}
            />
            <EscanearCodigo
              aiId="inventario.kardex-escanear"
              etiqueta="Escanear código de producto o stand"
              tipoEsperado="cualquiera"
              alEncontrar={setBusqueda}
            />
          </div>
        </div>
        {ubicaciones.length > 1 && (
          <div className={estilos.opciones}>
            <Boton
              aiId="inventario.kardex-todos"
              variante="secundario"
              presionado={ubicacionUuid === ''}
              onClick={() => setUbicacionUuid('')}
            >
              Todos los lugares
            </Boton>
            {ubicaciones.map((u) => (
              <Boton
                key={u.uuid}
                aiId={`inventario.kardex-lugar-${u.corto}`}
                variante="secundario"
                presionado={ubicacionUuid === u.uuid}
                onClick={() => setUbicacionUuid(u.uuid)}
              >
                {`${u.corto} · ${u.nombre}`}
              </Boton>
            ))}
          </div>
        )}
      </Tarjeta>

      {sinRed && (
        <div className={estilos.guardado}>
          <Aviso tipo="info" aiId="inventario.kardex-sin-red">
            El kardex histórico necesita conexión con el servidor.
          </Aviso>
          <Boton
            aiId="inventario.kardex-reintentar"
            variante="secundario"
            onClick={() => void cargarMovimientos()}
          >
            Volver a intentar
          </Boton>
        </div>
      )}
      {cargando && <Nota>Cargando movimientos del día…</Nota>}
      {!cargando && !sinRed && visibles.length === 0 && (
        <div className={estilos.guardado}>
          <Nota>
            {filas.length > 0 && (busqueda || ubicacionUuid)
              ? 'Ningún movimiento coincide con ese filtro.'
              : 'No hay movimientos registrados para esa fecha.'}
          </Nota>
          {filas.length > 0 && (busqueda || ubicacionUuid) && (
            <Boton
              aiId="inventario.kardex-limpiar"
              variante="secundario"
              onClick={() => {
                setBusqueda('')
                setUbicacionUuid('')
              }}
            >
              Ver todos los del día
            </Boton>
          )}
        </div>
      )}

      {visibles.map((fila) => {
        const signo = fila.tipo === 'entrada' ? '+' : '−'
        const cantidad = formatearCantidad(Math.abs(aMilesimas(fila.delta)), fila.unidad)
        const causaTexto = fila.causa ? NOMBRE_CAUSA[fila.causa] : null
        return (
          <Tarjeta key={fila.id} aiId={`inventario.kardex-fila-${fila.id}`} className={estilos.tarjeta}>
            <div className={estilos.fila}>
              <div>
                <div className={estilos.nombre}>{fila.producto_nombre}</div>
                <Nota>
                  {`${fechaCorta(fila.fecha)} · ${fila.hora}`}
                  {fila.ubicacion_corto ? ` · ${fila.ubicacion_corto} (${fila.ubicacion_nombre})` : ''}
                  {fila.puesto_nombre && fila.puesto_nombre !== fila.ubicacion_nombre
                    ? ` · ${fila.puesto_nombre}`
                    : ''}
                  {fila.usuario ? ` · Operario: ${fila.usuario}` : ''}
                </Nota>
              </div>
              <span className={fila.tipo === 'entrada' ? estilos.positivo : estilos.negativo}>
                {`${signo}${cantidad}`}
              </span>
            </div>
            <Nota>
              {MOTIVOS_KARDEX[fila.motivo]}
              {causaTexto ? ` · ${causaTexto}` : ''}
              {fila.vence_el ? ` · Vence ${fechaCorta(fila.vence_el)}` : ''}
              {fila.producto_codigo_barras ? ` · Cód: ${fila.producto_codigo_barras}` : ''}
              {fila.nota ? ` · ${fila.nota}` : ''}
            </Nota>
          </Tarjeta>
        )
      })}
    </div>
  )
}
