import type { ReactNode } from 'react'
import estilos from './Pantalla.module.css'

/**
 * La página de un módulo (ADR-069). Toda pantalla se envuelve en `<Pantalla>`:
 * es el único `<main>` de la app (lo vigila ESLint) y el único lugar con el ancho
 * de página (lo vigila src/pruebas/medidas.test.ts).
 *
 * - `normal` (92% del espacio): Caja, Fiados, Compras, Inventario, Análisis, Asistente…
 * - `amplio` (96%): pantallas con dos columnas o tablas: Ventas, Gastos,
 *   Gestión, Avisos, Usuarios.
 *
 * Declara el contenedor `pantalla`: los módulos se acomodan con
 * `@container pantalla (max-width: …)` usando los cortes de `cortes.ts`.
 */
export type AnchoPantalla = 'normal' | 'amplio'

interface PropsPantalla {
  ancho?: AnchoPantalla
  /** Pantallas tipo chat (Asistente): ocupan todo el ancho y alto disponibles sin encuadre */
  llena?: boolean
  aiId: string
  /** Nombre para lectores de pantalla, si el título visible no basta */
  etiqueta?: string
  children: ReactNode
}

export function Pantalla({ ancho = 'normal', llena = false, aiId, etiqueta, children }: PropsPantalla) {
  const clase = [estilos.pantalla, ancho === 'amplio' ? estilos.amplio : '', llena ? estilos.llena : '']
    .filter(Boolean)
    .join(' ')
  return (
    <main className={clase} data-ai-id={aiId} data-ancho={ancho} aria-label={etiqueta}>
      {children}
    </main>
  )
}
