import { useEffect, useState, type FormEvent } from 'react'
import { pedir } from '../../api/cliente'
import type { ProductoCable, UbicacionCable } from '../../api/contrato'
import { Aviso, Boton, Campo, Nota, Tarjeta, TituloSeccion } from '../../ui/componentes'
import { EscanearCodigo } from '../perifericos/EscanearCodigo'
import { aCantidad, formatearCantidad, leerCantidadEscrita, useInventario } from './almacen'
import estilos from './Inventario.module.css'

/**
 * Guía paso a paso para inventariar un producto en un stand o puesto concreto:
 * 1) Escanear el QR del stand (MP-UB-…) o elegirlo tocando (diferenciando P1 vs P2).
 * 2) Si el producto tiene código de barras por unidad, escanear cada unidad (+1 automático);
 *    si no tiene código o se mide a granel, validar ingresando la cantidad.
 * 3) Indicar opcionalmente la fecha de caducidad propia de ese lote.
 */
export function InventariarEnStand({
  producto,
  alTerminar,
}: {
  producto: ProductoCable
  alTerminar: () => void
}) {
  const ingreso = useInventario((estado) => estado.ingreso)
  const [lugares, setLugares] = useState<UbicacionCable[]>([])
  const [ubicacionUuid, setUbicacionUuid] = useState<string>('')
  const [cantidadTexto, setCantidadTexto] = useState('')
  const [escaneados, setEscaneados] = useState(0)
  const [venceEl, setVenceEl] = useState('')
  const [nota, setNota] = useState('')
  const [avisoCodigo, setAvisoCodigo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)

  useEffect(() => {
    pedir<UbicacionCable[]>('GET', '/api/inventario/ubicaciones')
      .then((lista) => {
        const activos = lista.filter((u) => u.activa)
        setLugares(activos)
        if (activos.length === 1) setUbicacionUuid(activos[0].uuid)
      })
      .catch(() => setLugares([]))
  }, [])

  const nombreLugar = (lugar: UbicacionCable): string => {
    if (lugar.nivel === 'puesto') return `${lugar.corto} · ${lugar.nombre}`
    const padre = lugares.find((u) => u.uuid === lugar.puesto_uuid)
    return padre ? `${lugar.corto} · ${lugar.nombre} (${padre.nombre})` : `${lugar.corto} · ${lugar.nombre}`
  }

  const escanearStand = (codigo: string) => {
    setError(null)
    const limpio = codigo.trim().toUpperCase()
    const hallado = lugares.find((u) => u.codigo.toUpperCase() === limpio || u.corto.toUpperCase() === limpio)
    if (!hallado) {
      setError(`El código «${codigo}» no corresponde a ningún stand o puesto activo.`)
      return
    }
    setUbicacionUuid(hallado.uuid)
  }

  const escanearUnidad = (codigo: string) => {
    setError(null)
    const limpio = codigo.trim()
    if (!producto.codigo_barras) return
    if (limpio !== producto.codigo_barras.trim()) {
      setAvisoCodigo(`El código leído (${limpio}) no coincide con «${producto.nombre}».`)
      return
    }
    setAvisoCodigo(null)
    const base = leerCantidadEscrita(cantidadTexto) ?? 0
    const nuevo = base + 1000
    setCantidadTexto(aCantidad(nuevo))
    setEscaneados((n) => n + 1)
  }

  const guardar = (evento: FormEvent) => {
    evento.preventDefault()
    setError(null)
    if (lugares.length > 0 && !ubicacionUuid) {
      return setError('Escanea o elige primero el stand donde vas a ubicar este lote.')
    }
    const milesimas = leerCantidadEscrita(cantidadTexto)
    if (!milesimas) return setError('Escribe o escanea cuántas unidades entran a este stand.')
    void ingreso(
      producto.uuid,
      milesimas,
      'stock_inicial',
      ubicacionUuid || null,
      nota.trim() || 'Inventariado en stand',
      venceEl || null,
    )
    setHecho(`Inventariado: ${formatearCantidad(milesimas, producto.unidad)} de ${producto.nombre}.`)
    alTerminar()
  }

  const usaEscanerPorUnidad = Boolean(producto.codigo_barras) && producto.unidad === 'unidad'
  const unidadMedida = producto.unidad

  return (
    <Tarjeta aiId="inventario.inventariar-tarjeta" className={estilos.tarjeta}>
      <form className={estilos.formulario} onSubmit={guardar} data-ai-id="inventario.inventariar-form">
        <TituloSeccion>{`Inventariar: ${producto.nombre}`}</TituloSeccion>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {avisoCodigo && <Aviso tipo="pendiente">{avisoCodigo}</Aviso>}
        {hecho && <Aviso tipo="exito">{hecho}</Aviso>}

        <div className={estilos.bloque} data-ai-id="inventario.inv-ubicacion">
          <div className={estilos.fila}>
            <span className={estilos.pregunta}>1. Stand o puesto</span>
            <EscanearCodigo
              aiId="inventario.inv-escanear-stand"
              etiqueta="Escanear QR del stand"
              alEncontrar={escanearStand}
            />
          </div>
          {lugares.length === 0 ? (
            <Nota>Se guardará en el puesto principal al sincronizar.</Nota>
          ) : (
            <div className={estilos.opciones}>
              {lugares.map((lugar) => (
                <Boton
                  key={lugar.uuid}
                  aiId={`inventario.inv-lugar-${lugar.corto}`}
                  variante="secundario"
                  presionado={ubicacionUuid === lugar.uuid}
                  onClick={() => setUbicacionUuid(lugar.uuid)}
                >
                  {nombreLugar(lugar)}
                </Boton>
              ))}
            </div>
          )}
        </div>

        <div className={estilos.bloque} data-ai-id="inventario.inv-conteo">
          <span className={estilos.pregunta}>2. Cantidad en este stand</span>
          {usaEscanerPorUnidad ? (
            <div className={estilos.acciones}>
              <Nota>{`Código del producto: ${producto.codigo_barras}. Escanea cada unidad para sumar:`}</Nota>
              <EscanearCodigo
                aiId="inventario.inv-escanear-unidad"
                etiqueta="Escanear unidad del producto"
                mantenerAbierto
                resumenContinuo={`Escaneados ahora: ${escaneados} ${escaneados === 1 ? 'unidad' : 'unidades'}`}
                alEncontrar={escanearUnidad}
              />
            </div>
          ) : (
            <Nota>
              {producto.codigo_barras
                ? 'Producto a granel: escribe la cantidad medida que ingresa a este stand.'
                : 'Este producto no tiene código de barras: valida e ingresa la cantidad manualmente.'}
            </Nota>
          )}
          <div className={estilos.filaCampos}>
            <Campo
              id="inv-cantidad"
              aiId="inventario.inv-cantidad"
              etiqueta={`Cantidad (${unidadMedida})`}
              ayuda={usaEscanerPorUnidad ? 'También puedes ajustarla a mano' : 'Requerido'}
              valor={cantidadTexto}
              alCambiar={setCantidadTexto}
              inputMode="decimal"
            />
            <Campo
              id="inv-vence"
              aiId="inventario.inv-vence"
              etiqueta="Fecha de caducidad de este lote"
              ayuda="Opcional: cada lote puede tener su propia fecha"
              type="date"
              valor={venceEl}
              alCambiar={setVenceEl}
            />
          </div>
          <Campo
            id="inv-nota"
            aiId="inventario.inv-nota"
            etiqueta="Nota"
            ayuda="Opcional: lote o detalle"
            valor={nota}
            alCambiar={setNota}
            maxLength={200}
          />
        </div>

        <div className={estilos.acciones}>
          <Boton aiId="inventario.inv-guardar" tipo="submit">
            Guardar inventariado
          </Boton>
          <Boton aiId="inventario.inv-cancelar" variante="discreto" onClick={alTerminar}>
            Cancelar
          </Boton>
        </div>
      </form>
    </Tarjeta>
  )
}
