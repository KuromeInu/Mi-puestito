import { create } from 'zustand'
import { SinConexion, pedir } from '../../api/cliente'
import type { CausaIngreso, CausaSalida, ProductoCable, Unidad } from '../../api/contrato'
import { baseDe } from '../../sincronizacion/base-local'
import { alAplicarOperacion, encolar, useSincronizacion } from '../../sincronizacion/cola'
import { usePuesto } from '../../stores/puesto'

/**
 * Estado del módulo Inventario, offline-first como Ventas y Compras (ADR-032). El stock
 * que manda es el del servidor (Σ movimientos, ADR-031); aquí solo se refleja al instante
 * lo que el operador acaba de hacer, mientras la cola lo entrega.
 */

const PATRON_CANTIDAD = /^(-)?(\d+)(?:\.(\d{1,3}))?$/

/** "5.250" → 5250 milésimas. Cantidades exactas, igual que el dinero en céntimos. */
export function aMilesimas(texto: string): number {
  const partes = PATRON_CANTIDAD.exec(texto.trim())
  if (!partes) throw new Error(`Cantidad inválida desde el servidor: "${texto}"`)
  const [, signo, enteros, decimales = ''] = partes
  const valor = Number(enteros) * 1000 + Number(decimales.padEnd(3, '0'))
  return signo ? -valor : valor
}

/** 5250 → "5.25", para enviar al servidor. */
export function aCantidad(milesimas: number): string {
  const signo = milesimas < 0 ? '-' : ''
  const absoluto = Math.abs(milesimas)
  const decimales = String(absoluto % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '')
  return `${signo}${Math.floor(absoluto / 1000)}${decimales ? `.${decimales}` : ''}`
}

const UNIDAD_CANTIDAD = '(?:kilos?|kg|k|litros?|lt|l|unidades?|und|u)'
const PATRON_MEDIO = new RegExp(`^medio(?:\\s+${UNIDAD_CANTIDAD})?$`)
const PATRON_CUARTO = new RegExp(`^(?:un\\s+)?cuarto(?:\\s+(?:de\\s+)?${UNIDAD_CANTIDAD})?$`)
const PATRON_TRES_CUARTOS = new RegExp(`^tres\\s+cuartos(?:\\s+(?:de\\s+)?${UNIDAD_CANTIDAD})?$`)
const PATRON_Y_MEDIO = new RegExp(
  `^(?:(?<entero>\\d+|un|una|uno)(?:\\s+${UNIDAD_CANTIDAD})?|${UNIDAD_CANTIDAD})\\s+y\\s+medio$`,
)
const PATRON_FRACCION = new RegExp(
  `^(?:(?<entero>\\d+)\\s+)?(?<num>\\d+)\\s*/\\s*(?<den>\\d+)(?:\\s+${UNIDAD_CANTIDAD})?$`,
)
const PATRON_CON_UNIDAD = new RegExp(`^(\\d+(?:\\s*[.,]\\s*\\d+)?)\\s*${UNIDAD_CANTIDAD}$`)
const FRACCIONES_EXACTAS: Record<string, number> = {
  '1/2': 500,
  '1/4': 250,
  '3/4': 750,
}

/**
 * Lo que escribe o dicta el operador ("2", "1,5", "0.250", "medio", "medio kilo",
 * "un cuarto", "1/2") → milésimas enteras, o null si no es una cantidad válida.
 * Única frontera de las cantidades ingresadas por la persona.
 */
export function leerCantidadEscrita(texto: string): number | null {
  const limpio = texto.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!limpio) return null

  if (PATRON_MEDIO.test(limpio)) return 500
  if (PATRON_CUARTO.test(limpio)) return 250
  if (PATRON_TRES_CUARTOS.test(limpio)) return 750

  const yMedio = PATRON_Y_MEDIO.exec(limpio)
  if (yMedio) {
    const entero = yMedio.groups?.entero
    const base = !entero || entero === 'un' || entero === 'una' || entero === 'uno' ? 1 : Number(entero)
    return base * 1000 + 500
  }

  const fraccion = PATRON_FRACCION.exec(limpio)
  if (fraccion?.groups) {
    const base = FRACCIONES_EXACTAS[`${fraccion.groups.num}/${fraccion.groups.den}`]
    if (base === undefined) return null
    const entero = fraccion.groups.entero ? Number(fraccion.groups.entero) * 1000 : 0
    return entero + base
  }

  const sinUnidad = limpio.replace(PATRON_CON_UNIDAD, '$1').replace(/\s*([.,])\s*/g, '.')
  if (!/^\d+(\.\d{1,3})?$/.test(sinUnidad)) return null
  return aMilesimas(sinUnidad)
}

const NOMBRE_UNIDAD: Record<Unidad, [string, string]> = {
  unidad: ['unidad', 'unidades'],
  kg: ['kg', 'kg'],
  litro: ['litro', 'litros'],
}

/** 5250, "kg" → "5.25 kg". La coma o el punto los pone el operador; aquí se muestra con punto. */
export function formatearCantidad(milesimas: number, unidad: Unidad): string {
  const [singular, plural] = NOMBRE_UNIDAD[unidad]
  return `${aCantidad(milesimas)} ${milesimas === 1000 ? singular : plural}`
}

/**
 * Monto de una venta por cantidad: precio (céntimos por unidad, kg o litro) × milésimas.
 * Redondea al céntimo, como el vendedor lo cobraría. Solo sugiere: el operador puede cambiarlo.
 */
export function montoPorCantidad(precioCentimos: number, milesimas: number): number {
  return Math.round((precioCentimos * milesimas) / 1000)
}

/** Igual que `_con_estado` del backend: la pantalla lo dice con palabras al instante. */
/** Con cuánta anticipación se avisa que algo vence: igual que DIAS_AVISO_VENCE del backend (D-22) */
export const DIAS_AVISO_VENCE = 7

function diaDeLima(desdeHoy = 0): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(
    new Date(Date.now() + desdeHoy * 86_400_000),
  )
}

export function conEstado(producto: ProductoCable): ProductoCable {
  const stock = aMilesimas(producto.stock_actual)
  const minimo = producto.stock_minimo === null ? null : aMilesimas(producto.stock_minimo)
  // Fechas "AAAA-MM-DD": se comparan como texto, igual que el día peruano del servidor
  const vence = producto.vence_el
  const queda = stock > 0
  return {
    ...producto,
    bajo_minimo: minimo !== null && stock <= minimo,
    descuadre: stock < 0,
    vencido: queda && vence !== null && vence < diaDeLima(),
    vence_pronto: queda && vence !== null && vence <= diaDeLima(DIAS_AVISO_VENCE),
  }
}

/**
 * Cuánto hay de un producto en un puesto (milésimas). Sin puesto elegido, o si el
 * negocio tiene un solo puesto, es el total: lo mismo que antes de los puestos.
 */
export function stockEnPuesto(producto: ProductoCable, puestoUuid: string | null | undefined): number {
  const puestos = producto.stock_por_puesto ?? []
  if (!puestoUuid || puestos.length === 0) return aMilesimas(producto.stock_actual)
  const enEse = puestos.find((s) => s.puesto_uuid === puestoUuid)
  if (puestos.length === 1 && !enEse) return 0
  return enEse ? aMilesimas(enEse.stock) : 0
}

let dejarDeEscuchar: (() => void) | null = null

interface EstadoInventario {
  proyecto: string | null
  productos: ProductoCable[]
  /** true cuando lo mostrado viene del dispositivo y no del servidor */
  desdeDispositivo: boolean

  iniciar: (proyecto: string) => Promise<void>
  cargar: () => Promise<void>
  crear: (datos: {
    nombre: string
    unidad: Unidad
    precioVenta?: string
    stockInicial?: number
    stockMinimo?: number
    tieneVencimiento: boolean
    /** Lo que "escribe" un lector de códigos (D-22) */
    codigoBarras?: string
    foto?: string | null
    venceEl?: string | null
  }) => Promise<string>
  /** `venceEl: null` borra la fecha; sin `venceEl` no se toca (D-22) */
  editar: (
    uuid: string,
    cambios: {
      precioVenta?: string
      stockMinimo?: number
      venceEl?: string | null
      foto?: string | null
      codigoBarras?: string | null
    },
  ) => Promise<void>
  /** Conteo en un puesto (por defecto, el de este dispositivo): el servidor calcula la diferencia */
  contar: (uuid: string, contado: number, ubicacionUuid?: string | null) => Promise<void>
  /** Salida sin venta (D-64), con su causa y dónde ocurrió */
  merma: (
    uuid: string,
    cantidad: number,
    nota?: string,
    causa?: CausaSalida,
    ubicacionUuid?: string | null,
    venceEl?: string | null,
  ) => Promise<void>
  /** Entrada sin compra (D-63) */
  ingreso: (
    uuid: string,
    cantidad: number,
    causa: CausaIngreso,
    ubicacionUuid?: string | null,
    nota?: string,
    venceEl?: string | null,
  ) => Promise<void>
  /**
   * Refleja al instante lo que movió OTRO módulo (una venta). No encola nada: el
   * movimiento real lo hace el servidor por evento al recibir la venta (ADR-031).
   */
  ajustarLocal: (uuid: string, deltaMilesimas: number) => void
}

export const useInventario = create<EstadoInventario>()((set, get) => {
  async function persistir(productos: ProductoCable[]) {
    const { proyecto } = get()
    if (!proyecto) return
    const base = baseDe(proyecto)
    await base.transaction('rw', base.productos, async () => {
      await base.productos.clear()
      await base.productos.bulkPut(productos)
    })
  }

  function reemplazar(producto: ProductoCable) {
    const productos = get().productos
    const siguiente = (
      productos.some((p) => p.uuid === producto.uuid)
        ? productos.map((p) => (p.uuid === producto.uuid ? producto : p))
        : [...productos, producto]
    ).sort((a, b) => a.nombre.localeCompare(b.nombre))
    set({ productos: siguiente })
    void persistir(siguiente)
  }

  function cambiarLocal(uuid: string, cambio: (producto: ProductoCable) => ProductoCable) {
    const producto = get().productos.find((p) => p.uuid === uuid)
    if (producto) reemplazar(conEstado(cambio(producto)))
    return producto
  }

  async function enviar(
    metodo: 'POST' | 'PATCH',
    ruta: string,
    descripcion: string,
    cuerpo: Record<string, unknown>,
  ) {
    const { proyecto } = get()
    if (!proyecto) throw new Error('Sin proyecto activo')
    await encolar(proyecto, { metodo, ruta, descripcion, cuerpo })
  }

  return {
    proyecto: null,
    productos: [],
    desdeDispositivo: false,

    iniciar: async (proyecto) => {
      if (get().proyecto !== proyecto) {
        set({ proyecto, productos: [] })
        dejarDeEscuchar?.()
        dejarDeEscuchar = alAplicarOperacion(async (operacion, respuesta) => {
          if (!operacion.ruta.startsWith('/api/inventario/')) return
          // Un traslado cambia el stock de dos puestos y no responde productos: se releen
          if (operacion.ruta === '/api/inventario/traslados') return void get().cargar()
          // Ajuste responde {producto, diferencia}; lo demás, el producto. Un traslado
          // responde el traslado (no un producto): se reconoce porque no trae stock
          const datos = respuesta as { producto?: ProductoCable } & Partial<ProductoCable>
          const producto =
            datos?.producto ?? (datos && 'stock_actual' in datos ? (datos as ProductoCable) : undefined)
          if (!producto) return
          const pendientes = await baseDe(proyecto)
            .operaciones.where('estado')
            .equals('pendiente')
            .filter((op) => op.cuerpo?.producto_uuid === producto.uuid || op.ruta.includes(producto.uuid))
            .count()
          if (pendientes === 0) reemplazar(conEstado(producto))
        })
      }
      await get().cargar()
    },

    cargar: async () => {
      const { proyecto } = get()
      if (!proyecto) return
      const base = baseDe(proyecto)
      const desdeDispositivo = async () =>
        set({ productos: await base.productos.orderBy('nombre').toArray(), desdeDispositivo: true })
      // Con cambios sin enviar, lo del dispositivo es más nuevo que el servidor
      if (useSincronizacion.getState().pendientes > 0) return desdeDispositivo()
      try {
        const productos = await pedir<ProductoCable[]>('GET', '/api/inventario/productos?limite=500')
        set({ productos, desdeDispositivo: false })
        void persistir(productos)
      } catch (error) {
        if (!(error instanceof SinConexion)) throw error
        await desdeDispositivo()
      }
    },

    crear: async ({
      nombre,
      unidad,
      precioVenta,
      stockInicial,
      stockMinimo,
      tieneVencimiento,
      codigoBarras,
      foto,
      venceEl,
    }) => {
      const uuid = crypto.randomUUID()
      reemplazar(
        conEstado({
          uuid,
          nombre,
          unidad,
          precio_venta: precioVenta ?? null,
          stock_actual: aCantidad(stockInicial ?? 0),
          stock_minimo: stockMinimo === undefined ? null : aCantidad(stockMinimo),
          codigo_barras: codigoBarras ?? null,
          tiene_vencimiento: tieneVencimiento || Boolean(venceEl),
          foto: foto ?? null,
          costo_ultimo: null,
          vence_el: venceEl ?? null,
          bajo_minimo: false,
          descuadre: false,
          vence_pronto: false,
          vencido: false,
          stock_por_puesto: [],
          lotes: [],
        }),
      )
      await enviar('POST', '/api/inventario/productos', `Registrar ${nombre}`, {
        uuid,
        nombre,
        unidad,
        precio_venta: precioVenta ?? null,
        stock_inicial: stockInicial === undefined ? null : aCantidad(stockInicial),
        stock_minimo: stockMinimo === undefined ? null : aCantidad(stockMinimo),
        tiene_vencimiento: tieneVencimiento || Boolean(venceEl),
        codigo_barras: codigoBarras ?? null,
        foto: foto ?? null,
        vence_el: venceEl || null,
      })
      return uuid
    },

    editar: async (uuid, { precioVenta, stockMinimo, venceEl, foto, codigoBarras }) => {
      const producto = cambiarLocal(uuid, (p) => ({
        ...p,
        precio_venta: precioVenta ?? p.precio_venta,
        stock_minimo: stockMinimo === undefined ? p.stock_minimo : aCantidad(stockMinimo),
        vence_el: venceEl === undefined ? p.vence_el : venceEl,
        foto: foto === undefined ? p.foto : foto,
        codigo_barras: codigoBarras === undefined ? p.codigo_barras : codigoBarras,
      }))
      if (!producto) return
      const cuerpo: Record<string, unknown> = {}
      if (precioVenta !== undefined) cuerpo.precio_venta = precioVenta
      if (stockMinimo !== undefined) cuerpo.stock_minimo = aCantidad(stockMinimo)
      if (venceEl !== undefined) cuerpo.vence_el = venceEl
      if (foto !== undefined) cuerpo.foto = foto
      if (codigoBarras !== undefined) cuerpo.codigo_barras = codigoBarras
      await enviar(
        'PATCH',
        `/api/inventario/productos/${uuid}`,
        `Cambiar datos de ${producto.nombre}`,
        cuerpo,
      )
    },

    contar: async (uuid, contado, ubicacionUuid) => {
      // El servidor calcula la diferencia contra el stock de ESE puesto en ESE momento (ADR-031, ADR-060)
      const donde = ubicacionUuid ?? usePuesto.getState().puestoUuid
      const producto = cambiarLocal(uuid, (p) => {
        const enElPuesto = stockEnPuesto(p, donde)
        return { ...p, stock_actual: aCantidad(aMilesimas(p.stock_actual) - enElPuesto + contado) }
      })
      if (!producto) return
      await enviar('POST', '/api/inventario/ajustes', `Conteo de ${producto.nombre}`, {
        uuid: crypto.randomUUID(),
        producto_uuid: uuid,
        contado: aCantidad(contado),
        ubicacion_uuid: donde ?? null,
      })
    },

    merma: async (uuid, cantidad, nota, causa = 'otro', ubicacionUuid, venceEl) => {
      const producto = cambiarLocal(uuid, (p) => ({
        ...p,
        stock_actual: aCantidad(aMilesimas(p.stock_actual) - cantidad),
      }))
      if (!producto) return
      await enviar('POST', '/api/inventario/mermas', `Salida sin venta de ${producto.nombre}`, {
        uuid: crypto.randomUUID(),
        producto_uuid: uuid,
        cantidad: aCantidad(cantidad),
        causa,
        ubicacion_uuid: ubicacionUuid ?? usePuesto.getState().puestoUuid ?? null,
        nota: nota || null,
        vence_el: venceEl || null,
      })
    },

    ingreso: async (uuid, cantidad, causa, ubicacionUuid, nota, venceEl) => {
      const producto = cambiarLocal(uuid, (p) => ({
        ...p,
        stock_actual: aCantidad(aMilesimas(p.stock_actual) + cantidad),
        vence_el: venceEl && (!p.vence_el || venceEl < p.vence_el) ? venceEl : p.vence_el,
        tiene_vencimiento: p.tiene_vencimiento || Boolean(venceEl),
      }))
      if (!producto) return
      await enviar('POST', '/api/inventario/ingresos', `Ingreso de ${producto.nombre}`, {
        uuid: crypto.randomUUID(),
        producto_uuid: uuid,
        cantidad: aCantidad(cantidad),
        causa,
        ubicacion_uuid: ubicacionUuid ?? usePuesto.getState().puestoUuid ?? null,
        nota: nota || null,
        vence_el: venceEl || null,
      })
    },

    ajustarLocal: (uuid, deltaMilesimas) => {
      cambiarLocal(uuid, (p) => ({
        ...p,
        stock_actual: aCantidad(aMilesimas(p.stock_actual) + deltaMilesimas),
      }))
    },
  }
})
