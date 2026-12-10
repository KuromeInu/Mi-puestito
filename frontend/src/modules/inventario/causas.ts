import type { CausaSalida } from '../../api/contrato'

/** Por qué salió sin venderse (D-64). "Pérdida" le llega solo al dueño */
export const CAUSAS_SALIDA: { clave: CausaSalida; nombre: string }[] = [
  { clave: 'vencido', nombre: 'Se venció' },
  { clave: 'danado', nombre: 'Se dañó o se rompió' },
  { clave: 'regalado', nombre: 'Se regaló o se yapó' },
  { clave: 'consumo_casa', nombre: 'Para la casa' },
  { clave: 'perdida', nombre: 'Se perdió o faltó' },
  { clave: 'otro', nombre: 'Otro motivo' },
]

export const NOMBRE_CAUSA: Record<string, string> = {
  ...Object.fromEntries(CAUSAS_SALIDA.map((c) => [c.clave, c.nombre])),
  bonificacion: 'Bonificación del proveedor',
  devolucion_cliente: 'Devolución de un cliente',
  stock_inicial: 'Lo que ya había',
}
