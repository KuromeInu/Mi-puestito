/**
 * Íconos simples, dibujados aquí para no depender de una librería. Acompañan al texto,
 * nunca lo reemplazan (Design-System §4): un mismo dibujo por pantalla, siempre igual,
 * ayuda a reconocerla de un vistazo. Toman el color del texto (`currentColor`).
 */

export type NombreIcono =
  | 'caja'
  | 'ventas'
  | 'fiados'
  | 'compras'
  | 'inventario'
  | 'asistente'
  | 'rapida'
  | 'pago'
  | 'pedido'
  | 'gastos'
  | 'analisis'
  | 'salir'
  | 'avisos'
  | 'ingresos'
  | 'salidas'
  | 'traslados'
  | 'puestos'
  | 'usuarios'
  | 'equipos'
  | 'ajustes'
  | 'camara'
  | 'codigoBarras'
  | 'buscar'

const TRAZOS: Record<NombreIcono, string[]> = {
  // Caja registradora: cajón y ranura de billetes
  caja: ['M3 9h18v11H3z', 'M7 9V5h10v4', 'M7 14h4', 'M7 17h2'],
  // Canasta
  ventas: ['M4 9h16l-1.6 10.5H5.6z', 'M8 9l4-5 4 5', 'M10 13v3', 'M14 13v3'],
  // Cuaderno de fiados
  fiados: ['M6 3h12v18H6z', 'M9 8h6', 'M9 12h6', 'M9 16h3', 'M4 7h2', 'M4 12h2', 'M4 17h2'],
  // Camión de reparto
  compras: [
    'M2 7h12v9H2z',
    'M14 10h4l3 3v3h-7',
    'M5 18.5a1.5 1.5 0 1 0 0.01 0',
    'M17 18.5a1.5 1.5 0 1 0 0.01 0',
  ],
  // Caja de productos
  inventario: ['M3 8l9-4 9 4v9l-9 4-9-4z', 'M3 8l9 4 9-4', 'M12 12v9'],
  // Globo de conversación
  asistente: ['M4 5h16v11H9l-5 4z', 'M8 9h8', 'M8 12h5'],
  // Rayo: venta rápida
  rapida: ['M13 3L5 14h6l-1 7 8-11h-6z'],
  // Un billete con una flecha hacia abajo: plata que sale de la caja
  gastos: ['M3 6h18v12H3z', 'M12 9v6', 'M9.5 12.5L12 15l2.5-2.5'],
  // Tres barras que suben: cómo le va al negocio
  analisis: ['M4 20h16', 'M6 20v-6', 'M11 20v-10', 'M16 20V6'],
  // Monedas: anotar un pago
  pago: [
    'M4 9a5 3 0 1 0 10 0a5 3 0 1 0-10 0',
    'M4 9v5c0 1.7 2.2 3 5 3',
    'M10 13a5 3 0 1 0 10 0a5 3 0 1 0-10 0',
    'M10 13v4c0 1.7 2.2 3 5 3s5-1.3 5-3v-4',
  ],
  // Paquete que llega
  pedido: ['M4 8l8-4 8 4v8l-8 4-8-4z', 'M4 8l8 4 8-4', 'M12 12v8', 'M8 6l8 4'],
  // Puerta de salida
  salir: ['M14 4H5v16h9', 'M10 12h10', 'M17 9l3 3-3 3'],
  // Campana
  avisos: ['M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z', 'M10 20a2 2 0 0 0 4 0'],
  // Caja con una flecha que entra
  ingresos: ['M4 11h16v9H4z', 'M12 3v10', 'M8.5 9.5L12 13l3.5-3.5'],
  // Caja con una flecha que sale
  salidas: ['M4 11h16v9H4z', 'M12 16V3', 'M8.5 6.5L12 3l3.5 3.5'],
  // Dos flechas: de un puesto a otro
  traslados: ['M4 8h14', 'M15 5l3 3-3 3', 'M20 16H6', 'M9 13l-3 3 3 3'],
  // Puesto de mercado con toldo
  puestos: ['M3 9l2-5h14l2 5', 'M3 9h18', 'M5 9v11h14V9', 'M10 20v-6h4v6'],
  // Una persona
  usuarios: ['M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0', 'M4 21c0-4 3.6-6 8-6s8 2 8 6'],
  // Impresora de tickets con el papel saliendo
  equipos: ['M6 9V3h12v6', 'M4 9h16v8H4z', 'M7 14h10v7H7z', 'M9 17h6'],
  // Tres perillas: ajustes
  ajustes: ['M5 6h6', 'M13 6h6', 'M5 12h14', 'M5 18h4', 'M11 18h8', 'M12 4v4', 'M16 10v4', 'M10 16v4'],
  // Cámara de fotos
  camara: ['M4 7h4l2-2h4l2 2h4v12H4z', 'M12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7'],
  // Código de barras con marco de lector
  codigoBarras: [
    'M4 7V5h3',
    'M17 5h3v2',
    'M4 17v2h3',
    'M17 19h3v-2',
    'M7 8v8',
    'M10 8v8',
    'M13 8v8',
    'M17 8v8',
  ],
  // Lupa: buscador global
  buscar: ['M11 5a6 6 0 1 0 0 12a6 6 0 1 0 0-12', 'M20 20l-4.2-4.2'],
}

export function Icono({ nombre, tamano = '1.6rem' }: { nombre: NombreIcono; tamano?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={tamano}
      height={tamano}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {TRAZOS[nombre].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
