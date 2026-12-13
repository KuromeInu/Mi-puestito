import { create } from 'zustand'
import type { Rol } from '../api/contrato'

/**
 * Pantalla visible. Sin librería de rutas: son pocas pantallas y el hash
 * (#ventas) basta para que recargar la página no saque al operador de donde
 * estaba. El AI Companion puede navegar llamando a `irA`.
 */

export type Pantalla =
  | 'caja'
  | 'ventas'
  | 'fiados'
  | 'gastos'
  | 'avisos'
  | 'inventario'
  | 'ingresos'
  | 'salidas'
  | 'traslados'
  | 'puestos'
  | 'compras'
  | 'analisis'
  | 'usuarios'
  | 'equipos'
  | 'ajustes'
  | 'asistente'

/**
 * Zonas del menú (ADR-066). "Vender" es lo del día a día; "Gestionar" agrupa todo lo
 * que mueve la mercadería, aparte, para que quien vende no se confunda; "Del dueño"
 * es lo que solo él ve. El Asistente va al final, para todos.
 */
export type Zona = 'vender' | 'gestionar' | 'dueno' | 'asistente'

export const ZONAS: { clave: Zona; nombre: string }[] = [
  { clave: 'vender', nombre: 'Vender' },
  { clave: 'gestionar', nombre: 'Gestionar mercadería' },
  { clave: 'dueno', nombre: 'Del dueño' },
  { clave: 'asistente', nombre: 'Ayuda' },
]

/**
 * El menú lateral muestra cada pantalla con su nombre y, debajo, para qué sirve:
 * quien usa la app por primera vez no tiene que adivinar qué hay detrás de cada botón.
 * `rol` es el mínimo que la ve (ADR-059): el servidor niega lo mismo con un 403.
 */
export const PANTALLAS: { clave: Pantalla; nombre: string; ayuda: string; zona: Zona; rol: Rol }[] = [
  { clave: 'caja', nombre: 'Caja de hoy', ayuda: 'Cuánto vendiste hoy', zona: 'vender', rol: 'vendedor' },
  { clave: 'ventas', nombre: 'Ventas', ayuda: 'Registrar y cobrar', zona: 'vender', rol: 'vendedor' },
  { clave: 'fiados', nombre: 'Fiados', ayuda: 'Quién te debe', zona: 'vender', rol: 'vendedor' },
  { clave: 'gastos', nombre: 'Gastos', ayuda: 'Lo que sale de la caja', zona: 'vender', rol: 'vendedor' },
  { clave: 'avisos', nombre: 'Avisos', ayuda: 'Mensajes y avisar al dueño', zona: 'vender', rol: 'vendedor' },
  {
    clave: 'inventario',
    nombre: 'Productos',
    ayuda: 'Cuánto queda y en qué puesto',
    zona: 'gestionar',
    rol: 'gestor',
  },
  {
    clave: 'ingresos',
    nombre: 'Ingresos',
    ayuda: 'Lo que entra sin comprarlo',
    zona: 'gestionar',
    rol: 'gestor',
  },
  {
    clave: 'salidas',
    nombre: 'Salidas sin venta',
    ayuda: 'Vencido, dañado, regalado',
    zona: 'gestionar',
    rol: 'gestor',
  },
  {
    clave: 'traslados',
    nombre: 'Traslados',
    ayuda: 'De un puesto a otro',
    zona: 'gestionar',
    rol: 'gestor',
  },
  {
    clave: 'puestos',
    nombre: 'Puestos y estantes',
    ayuda: 'Dónde está cada cosa',
    zona: 'gestionar',
    rol: 'gestor',
  },
  { clave: 'compras', nombre: 'Compras', ayuda: 'Pedidos a proveedores', zona: 'gestionar', rol: 'gestor' },
  {
    clave: 'analisis',
    nombre: '¿Cómo me va?',
    ayuda: 'Si el puesto deja ganancia',
    zona: 'dueno',
    rol: 'dueno',
  },
  { clave: 'usuarios', nombre: 'Usuarios', ayuda: 'Quién entra y qué puede', zona: 'dueno', rol: 'dueno' },
  {
    clave: 'equipos',
    nombre: 'Equipos y ticket',
    ayuda: 'Balanza, impresora y qué dice el ticket',
    zona: 'dueno',
    rol: 'dueno',
  },
  {
    clave: 'ajustes',
    nombre: 'Ajustes',
    ayuda: 'Confirmación al cobrar y tope de venta rápida',
    zona: 'dueno',
    rol: 'dueno',
  },
  {
    clave: 'asistente',
    nombre: 'Asistente',
    ayuda: 'Pregúntale lo que necesites',
    zona: 'asistente',
    rol: 'vendedor',
  },
]

/** El rol mínimo que ve una pantalla */
export function rolDePantalla(pantalla: Pantalla): Rol {
  return PANTALLAS.find((p) => p.clave === pantalla)?.rol ?? 'dueno'
}

function desdeHash(): Pantalla {
  const clave = window.location.hash.replace('#', '')
  return PANTALLAS.some((p) => p.clave === clave) ? (clave as Pantalla) : 'caja'
}

interface EstadoNavegacion {
  pantalla: Pantalla
  /** La última pantalla que no fue el Asistente: a ella se vuelve al pasarlo a ventana */
  anterior: Pantalla
  /** Al entrar a Ventas desde "Venta rápida" se abre directo ese formulario */
  abrirVentaRapida: boolean
  /** Solo en pantalla angosta (o con el menú plegado): el menú lateral se abre sobre el contenido */
  menuAbierto: boolean
  /**
   * Pantalla ancha: el menú fijo se pliega y deja su lugar a la pantalla (ADR-072). Lo pide el
   * Asistente al abrirse con poco espacio; se abre igual con «Menú» y vuelve al cerrar el Asistente.
   */
  menuPlegado: boolean
  /**
   * El Asistente en ventana flotante, sobre la pantalla actual. Sigue abierta al cambiar
   * de pantalla: el operador ve la app mientras el Asistente lo guía o actúa en ella.
   */
  asistenteFlotante: boolean
  /** La ventana achicada a su barra de título: deja ver y llenar la pantalla de atrás */
  asistenteAchicado: boolean
  irA: (pantalla: Pantalla, opciones?: { ventaRapida?: boolean }) => void
  alternarMenu: () => void
  cerrarMenu: () => void
  plegarMenu: () => void
  desplegarMenu: () => void
  alternarAsistenteFlotante: () => void
  cerrarAsistenteFlotante: () => void
  /** Del apartado a la ventana: vuelve a la pantalla de trabajo con el Asistente encima */
  asistenteAVentana: () => void
  /**
   * Lleva a una pantalla SIN perder la conversación: el Asistente queda en ventana, a la
   * vista y abierto, para seguir hablando mientras se llenan los datos (ADR-047).
   */
  llevarConAsistente: (pantalla: Pantalla) => void
  alternarAchicado: () => void
  achicarAsistente: () => void
  ventaRapidaAtendida: () => void
}

export const useNavegacion = create<EstadoNavegacion>()((set, get) => ({
  pantalla: desdeHash(),
  anterior: desdeHash() === 'asistente' ? 'caja' : desdeHash(),
  abrirVentaRapida: false,
  menuAbierto: false,
  menuPlegado: false,
  asistenteFlotante: false,
  asistenteAchicado: false,
  irA: (pantalla, opciones) => {
    // pushState y no replaceState: el botón Atrás de la tablet debe volver a la pantalla anterior
    if (window.location.hash !== `#${pantalla}`) window.history.pushState(null, '', `#${pantalla}`)
    set({
      pantalla,
      anterior: pantalla === 'asistente' ? get().anterior : pantalla,
      menuAbierto: false,
      abrirVentaRapida: Boolean(opciones?.ventaRapida),
      // En el apartado del Asistente la ventana sobra: es la misma conversación
      asistenteFlotante: pantalla === 'asistente' ? false : get().asistenteFlotante,
    })
    // Pantalla nueva, empieza arriba: nadie debe buscar dónde quedó el contenido
    window.scrollTo?.({ top: 0 })
  },
  alternarMenu: () => set((estado) => ({ menuAbierto: !estado.menuAbierto })),
  cerrarMenu: () => set({ menuAbierto: false }),
  plegarMenu: () => set({ menuPlegado: true, menuAbierto: false }),
  desplegarMenu: () => set({ menuPlegado: false, menuAbierto: false }),
  alternarAsistenteFlotante: () =>
    set((estado) => ({
      asistenteFlotante: !estado.asistenteFlotante,
      asistenteAchicado: false,
      // Al cerrar el Asistente, el menú que se plegó por él vuelve a su lugar
      menuPlegado: estado.asistenteFlotante ? false : estado.menuPlegado,
    })),
  cerrarAsistenteFlotante: () => set({ asistenteFlotante: false, menuPlegado: false }),
  asistenteAVentana: () => {
    get().irA(get().anterior)
    set({ asistenteFlotante: true, asistenteAchicado: false })
  },
  llevarConAsistente: (pantalla) => {
    if (pantalla === 'asistente') return get().irA('asistente')
    const mantenerAchicado = get().asistenteFlotante && get().asistenteAchicado
    get().irA(pantalla)
    set({ asistenteFlotante: true, asistenteAchicado: mantenerAchicado })
  },
  alternarAchicado: () => set((estado) => ({ asistenteAchicado: !estado.asistenteAchicado })),
  achicarAsistente: () => set({ asistenteAchicado: true }),
  ventaRapidaAtendida: () => set({ abrirVentaRapida: false }),
}))

// Atrás/Adelante del navegador, o un enlace a #ventas: la pantalla sigue al hash
window.addEventListener('hashchange', () => {
  const pantalla = desdeHash()
  const estado = useNavegacion.getState()
  if (estado.pantalla !== pantalla) {
    useNavegacion.setState({
      pantalla,
      menuAbierto: false,
      anterior: pantalla === 'asistente' ? estado.anterior : pantalla,
      asistenteFlotante: pantalla === 'asistente' ? false : estado.asistenteFlotante,
    })
  }
})
