import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONTENEDOR_PANTALLA, CORTES } from '../ui/cortes'

/**
 * Orden 5 (ADR-069): anchos y medidas desde el código.
 *
 * - El ancho de página vive SOLO en src/ui/Pantalla.module.css.
 * - Las medidas de layout van en rem/%/fr/vh: px solo en bordes, contornos y sombras.
 * - Las pantallas se acomodan con @container (cortes de src/ui/cortes.ts); @media
 *   con anchos queda solo para el armazón (en em), y @media print / reduced-motion.
 *
 * Cada fallo dice qué hacer. Si una regla de aquí cambia, cambia el ADR-069.
 */

const SRC = join(__dirname, '..')

/** El armazón: depende de la ventana entera, no del espacio de la pantalla. */
const ARMAZON = new Set([
  'App.module.css',
  'componentes/menu-lateral/MenuLateral.module.css',
  'componentes/barra-superior/BarraSuperior.module.css',
  'componentes/selector-letra/SelectorLetra.module.css',
  'componentes/asistente/Asistente.module.css',
])

const PANTALLA = 'ui/Pantalla.module.css'

/** Pendiente de la Orden 6 (arquitecto): el Asistente aún trae su .pantalla, px y
 *  @media en px. Cuando lo migre, quítalo de aquí (un test avisa). */
const PENDIENTES_DEL_ARQUITECTO = new Set<string>([])

/** Propiedades de tamaño y espacio: nunca en px. */
const PROPIEDADES_DE_MEDIDA =
  /^(?:width|height|min-width|min-height|max-width|max-height|inline-size|block-size|min-inline-size|max-inline-size|min-block-size|max-block-size|gap|row-gap|column-gap|padding(?:-[a-z]+)*|margin(?:-[a-z]+)*|grid-template-columns|grid-template-rows|grid-auto-columns|grid-auto-rows|flex|flex-basis)$/

function modulosCss(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true })
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .flatMap((entrada) => {
      const ruta = join(carpeta, entrada.name)
      if (entrada.isDirectory()) return modulosCss(ruta)
      return entrada.name.endsWith('.module.css') ? [ruta] : []
    })
}

const ARCHIVOS = modulosCss(SRC).map((ruta) => ({
  nombre: relative(SRC, ruta).replaceAll('\\', '/'),
  texto: readFileSync(ruta, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
}))

function sinPendientes() {
  return ARCHIVOS.filter(({ nombre }) => !PENDIENTES_DEL_ARQUITECTO.has(nombre))
}

/** Declaraciones `propiedad: valor` de un CSS. */
function declaraciones(texto: string): { propiedad: string; valor: string }[] {
  return [...texto.matchAll(/[{;]\s*([a-z-]+)\s*:\s*([^;{}]+)/g)].map((m) => ({
    propiedad: m[1],
    valor: m[2].trim(),
  }))
}

/** Contenido de cada bloque `@container pantalla (max-width: <corte>) { ... }`. */
function bloquesContainer(texto: string, corte: string): string[] {
  const salida: string[] = []
  const patron = new RegExp(
    `@container\\s+${CONTENEDOR_PANTALLA}\\s+\\(max-width:\\s*${corte}\\)\\s*\\{`,
    'g',
  )
  for (const m of texto.matchAll(patron)) {
    let nivel = 1
    let i = m.index + m[0].length
    const inicio = i
    while (i < texto.length && nivel > 0) {
      if (texto[i] === '{') nivel++
      else if (texto[i] === '}') nivel--
      i++
    }
    if (nivel === 0) salida.push(texto.slice(inicio, i - 1))
  }
  return salida
}

function fijaVariasColumnas(valor: string): boolean {
  if (valor.includes('auto-fit') || valor.includes('auto-fill')) return false
  if (/\brepeat\(\s*(?:[2-9]|\d{2,})\s*,/.test(valor)) return true
  let sinParentesis = valor
  while (/\([^()]*\)/.test(sinParentesis)) {
    sinParentesis = sinParentesis.replace(/\([^()]*\)/g, '')
  }
  return /\s/.test(sinParentesis.trim())
}

/** Condiciones de @media que miran el tamaño de la ventana. */
function mediaDeTamano(texto: string): string[] {
  return [...texto.matchAll(/@media\s+([^{]+)\{/g)]
    .map((m) => m[1].trim())
    .filter((condicion) => /\b(?:min-|max-)?(?:width|height)\b/.test(condicion))
}

describe('medidas desde el código (ADR-069)', () => {
  it('ningún *.module.css usa px en tamaños, rejillas, gap, padding o margin', () => {
    const conPx = sinPendientes().flatMap(({ nombre, texto }) =>
      declaraciones(texto)
        .filter(({ propiedad, valor }) => PROPIEDADES_DE_MEDIDA.test(propiedad) && /\dpx\b/.test(valor))
        .map(({ propiedad, valor }) => `${nombre} → ${propiedad}: ${valor}`),
    )
    expect(
      conPx,
      'Usa rem, %, fr o vh/dvh (px solo en bordes, contornos y sombras). Si la medida se repite, crea un token en docs/design-system/producto/tokens-producto.css.',
    ).toEqual([])
  })

  it('solo Pantalla define la página: nadie más declara .pantalla ni un ancho de página', () => {
    const fuera = sinPendientes()
      .filter(({ nombre }) => nombre !== PANTALLA)
      .flatMap(({ nombre, texto }) => {
        const problemas: string[] = []
        if (/(^|[\s,}])\.pantalla\b/.test(texto)) problemas.push(`${nombre} → define .pantalla`)
        for (const { propiedad, valor } of declaraciones(texto)) {
          if (propiedad !== 'max-width') continue
          const rem = /^(\d+(?:\.\d+)?)rem$/.exec(valor)
          const px = /^(\d+)px$/.exec(valor)
          if (
            valor.includes('--ancho-pantalla') ||
            (rem && Number(rem[1]) >= 40) ||
            (px && Number(px[1]) >= 640)
          ) {
            problemas.push(`${nombre} → max-width: ${valor}`)
          }
        }
        return problemas
      })
    expect(
      fuera,
      'Envuelve la pantalla en <Pantalla ancho="normal" | "amplio"> (src/ui/Pantalla.tsx) y borra su regla de página.',
    ).toEqual([])
  })

  it('Pantalla es el contenedor de las container queries', () => {
    const pantalla = ARCHIVOS.find(({ nombre }) => nombre === PANTALLA)
    expect(pantalla, `falta ${PANTALLA}`).toBeDefined()
    expect(pantalla?.texto).toMatch(new RegExp(`container:\\s*${CONTENEDOR_PANTALLA}\\s*/\\s*inline-size`))
    expect(pantalla?.texto).toContain('var(--ancho-pantalla)')
    expect(pantalla?.texto).toContain('var(--ancho-pantalla-amplia)')
  })

  it('@media con anchos solo en el armazón, y en em', () => {
    const problemas = sinPendientes().flatMap(({ nombre, texto }) =>
      mediaDeTamano(texto).flatMap((condicion) => {
        if (!ARMAZON.has(nombre)) {
          return [
            `${nombre} → @media ${condicion}: usa @container ${CONTENEDOR_PANTALLA} (max-width: …) con un corte de src/ui/cortes.ts`,
          ]
        }
        return /\d(?:px|rem)\b/.test(condicion)
          ? [`${nombre} → @media ${condicion}: el armazón mide la ventana en em (16px = 1em)`]
          : []
      }),
    )
    expect(problemas).toEqual([])
  })

  it('cada @container usa el contenedor pantalla y un corte de src/ui/cortes.ts', () => {
    const validos = new Set<string>(Object.values(CORTES))
    const problemas = sinPendientes().flatMap(({ nombre, texto }) =>
      [...texto.matchAll(/@container\s+([^{]+)\{/g)].flatMap((m) => {
        const condicion = m[1].trim()
        const forma = new RegExp(`^${CONTENEDOR_PANTALLA}\\s+\\((?:max|min)-width:\\s*([\\d.]+rem)\\)$`).exec(
          condicion,
        )
        if (!forma)
          return [
            `${nombre} → @container ${condicion}: escribe @container ${CONTENEDOR_PANTALLA} (max-width: <corte>)`,
          ]
        return validos.has(forma[1])
          ? []
          : [
              `${nombre} → ${forma[1]} no es un corte; usa uno de src/ui/cortes.ts (${[...validos].join(', ')}) o agrégalo allí y al ADR-069`,
            ]
      }),
    )
    expect(problemas).toEqual([])
  })

  it('en pantalla angosta (28rem) ningún CSS fija múltiples columnas sin auto-fit/auto-fill', () => {
    const problemas = sinPendientes().flatMap(({ nombre, texto }) =>
      bloquesContainer(texto, CORTES.angosta).flatMap((bloque) =>
        declaraciones(bloque)
          .filter(
            ({ propiedad, valor }) => propiedad === 'grid-template-columns' && fijaVariasColumnas(valor),
          )
          .map(({ valor }) => `${nombre} → grid-template-columns: ${valor}`),
      ),
    )
    expect(
      problemas,
      'Usa repeat(auto-fit, minmax(min(…, 100%), 1fr)) para que pase a 1 columna con letra Muy grande en 375 px.',
    ).toEqual([])
  })

  it('el marco de foco es uno solo: outline con var(--contorno-foco) o none', () => {
    // El Asistente es del arquitecto: lo pasa al token cuando toque esa hoja (Orden 15)
    const ajenos = new Set(['componentes/asistente/Asistente.module.css'])
    const sueltos = ARCHIVOS.filter(({ nombre }) => !ajenos.has(nombre)).flatMap(({ nombre, texto }) =>
      declaraciones(texto)
        .filter(({ propiedad, valor }) =>
          propiedad === 'outline'
            ? !/^(?:none|var\(--contorno-foco\))$/.test(valor.trim())
            : propiedad === 'outline-offset' && !valor.includes('var('),
        )
        .map(({ propiedad, valor }) => `${nombre}: ${propiedad}: ${valor.trim()}`),
    )
    expect(
      sueltos,
      'Usa outline: var(--contorno-foco) y outline-offset: var(--separacion-foco) (tokens-producto.css)',
    ).toEqual([])
  })

  it('la lista de pendientes del arquitecto no guarda archivos ya migrados', () => {
    const yaLimpios = ARCHIVOS.filter(({ nombre }) => PENDIENTES_DEL_ARQUITECTO.has(nombre))
      .filter(({ texto }) => !/\.pantalla\b/.test(texto) && !/@media[^{]*\dpx/.test(texto))
      .map(({ nombre }) => nombre)
    expect(yaLimpios, 'Ya cumple: quítalo de PENDIENTES_DEL_ARQUITECTO en este test').toEqual([])
  })
})
