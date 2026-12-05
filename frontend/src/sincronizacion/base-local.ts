import Dexie, { type Table } from 'dexie'
import type {
  AnalisisCable,
  CajaDelDiaCable,
  ClienteCable,
  GastoCable,
  OrdenCompraCable,
  ProductoCable,
  ProveedorCable,
  ResumenDashboardCable,
  VentaCable,
} from '../api/contrato'
import type { MetodoHttp } from '../api/cliente'
import type { MensajeAsistente } from '../stores/conversacion'

/**
 * Base local del dispositivo (IndexedDB vía Dexie, AGENTS.md).
 *
 * Una base POR PROYECTO, igual que en el servidor: lo practicado en demo
 * nunca se mezcla con el negocio real, ni siquiera en la tablet.
 */

export interface Operacion {
  id?: number
  /** Hora del dispositivo al hacerla (el servidor la respeta si es razonable) */
  creadaEn: string
  metodo: Exclude<MetodoHttp, 'GET'>
  ruta: string
  cuerpo?: Record<string, unknown>
  /** Qué fue, en palabras del operador: "Cobrar Orden 2" */
  descripcion: string
  estado: 'pendiente' | 'rechazada'
  intentos: number
  /** Motivo del rechazo, tal como lo dijo el servidor */
  error?: string
}

export class BaseLocal extends Dexie {
  operaciones!: Table<Operacion, number>
  ventasAbiertas!: Table<VentaCable, string>
  clientes!: Table<ClienteCable, string>
  instantaneas!: Table<{ clave: string; resumen: ResumenDashboardCable; guardadaEn: string }, string>
  ordenesCompra!: Table<OrdenCompraCable, string>
  proveedores!: Table<ProveedorCable, string>
  productos!: Table<ProductoCable, string>
  /** La caja de cada día tal como la dio el servidor (o la apertura hecha sin red) */
  cajas!: Table<CajaDelDiaCable, string>
  /** Gastos anotados, con el día peruano en que se hicieron, para verlos sin red */
  gastos!: Table<GastoCable & { dia: string }, string>
  /** El último análisis de cada período, para verlo sin red (Fase 7) */
  analisis!: Table<{ periodo: string; datos: AnalisisCable; guardadoEn: string }, string>
  /** La conversación con el Asistente, para que no se pierda al recargar (D-26). Una fila. */
  conversacion!: Table<{ clave: string; mensajes: MensajeAsistente[]; guardadaEn: string }, string>

  constructor(proyecto: string) {
    super(`mi-puestito-${proyecto}`)
    this.version(1).stores({
      operaciones: '++id, estado',
      ventasAbiertas: 'uuid',
      clientes: 'uuid, nombre',
      instantaneas: 'clave',
    })
    this.version(2).stores({
      ordenesCompra: 'uuid, estado',
      proveedores: 'uuid, nombre',
    })
    this.version(3).stores({ productos: 'uuid, nombre' })
    this.version(4).stores({ cajas: 'dia', gastos: 'uuid, dia' })
    this.version(5).stores({ analisis: 'periodo' })
    this.version(6).stores({ conversacion: 'clave' })
  }
}

const bases = new Map<string, BaseLocal>()

export function baseDe(proyecto: string): BaseLocal {
  let base = bases.get(proyecto)
  if (!base) {
    base = new BaseLocal(proyecto)
    bases.set(proyecto, base)
  }
  return base
}

/** Solo para tests: olvida las conexiones abiertas. */
export function cerrarBases(): void {
  for (const base of bases.values()) base.close()
  bases.clear()
}
