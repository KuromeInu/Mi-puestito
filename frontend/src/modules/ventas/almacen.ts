import { create } from 'zustand'
import { SinConexion, pedir } from '../../api/cliente'
import {
  aCentimos,
  aSoles,
  type ClienteCable,
  type MetodoPago,
  type ProductoCable,
  type ResultadoVentaCable,
  type VentaCable,
} from '../../api/contrato'
import { baseDe } from '../../sincronizacion/base-local'
import {
  alAplicarOperacion,
  encolar,
  retractarPendientes,
  useSincronizacion,
} from '../../sincronizacion/cola'
import { usePuesto } from '../../stores/puesto'
import { useDeshacer } from '../../stores/deshacer'
import { aCantidad, aMilesimas, useInventario } from '../inventario/almacen'
import type { ItemVentaCable } from '../../api/contrato'

/**
 * Estado del módulo Ventas, offline-first (ADR-032).
 *
 * Cada acción del operador (1) cambia la pantalla al instante, (2) guarda
 * el cambio en IndexedDB y (3) lo encola para el servidor. Sin red la venta
 * sigue su curso; al volver la conexión la cola la entrega y la respuesta del
 * servidor (la verdad: totales, avisos) reemplaza a la versión local.
 */

const nuevoUuid = () => crypto.randomUUID()

function claveUsoProductos(proyecto: string): string {
  return `mi-puestito:ventas:uso-productos:${proyecto}`
}

function leerUsoProductos(proyecto: string): Record<string, number> {
  try {
    const bruto = localStorage.getItem(claveUsoProductos(proyecto))
    if (!bruto) return {}
    const datos = JSON.parse(bruto) as Record<string, unknown>
    const limpio: Record<string, number> = {}
    for (const [uuid, veces] of Object.entries(datos)) {
      if (typeof veces === 'number' && Number.isFinite(veces) && veces > 0) limpio[uuid] = veces
    }
    return limpio
  } catch {
    return {}
  }
}

function guardarUsoProductos(proyecto: string, uso: Record<string, number>) {
  try {
    localStorage.setItem(claveUsoProductos(proyecto), JSON.stringify(uso))
  } catch {
    // Sin almacenamiento: el orden por uso dura mientras la app esté abierta
  }
}

/**
 * Ordena productos del inventario para mostrar los más vendidos primero (offline-first).
 * Desempata poniendo productos con stock positivo antes, y luego orden alfabético.
 */
export function ordenarMasVendidos(
  productos: ProductoCable[],
  usoProductos: Record<string, number>,
): ProductoCable[] {
  return [...productos].sort((a, b) => {
    const difUso = (usoProductos[b.uuid] ?? 0) - (usoProductos[a.uuid] ?? 0)
    if (difUso !== 0) return difUso
    const tieneStockA = aMilesimas(a.stock_actual) > 0 ? 1 : 0
    const tieneStockB = aMilesimas(b.stock_actual) > 0 ? 1 : 0
    if (tieneStockB !== tieneStockA) return tieneStockB - tieneStockA
    return a.nombre.localeCompare(b.nombre)
  })
}

function sumarItems(venta: VentaCable): VentaCable {
  if (venta.tipo === 'venta_rapida') return venta
  // Solo para mostrar al instante: el servidor recalcula y su total manda
  const centimos = venta.items.reduce((total, item) => total + aCentimos(item.monto), 0)
  return { ...venta, monto_total: aSoles(centimos) }
}

/** Suscripción a la cola del proyecto activo (se libera al cambiar de proyecto). */
let dejarDeEscuchar: (() => void) | null = null

interface EstadoVentas {
  proyecto: string | null
  abiertas: VentaCable[]
  /** Ventas rápidas cobradas a las que falta registrarles el detalle */
  rapidas: VentaCable[]
  seleccionada: string | null
  clientes: ClienteCable[]
  /** Veces que se agregó cada producto del inventario en este dispositivo (offline-first) */
  usoProductos: Record<string, number>
  avisos: string[]
  /**
   * La última orden cobrada o fiada en este aparato: para «Imprimir ticket» (D-47)
   * y para el aviso «Cobrado S/ X» con Deshacer (Orden 11). Al cobrar guarda el
   * uuid de la operación de cobro (R1), el monto y el método.
   */
  ultimaCerrada: {
    uuid: string
    descripcion: string
    montoTotal?: number
    metodoPago?: MetodoPago
    uuidCobro?: string
  } | null
  olvidarUltimaCerrada: () => void
  cargando: boolean
  /** true cuando lo mostrado viene del dispositivo y no del servidor */
  desdeDispositivo: boolean

  iniciar: (proyecto: string) => Promise<void>
  cargar: () => Promise<void>
  seleccionar: (uuid: string) => void
  abrirOrden: (datos: { nombreOrden?: string; cliente?: ClienteCable }) => Promise<string>
  agregarItem: (
    venta: string,
    item: {
      nombre: string
      cantidad?: string
      centimos: number
      /** Producto del inventario: el servidor descuenta `milesimas` de su stock */
      producto?: { uuid: string; milesimas: number }
    },
  ) => Promise<void>
  quitarItem: (venta: string, item: string) => Promise<void>
  cobrar: (venta: string, metodo: MetodoPago) => Promise<void>
  fiar: (venta: string, cliente?: ClienteCable) => Promise<void>
  anular: (venta: string) => Promise<void>
  /** Deshace un cobro (Orden 11 paso 4): retracta si sigue pendiente, si no lo anula en el servidor */
  deshacerCobro: (ventaUuid: string, uuidCobro: string) => Promise<void>
  /** Vuelve un producto quitado (Orden 11 paso 4) */
  deshacerQuitarItem: (ventaUuid: string, itemUuid: ItemVentaCable) => Promise<void>
  ventaRapida: (centimos: number, metodo: MetodoPago) => Promise<void>
  cargarRapidas: () => Promise<void>
  formalizar: (venta: string) => Promise<void>
  buscarClientes: (texto: string) => Promise<void>
  crearCliente: (nombre: string, telefono?: string) => Promise<ClienteCable>
  descartarAviso: (indice: number) => void
}

export const useVentas = create<EstadoVentas>()((set, get) => {
  /** Guarda en el dispositivo lo que se ve, para abrir la app sin red. */
  async function persistir(abiertas: VentaCable[]) {
    const { proyecto } = get()
    if (!proyecto) return
    const base = baseDe(proyecto)
    await base.transaction('rw', base.ventasAbiertas, async () => {
      await base.ventasAbiertas.clear()
      await base.ventasAbiertas.bulkPut(abiertas)
    })
  }

  function reemplazar(venta: VentaCable) {
    if (venta.tipo === 'venta_rapida') {
      const rapidas = get().rapidas
      set({
        rapidas:
          venta.estado === 'pendiente_formalizar'
            ? rapidas.some((v) => v.uuid === venta.uuid)
              ? rapidas.map((v) => (v.uuid === venta.uuid ? venta : v))
              : [...rapidas, venta]
            : rapidas.filter((v) => v.uuid !== venta.uuid),
      })
      return
    }
    const abiertas = get().abiertas
    const siguiente =
      venta.estado === 'abierta'
        ? abiertas.some((v) => v.uuid === venta.uuid)
          ? abiertas.map((v) => (v.uuid === venta.uuid ? venta : v))
          : [...abiertas, venta]
        : abiertas.filter((v) => v.uuid !== venta.uuid)
    set({
      abiertas: siguiente,
      // Si la seleccionada se fue (cobro, fiado), NO saltar sola a la siguiente
      // (Adición B): queda sin selección hasta que el operador toque otra orden.
      seleccionada: siguiente.some((v) => v.uuid === get().seleccionada) ? get().seleccionada : null,
    })
    void persistir(siguiente)
  }

  function quitarDelPanel(uuid: string) {
    const siguiente = get().abiertas.filter((v) => v.uuid !== uuid)
    set({
      abiertas: siguiente,
      seleccionada: get().seleccionada === uuid ? (siguiente[0]?.uuid ?? null) : get().seleccionada,
    })
    void persistir(siguiente)
  }

  function cambiarLocal(uuid: string, cambio: (venta: VentaCable) => VentaCable) {
    const venta = [...get().abiertas, ...get().rapidas].find((v) => v.uuid === uuid)
    if (venta) reemplazar(cambio(venta))
  }

  async function enviar(
    metodo: 'POST' | 'DELETE' | 'PATCH',
    ruta: string,
    descripcion: string,
    cuerpo?: Record<string, unknown>,
  ) {
    const { proyecto } = get()
    if (!proyecto) throw new Error('Sin proyecto activo')
    await encolar(proyecto, { metodo, ruta, descripcion, cuerpo })
  }

  /** El mismo nombre que ve el operador en la pestaña ("Orden 2") */
  function nombreDe(venta: VentaCable | undefined): string {
    if (!venta) return 'la orden'
    const posicion = get().abiertas.findIndex((v) => v.uuid === venta.uuid) + 1
    return venta.cliente_nombre ?? venta.nombre_orden ?? `Orden ${posicion}`
  }

  return {
    proyecto: null,
    abiertas: [],
    rapidas: [],
    seleccionada: null,
    ultimaCerrada: null,
    olvidarUltimaCerrada: () => set({ ultimaCerrada: null }),
    clientes: [],
    usoProductos: {},
    avisos: [],
    cargando: false,
    desdeDispositivo: false,

    iniciar: async (proyecto) => {
      if (get().proyecto === proyecto) return
      set({
        proyecto,
        abiertas: [],
        rapidas: [],
        seleccionada: null,
        usoProductos: leerUsoProductos(proyecto),
        avisos: [],
        ultimaCerrada: null,
      })
      // La respuesta del servidor manda, salvo que aún haya cambios de esa
      // venta por enviar (si no, se borrarían de la pantalla un momento)
      dejarDeEscuchar?.()
      dejarDeEscuchar = alAplicarOperacion(async (_operacion, respuesta) => {
        const resultado = respuesta as Partial<ResultadoVentaCable> | undefined
        const venta = resultado?.venta
        if (!venta) return
        const pendientes = await baseDe(proyecto)
          .operaciones.where('estado')
          .equals('pendiente')
          .filter((op) => op.ruta.includes(venta.uuid))
          .count()
        if (pendientes === 0) reemplazar(venta)
        if (resultado.avisos?.length) set({ avisos: [...get().avisos, ...resultado.avisos] })
      })
      await get().cargar()
    },

    cargar: async () => {
      const { proyecto } = get()
      if (!proyecto) return
      set({ cargando: true })
      const base = baseDe(proyecto)
      const locales = await base.ventasAbiertas.toArray()
      // Con cambios sin enviar, lo del dispositivo es más nuevo que el servidor
      if (useSincronizacion.getState().pendientes > 0) {
        set({ abiertas: locales, desdeDispositivo: true, cargando: false })
      } else {
        try {
          const abiertas = await pedir<VentaCable[]>('GET', '/api/ventas/abiertas')
          set({ abiertas, desdeDispositivo: false })
          void persistir(abiertas)
        } catch (error) {
          if (!(error instanceof SinConexion)) throw error
          set({ abiertas: locales, desdeDispositivo: true })
        } finally {
          set({ cargando: false })
        }
      }
      const { abiertas, seleccionada } = get()
      if (!abiertas.some((v) => v.uuid === seleccionada)) set({ seleccionada: abiertas[0]?.uuid ?? null })
    },

    seleccionar: (uuid) => set({ seleccionada: uuid }),

    abrirOrden: async ({ nombreOrden, cliente }) => {
      const uuid = nuevoUuid()
      const tipo = cliente ? 'fiado' : 'orden_activa'
      const posicion = get().abiertas.length + 1
      reemplazar({
        uuid,
        tipo,
        cliente_uuid: cliente?.uuid ?? null,
        cliente_nombre: cliente?.nombre ?? null,
        nombre_orden: nombreOrden || null,
        estado: 'abierta',
        monto_total: '0.00',
        metodo_pago: null,
        abierta_en: new Date().toISOString(),
        cerrada_en: null,
        puesto_uuid: usePuesto.getState().puestoUuid,
        estado_anulacion: null,
        items: [],
        deuda_cliente: null,
      })
      set({ seleccionada: uuid })
      await enviar('POST', '/api/ventas/', `Abrir ${cliente?.nombre ?? nombreOrden ?? `Orden ${posicion}`}`, {
        uuid,
        tipo,
        cliente_uuid: cliente?.uuid,
        nombre_orden: nombreOrden || undefined,
        // El puesto que este celular tiene elegido (D-58): de ahí se descuenta el stock
        puesto_uuid: usePuesto.getState().puestoUuid ?? undefined,
      })
      return uuid
    },

    agregarItem: async (ventaUuid, { nombre, cantidad, centimos, producto }) => {
      const uuid = nuevoUuid()
      const monto = aSoles(centimos)
      const cantidadNum = producto ? aCantidad(producto.milesimas) : null
      cambiarLocal(ventaUuid, (venta) =>
        sumarItems({
          ...venta,
          items: [
            ...venta.items,
            {
              uuid,
              nombre_producto: nombre,
              cantidad: cantidad || null,
              monto,
              producto_uuid: producto?.uuid ?? null,
              cantidad_num: cantidadNum,
            },
          ],
        }),
      )
      await enviar('POST', `/api/ventas/${ventaUuid}/items`, `Agregar ${nombre}`, {
        uuid,
        nombre_producto: nombre,
        cantidad: cantidad || undefined,
        monto,
        producto_uuid: producto?.uuid,
        cantidad_num: cantidadNum ?? undefined,
      })
      if (producto) {
        useInventario.getState().ajustarLocal(producto.uuid, -producto.milesimas)
        const { proyecto, usoProductos } = get()
        const siguienteUso = { ...usoProductos, [producto.uuid]: (usoProductos[producto.uuid] ?? 0) + 1 }
        set({ usoProductos: siguienteUso })
        if (proyecto) guardarUsoProductos(proyecto, siguienteUso)
      }
    },

    quitarItem: async (ventaUuid, itemUuid) => {
      const venta = get().abiertas.find((v) => v.uuid === ventaUuid)
      const item = venta?.items.find((i) => i.uuid === itemUuid)
      // Lo que se descontó vuelve al stock (el servidor lo hace por evento al quitarlo)
      if (item?.producto_uuid && item.cantidad_num) {
        useInventario.getState().ajustarLocal(item.producto_uuid, aMilesimas(item.cantidad_num))
      }
      cambiarLocal(ventaUuid, (v) => sumarItems({ ...v, items: v.items.filter((i) => i.uuid !== itemUuid) }))
      await enviar(
        'DELETE',
        `/api/ventas/${ventaUuid}/items/${itemUuid}`,
        `Quitar ${item?.nombre_producto ?? 'producto'}`,
      )
      useDeshacer.getState().anunciar(`Quitaste «${item?.nombre_producto ?? 'producto'}»`, async () => {
        if (item) await get().deshacerQuitarItem(ventaUuid, item)
      })
    },

    cobrar: async (ventaUuid, metodo) => {
      // El uuid es de la OPERACIÓN de cobro (R1): reenviar el mismo intento
      // (cola offline, reintentos) es idempotente en el servidor. Un uuid nuevo
      // sobre una venta ya cobrada exige un Deshacer consciente, no un re-cobro silencioso.
      const uuidCobro = nuevoUuid()
      // El nombre y el total se toman ANTES de sacar la venta del panel (cambia la posición)
      const venta = get().abiertas.find((v) => v.uuid === ventaUuid)
      const descripcion = `Cobrar ${nombreDe(venta)}`
      cambiarLocal(ventaUuid, (v) => ({ ...v, estado: 'pagada_cerrada', metodo_pago: metodo }))
      set({
        ultimaCerrada: {
          uuid: ventaUuid,
          descripcion: descripcion.replace(/^Cobrar /, ''),
          // Para el aviso «Cobrado S/ X · cliente» y deshacer (Adición B / Paso 4)
          montoTotal: venta ? aCentimos(venta.monto_total) : 0,
          metodoPago: metodo,
          uuidCobro,
        },
      })
      await enviar('POST', `/api/ventas/${ventaUuid}/cobrar`, descripcion, {
        uuid: uuidCobro,
        metodo_pago: metodo,
        monto_esperado: venta?.monto_total,
      })
      useDeshacer
        .getState()
        .anunciar(
          `Cobrado S/ ${(venta ? aCentimos(venta.monto_total) : 0) / 100} · ${descripcion.replace(/^Cobrar /, '')}`,
          async () => {
            await get().deshacerCobro(ventaUuid, uuidCobro)
          },
        )
    },

    deshacerCobro: async (ventaUuid, uuidCobro) => {
      const { proyecto } = get()
      if (!proyecto) return
      const venta = [...get().abiertas, ...get().rapidas].find((v) => v.uuid === ventaUuid)
      const { retiradas, yaSalieron } = await retractarPendientes(proyecto, (op) => {
        const cuerpo = op.cuerpo as { uuid?: string } | undefined
        const rutaCobro = `/api/ventas/${ventaUuid}/cobrar`
        return op.metodo === 'POST' && op.ruta === rutaCobro && cuerpo?.uuid === uuidCobro
      })
      if (retiradas.length > 0) {
        // Nunca salió: la venta vuelve a su estado, como si nunca se cobrara
        cambiarLocal(ventaUuid, (v) => ({
          ...v,
          estado: 'abierta',
          metodo_pago: null,
          cerrada_en: null,
          estado_anulacion: null,
        }))
        set({ seleccionada: ventaUuid, ultimaCerrada: null })
        return
      }
      // Ya sincronizado (o en vuelo): anulación en el servidor (Orden 11, paso 4)
      await enviar('POST', `/api/ventas/${ventaUuid}/anular_cobro`, 'Deshacer cobro', {
        uuid: uuidCobro,
        motivo: 'Deshacer cobro',
      })
      cambiarLocal(ventaUuid, (v) => ({ ...v, estado: 'abierta', metodo_pago: null, cerrada_en: null }))
      set({ seleccionada: ventaUuid, ultimaCerrada: null })
      const aviso = yaSalieron ? 'Cobro anulado: la orden volvió a estar abierta.' : 'Cobro anulado.'
      set({ avisos: [...get().avisos, aviso] })
      void venta
    },

    deshacerQuitarItem: async (ventaUuid, itemQuitado) => {
      const { proyecto } = get()
      if (!proyecto) return
      const { retiradas } = await retractarPendientes(
        proyecto,
        (op) => op.ruta === `/api/ventas/${ventaUuid}/items/${itemQuitado.uuid}` && op.metodo === 'DELETE',
      )
      if (retiradas.length === 0) {
        // El DELETE ya salió: re-agrega con el MISMO uuid (idempotente) para que no se duplique
        await enviar(
          'POST',
          `/api/ventas/${ventaUuid}/items`,
          `Volver a agregar ${itemQuitado.nombre_producto}`,
          {
            uuid: itemQuitado.uuid,
            nombre_producto: itemQuitado.nombre_producto,
            cantidad: itemQuitado.cantidad ?? undefined,
            monto: itemQuitado.monto,
            producto_uuid: itemQuitado.producto_uuid ?? undefined,
            cantidad_num: itemQuitado.cantidad_num ?? undefined,
          },
        )
      }
      // Lo mismo en pantalla, vivo o retractado: el ítem vuelve (con su uuid original)
      const ventaActual = get().abiertas.find((v) => v.uuid === ventaUuid)
      if (ventaActual && !ventaActual.items.some((i) => i.uuid === itemQuitado.uuid)) {
        cambiarLocal(ventaUuid, (v) => sumarItems({ ...v, items: [...v.items, itemQuitado] }))
      }
      if (itemQuitado.producto_uuid && itemQuitado.cantidad_num) {
        useInventario
          .getState()
          .ajustarLocal(itemQuitado.producto_uuid, -aMilesimas(itemQuitado.cantidad_num))
      }
    },

    fiar: async (ventaUuid, cliente) => {
      const descripcion = `Fiar a ${cliente?.nombre ?? nombreDe(get().abiertas.find((v) => v.uuid === ventaUuid))}`
      cambiarLocal(ventaUuid, (v) => ({ ...v, estado: 'fiada', tipo: 'fiado' }))
      set({ ultimaCerrada: { uuid: ventaUuid, descripcion: descripcion.replace(/^Fiar a /, 'Fiado a ') } })
      await enviar('POST', `/api/ventas/${ventaUuid}/fiar`, descripcion, {
        cliente_uuid: cliente?.uuid,
      })
    },

    anular: async (ventaUuid) => {
      const descripcion = `Anular ${nombreDe(get().abiertas.find((v) => v.uuid === ventaUuid))}`
      quitarDelPanel(ventaUuid)
      await enviar('DELETE', `/api/ventas/${ventaUuid}`, descripcion)
    },

    ventaRapida: async (centimos, metodo) => {
      const monto = aSoles(centimos)
      await enviar('POST', '/api/ventas/', `Venta rápida de S/ ${monto}`, {
        uuid: nuevoUuid(),
        tipo: 'venta_rapida',
        monto,
        metodo_pago: metodo,
        puesto_uuid: usePuesto.getState().puestoUuid ?? undefined,
      })
      set({
        avisos: [
          ...get().avisos,
          `Venta rápida de S/ ${monto} registrada. Complétala cuando tengas un momento.`,
        ],
      })
    },

    cargarRapidas: async () => {
      try {
        const rapidas = await pedir<VentaCable[]>('GET', '/api/ventas/?estado=pendiente_formalizar&limite=50')
        set({ rapidas })
      } catch (error) {
        if (!(error instanceof SinConexion)) throw error
        // Sin red se completan después: no hay nada urgente que mostrar
      }
    },

    formalizar: async (ventaUuid) => {
      set({ rapidas: get().rapidas.filter((v) => v.uuid !== ventaUuid) })
      await enviar('POST', `/api/ventas/${ventaUuid}/formalizar`, 'Completar el detalle de una venta rápida')
    },

    buscarClientes: async (texto) => {
      const { proyecto } = get()
      if (!proyecto) return
      const base = baseDe(proyecto)
      try {
        const clientes = await pedir<ClienteCable[]>(
          'GET',
          `/api/ventas/clientes?buscar=${encodeURIComponent(texto)}&limite=20`,
        )
        await base.clientes.bulkPut(clientes)
        set({ clientes })
      } catch (error) {
        if (!(error instanceof SinConexion)) throw error
        const buscado = texto.trim().toLowerCase()
        const locales = await base.clientes.toArray()
        set({ clientes: locales.filter((c) => c.nombre.toLowerCase().includes(buscado)).slice(0, 20) })
      }
    },

    crearCliente: async (nombre, telefono) => {
      const cliente: ClienteCable = {
        uuid: nuevoUuid(),
        nombre,
        telefono: telefono || null,
        limite_credito: null,
        creado_en: new Date().toISOString(),
      }
      const { proyecto } = get()
      if (proyecto) await baseDe(proyecto).clientes.put(cliente)
      set({ clientes: [cliente, ...get().clientes] })
      await enviar('POST', '/api/ventas/clientes', `Registrar cliente ${nombre}`, {
        uuid: cliente.uuid,
        nombre,
        telefono: telefono || undefined,
      })
      return cliente
    },

    descartarAviso: (indice) => set({ avisos: get().avisos.filter((_, i) => i !== indice) }),
  }
})
