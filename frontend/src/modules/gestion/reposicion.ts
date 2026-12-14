import type { ProductoCable, UbicacionCable } from '../../api/contrato'
import { aMilesimas } from '../inventario/almacen'
import { nombreDeLugar } from './almacen'

export interface OrigenDisponible {
  ubicacionUuid: string
  corto: string
  nombre: string
  etiqueta: string
  disponibleMilesimas: number
  venceMasProximo: string | null
}

export interface SugerenciaReposicion {
  producto: ProductoCable
  destinoPuesto: UbicacionCable
  stockEnVentaMilesimas: number
  minimoMilesimas: number | null
  sinStockEnVenta: boolean
  origenes: OrigenDisponible[]
  sugeridoOrigen: OrigenDisponible
  cantidadSugeridaMilesimas: number
}

/** Cantidad sugerida para reponer un origen concreto sin exceder lo disponible ahí. */
export function cantidadSugeridaParaOrigen(
  minimoMilesimas: number | null,
  stockEnVentaMilesimas: number,
  disponibleMilesimas: number,
): number {
  if (minimoMilesimas !== null && minimoMilesimas > 0) {
    const faltante =
      stockEnVentaMilesimas < minimoMilesimas ? minimoMilesimas - stockEnVentaMilesimas : minimoMilesimas
    return Math.min(Math.max(faltante, 1000), disponibleMilesimas)
  }
  return disponibleMilesimas
}

function compararOrigenesFEFO(a: OrigenDisponible, b: OrigenDisponible): number {
  if (a.venceMasProximo && b.venceMasProximo && a.venceMasProximo !== b.venceMasProximo) {
    return a.venceMasProximo.localeCompare(b.venceMasProximo)
  }
  if (a.venceMasProximo && !b.venceMasProximo) return -1
  if (!a.venceMasProximo && b.venceMasProximo) return 1
  return b.disponibleMilesimas - a.disponibleMilesimas
}

/**
 * Calcula qué productos están agotados o en mínimo en un puesto de ventas (`vende: true`)
 * mientras tienen stock disponible en otro puesto o estante para trasladar.
 */
export function calcularReposicionesVenta(
  productos: ProductoCable[],
  ubicaciones: UbicacionCable[],
): SugerenciaReposicion[] {
  const activas = ubicaciones.filter((u) => u.activa)
  const puestosVenta = activas.filter((u) => u.nivel === 'puesto' && u.vende)
  if (puestosVenta.length === 0 || activas.length < 2) return []

  const porUuid = new Map(activas.map((u) => [u.uuid, u]))
  const sugerencias: SugerenciaReposicion[] = []

  for (const producto of productos) {
    const minimoMilesimas = producto.stock_minimo !== null ? aMilesimas(producto.stock_minimo) : null

    for (const destinoPuesto of puestosVenta) {
      const enVenta = producto.stock_por_puesto.find((s) => s.puesto_uuid === destinoPuesto.uuid)
      const stockEnVentaMilesimas = enVenta ? aMilesimas(enVenta.stock) : 0
      const necesitaPorMinimo =
        minimoMilesimas !== null && minimoMilesimas > 0
          ? stockEnVentaMilesimas <= minimoMilesimas
          : stockEnVentaMilesimas <= 0
      if (!necesitaPorMinimo) continue

      // Agrupa lotes activos fuera del puesto de ventas destino preservando posición exacta
      const porUbicacion = new Map<string, OrigenDisponible>()
      for (const lote of producto.lotes) {
        const cantidad = aMilesimas(lote.cantidad)
        if (cantidad <= 0) continue
        const lugar = porUuid.get(lote.ubicacion_uuid)
        if (!lugar || lugar.puesto_uuid === destinoPuesto.uuid) continue
        const previo = porUbicacion.get(lugar.uuid)
        const venceLote = lote.vence_el ?? null
        if (!previo) {
          porUbicacion.set(lugar.uuid, {
            ubicacionUuid: lugar.uuid,
            corto: lugar.corto,
            nombre: lugar.nombre,
            etiqueta: nombreDeLugar(lugar, ubicaciones),
            disponibleMilesimas: cantidad,
            venceMasProximo: venceLote,
          })
        } else {
          previo.disponibleMilesimas += cantidad
          if (venceLote && (!previo.venceMasProximo || venceLote < previo.venceMasProximo)) {
            previo.venceMasProximo = venceLote
          }
        }
      }

      // Respaldo cuando el caché local solo tiene stock agregado por puesto sin detalle de lotes
      if (porUbicacion.size === 0) {
        for (const stockPuesto of producto.stock_por_puesto) {
          if (stockPuesto.puesto_uuid === destinoPuesto.uuid) continue
          const disponible = aMilesimas(stockPuesto.stock)
          if (disponible <= 0) continue
          const lugar = porUuid.get(stockPuesto.puesto_uuid)
          if (!lugar) continue
          porUbicacion.set(lugar.uuid, {
            ubicacionUuid: lugar.uuid,
            corto: lugar.corto,
            nombre: lugar.nombre,
            etiqueta: nombreDeLugar(lugar, ubicaciones),
            disponibleMilesimas: disponible,
            venceMasProximo: null,
          })
        }
      }

      if (porUbicacion.size === 0) continue
      const origenes = [...porUbicacion.values()].sort(compararOrigenesFEFO)
      const sugeridoOrigen = origenes[0]
      const sinStockEnVenta = stockEnVentaMilesimas <= 0
      sugerencias.push({
        producto,
        destinoPuesto,
        stockEnVentaMilesimas,
        minimoMilesimas,
        sinStockEnVenta,
        origenes,
        sugeridoOrigen,
        cantidadSugeridaMilesimas: cantidadSugeridaParaOrigen(
          minimoMilesimas,
          stockEnVentaMilesimas,
          sugeridoOrigen.disponibleMilesimas,
        ),
      })
    }
  }

  return sugerencias.sort((a, b) => {
    if (a.sinStockEnVenta !== b.sinStockEnVenta) return a.sinStockEnVenta ? -1 : 1
    const ratioA =
      a.stockEnVentaMilesimas / (a.minimoMilesimas && a.minimoMilesimas > 0 ? a.minimoMilesimas : 1000)
    const ratioB =
      b.stockEnVentaMilesimas / (b.minimoMilesimas && b.minimoMilesimas > 0 ? b.minimoMilesimas : 1000)
    if (ratioA !== ratioB) return ratioA - ratioB
    return a.producto.nombre.localeCompare(b.producto.nombre)
  })
}
