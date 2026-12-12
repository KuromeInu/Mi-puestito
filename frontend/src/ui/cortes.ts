/**
 * Puntos de corte de las pantallas (ADR-069). ÚNICO lugar donde se definen.
 *
 * Son anchos del CONTENEDOR `pantalla` (el `<main>` de `Pantalla`), no de la
 * ventana: cada pantalla se acomoda al espacio que de verdad tiene, con o sin
 * menú fijo, con o sin la ventana del Asistente al lado. Van en rem: con letra
 * más grande el corte llega antes y la pantalla se apila sola.
 *
 * CSS no acepta var() en la condición de @container, así que se escriben tal
 * cual en cada *.module.css: `@container pantalla (max-width: 36rem)`.
 * src/pruebas/medidas.test.ts falla si alguien usa un valor que no esté aquí.
 */
export const CONTENEDOR_PANTALLA = 'pantalla'

export const CORTES = {
  /** Teléfono o columna muy angosta (≈ los antiguos 600px de ventana). */
  angosta: '28rem',
  /** Tablet de pie o media pantalla: las dos columnas se apilan (≈ los antiguos 760px). */
  mediana: '36rem',
  /** Rejilla 3:2 de Ventas: debajo de esto la columna de cobro queda angosta y se apila. */
  ancha: '46rem',
} as const

export type Corte = keyof typeof CORTES
