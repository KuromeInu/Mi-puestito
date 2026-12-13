import { useCallback, useEffect, useState } from 'react'
import { ErrorApi, SinConexion, pedir } from '../../api/cliente'
import { aCentimos } from '../../api/contrato'
import { Boton, Monto, Nota } from '../../ui/componentes'
import estilos from './Fiados.module.css'

/**
 * «Ver qué llevó»: la cuenta de un cliente, del movimiento más reciente al más antiguo
 * (cada venta al fiado con lo que llevó y cada abono), con el saldo después de cada uno.
 *
 * Contrato acordado con el arquitecto (Orden 15.4), lo implementa el backend de Ventas:
 * GET /api/ventas/clientes/{uuid}/cuenta?limite&desde. Cuando el esquema llegue a
 * openapi.json, estos tipos pasan a api/contrato.ts con su lista de campos.
 */

interface ItemCuentaCable {
  nombre_producto: string
  cantidad: string | null
  monto: string
}

export interface MovimientoCuentaCable {
  tipo: 'fiado' | 'abono'
  /** ISO 8601 con zona */
  fecha: string
  monto: string
  items?: ItemCuentaCable[] | null
  saldo_despues: string
}

export const POR_PAGINA = 20

const formatoFecha = new Intl.DateTimeFormat('es-PE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/Lima',
})

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'listo'; movimientos: MovimientoCuentaCable[]; hayMas: boolean }
  | { tipo: 'sin-red' }
  | { tipo: 'todavia-no' }

export function CuentaCliente({ uuid, nombre, aiId }: { uuid: string; nombre: string; aiId: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })

  const traer = useCallback(
    async (desde: number, antes: MovimientoCuentaCable[]) => {
      try {
        const pagina = await pedir<MovimientoCuentaCable[]>(
          'GET',
          `/api/ventas/clientes/${uuid}/cuenta?limite=${POR_PAGINA}&desde=${desde}`,
        )
        setEstado({ tipo: 'listo', movimientos: [...antes, ...pagina], hayMas: pagina.length === POR_PAGINA })
      } catch (fallo) {
        if (fallo instanceof SinConexion) return setEstado({ tipo: 'sin-red' })
        if (fallo instanceof ErrorApi && fallo.estado === 404) return setEstado({ tipo: 'todavia-no' })
        throw fallo
      }
    },
    [uuid],
  )

  useEffect(() => {
    void traer(0, [])
  }, [traer])

  return (
    <section className={estilos.cuenta} data-ai-id={aiId} aria-label={`Lo que llevó ${nombre}`}>
      {estado.tipo === 'cargando' && <Nota>Buscando lo que llevó…</Nota>}
      {estado.tipo === 'sin-red' && <Nota>Sin conexión: lo que llevó se ve cuando vuelva la red.</Nota>}
      {estado.tipo === 'todavia-no' && <Nota>Este programa todavía no puede mostrar lo que llevó.</Nota>}
      {estado.tipo === 'listo' && estado.movimientos.length === 0 && (
        <Nota>{`${nombre} todavía no tiene fiados ni pagos anotados.`}</Nota>
      )}
      {estado.tipo === 'listo' && estado.movimientos.length > 0 && (
        <>
          <ol className={estilos.movimientos}>
            {estado.movimientos.map((movimiento, indice) => {
              const saldo = aCentimos(movimiento.saldo_despues)
              return (
                <li key={`${movimiento.fecha}-${indice}`} className={estilos.movimiento}>
                  <div className={estilos.fila}>
                    <strong>{movimiento.tipo === 'fiado' ? 'Llevó fiado' : 'Pagó'}</strong>
                    <Monto
                      centimos={aCentimos(movimiento.monto)}
                      tono={movimiento.tipo === 'fiado' ? 'deuda' : 'ingreso'}
                    />
                  </div>
                  <Nota>{formatoFecha.format(new Date(movimiento.fecha))}</Nota>
                  {movimiento.items && movimiento.items.length > 0 && (
                    <ul className={estilos.items}>
                      {movimiento.items.map((item, i) => (
                        <li key={`${item.nombre_producto}-${i}`}>
                          {`${item.cantidad ? `${item.cantidad} de ` : ''}${item.nombre_producto} · `}
                          <Monto centimos={aCentimos(item.monto)} />
                        </li>
                      ))}
                    </ul>
                  )}
                  <Nota>
                    {saldo > 0 ? (
                      <>
                        Después debía <Monto centimos={saldo} tono="deuda" />
                      </>
                    ) : saldo < 0 ? (
                      <>
                        Después tenía <Monto centimos={-saldo} tono="ingreso" /> a favor
                      </>
                    ) : (
                      'Después quedó sin deuda'
                    )}
                  </Nota>
                </li>
              )
            })}
          </ol>
          {estado.hayMas && (
            <Boton
              aiId={`${aiId}.ver-mas`}
              variante="discreto"
              onClick={() => void traer(estado.movimientos.length, estado.movimientos)}
            >
              Ver más antiguos
            </Boton>
          )}
        </>
      )}
    </section>
  )
}
