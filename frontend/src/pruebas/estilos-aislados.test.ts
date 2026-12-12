import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generarIconosEnMemoria } from '../scripts/iconos'

/**
 * Fase 2: "Cuando Ventas traiga su propio .card, uno reestilará al otro en
 * silencio". Regla: cada módulo usa CSS Modules (*.module.css); el único CSS
 * global es el reset de estilos-base.css. Y ningún color "a mano": solo tokens de
 * docs/design-system/ (tokens/tokens.css generado + producto/tokens-producto.css, ADR-050).
 *
 * Además, la limpieza de la Orden 4 (ADR-068) dejó el Design System con UNA sola
 * forma de nombrar cada cosa. Estos tests lo controlan: si un color reaparece
 * escrito a mano en cualquier parte del frontend (CSS, HTML, config de build,
 * PNG de la PWA), falla. Antes se descubría en pantalla; ahora falla el test.
 */

const RAIZ = join(__dirname, '..', '..') // frontend/
const SRC = join(RAIZ, 'src')
const DISENO = join(RAIZ, '..', 'docs', 'design-system')
const ARCHIVOS_DE_TOKENS = [
  join(DISENO, 'tokens', 'tokens.css'),
  join(DISENO, 'producto', 'tokens-producto.css'),
]
const GLOBALES_PERMITIDOS = ['estilos-base.css']

/** Archivos con literales permitidos: los íconos de public (los genera la
 *  plantilla SVG desde los tokens) y el propio generador. */
const CON_LITERALES_PERMITIDOS = new Set([
  join(RAIZ, 'public', 'icono.svg'),
  join(RAIZ, 'public', 'pwa-192.png'),
  join(RAIZ, 'public', 'pwa-512.png'),
  join(RAIZ, 'public', 'apple-touch-icon.png'),
  join(RAIZ, 'public', 'icono.ico'),
  join(SRC, 'scripts', 'iconos.ts'),
])

function leer(ruta: string): string {
  return readFileSync(ruta, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Todo archivo de src/ que el frontend construye o ejecuta. */
function archivosDeSrc(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true })
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .flatMap((entrada) => {
      const ruta = join(carpeta, entrada.name)
      if (entrada.isDirectory()) return archivosDeSrc(ruta)
      return /\.(css|html|ts|tsx)$/.test(entrada.name) ? [ruta] : []
    })
}

/** Todo lo que entra al bundle o al build, con su ruta. */
function archivosFrontend(): string[] {
  return [...archivosDeSrc(SRC), join(RAIZ, 'index.html'), join(RAIZ, 'vite.config.ts')]
}

/** Colores "a mano" sin ambigüedad: #hex, rgb(a), hsl(a). */
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/

/** Nombres de color de CSS. Solo cuentan en posición de VALOR de una propiedad
 *  de color: la palabra "red" en un texto ("sin red") no es un color. */
const NOMBRES_DE_COLOR =
  'aqua|black|blue|fuchsia|gray|grey|green|lime|maroon|navy|olive|purple|red|silver|teal|white|yellow'
const COLOR_POR_NOMBRE_EN_CSS = new RegExp(
  `(?:^|[;{])\\s*(?:color|background|background-color|border(?:-[a-z]+)?-color|border|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color)\\s*:[^;}]*\\b(?:${NOMBRES_DE_COLOR})\\b`,
  'i',
)
const COLOR_POR_NOMBRE_EN_TSX = new RegExp(
  `style=\\{\\{[^}]*\\b(?:color|background|backgroundColor|borderColor|fill|stroke|outlineColor)\\s*:\\s*['"\`](?:${NOMBRES_DE_COLOR})['"\`]`,
  'i',
)

/** ¿El archivo tiene un color escrito a mano? */
function tieneColorLiteral(ruta: string): boolean {
  const texto = leer(ruta)
  if (COLOR_LITERAL.test(texto)) return true
  if (ruta.endsWith('.css')) return COLOR_POR_NOMBRE_EN_CSS.test(texto)
  if (ruta.endsWith('.tsx')) return COLOR_POR_NOMBRE_EN_TSX.test(texto)
  return false
}

describe('estilos aislados por módulo', () => {
  it('no hay CSS global salvo el reset', () => {
    const globales = archivosDeSrc(SRC)
      .filter((ruta) => ruta.endsWith('.css') && !ruta.endsWith('.module.css'))
      .map((ruta) => relative(SRC, ruta).replaceAll('\\', '/'))
    expect(globales).toEqual(GLOBALES_PERMITIDOS)
  })

  it('ningún CSS escribe colores a mano', () => {
    const conColores = archivosDeSrc(SRC)
      .filter((ruta) => ruta.endsWith('.css'))
      .filter((ruta) => tieneColorLiteral(ruta))
      .map((ruta) => relative(SRC, ruta))
    expect(conColores).toEqual([])
  })

  it('nada en el frontend escribe colores a mano (fuera de los íconos generados)', () => {
    const conColores = archivosFrontend()
      .filter((ruta) => !CON_LITERALES_PERMITIDOS.has(ruta))
      .filter((ruta) => tieneColorLiteral(ruta))
      .map((ruta) => `${relative(RAIZ, ruta)} (el color va en docs/design-system/)`)
    expect(conColores).toEqual([])
  })

  it('el HTML no arrastra colores literales', () => {
    const html = leer(join(RAIZ, 'index.html'))
    // %COLOR_ACCION% es el marcador que vite.config.ts reemplaza al construir:
    // mientras esté sin reemplazar, no hay ningún hex colado a mano.
    expect(html.match(COLOR_LITERAL)).toBeNull()
    expect(html).toContain('%COLOR_ACCION%')
  })

  it('vite.config.ts no trae colores literales', () => {
    const config = leer(join(RAIZ, 'vite.config.ts'))
    expect(config.match(COLOR_LITERAL)).toBeNull()
  })

  it('ningún componente mete colores en style="" que el CSS Module no controla', () => {
    const conLiteral = archivosDeSrc(SRC)
      .filter((ruta) => ruta.endsWith('.tsx'))
      .filter((ruta) => COLOR_POR_NOMBRE_EN_TSX.test(leer(ruta)))
      .map((ruta) => relative(SRC, ruta))
    expect(conLiteral).toEqual([])
  })

  it('todo token que usa un CSS existe en el sistema de diseño', () => {
    const definidos = new Set(
      ARCHIVOS_DE_TOKENS.flatMap((ruta) =>
        [...readFileSync(ruta, 'utf8').matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]),
      ),
    )
    const faltan = archivosDeSrc(SRC)
      .filter((ruta) => ruta.endsWith('.css'))
      .flatMap((ruta) => {
        const texto = readFileSync(ruta, 'utf8')
        // Un módulo puede declarar sus propias variables locales: también cuentan como definidas
        const locales = new Set([...texto.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]))
        return [...texto.matchAll(/var\((--[\w-]+)/g)]
          .map((m) => m[1])
          .filter((nombre) => !definidos.has(nombre) && !locales.has(nombre))
          .map((nombre) => `${relative(SRC, ruta)}: ${nombre}`)
      })
    expect([...new Set(faltan)]).toEqual([])
  })

  it('tokens-producto.css no repite VALORES DE COLOR: dos variables de color distintas no valen lo mismo', () => {
    const texto = readFileSync(join(DISENO, 'producto', 'tokens-producto.css'), 'utf8')
    // Solo variables que son colores (tinte, sombra, velo, borde)
    const colores = [...texto.matchAll(/(--(?:tinte|sombra|velo|borde)[\w-]*)\s*:\s*([^;]+);/g)].map(
      (m) => [m[1], m[2].trim()] as [string, string],
    )
    const repetidos: string[] = []
    for (const [nombre, valor] of colores) {
      const gemela = colores.find(([otro, mismo]) => otro !== nombre && mismo === valor)
      if (gemela && gemela[0] < nombre) repetidos.push(`${nombre} == ${gemela[0]} (${valor})`)
    }
    expect(repetidos).toEqual([])
  })

  it('tokens.json no vuelve a declarar alias (ADR-068: un nombre por significado)', () => {
    const json = readFileSync(join(DISENO, 'tokens', 'tokens.json'), 'utf8')
    // La extensión pe.proyectos-ia.alias creaba un SEGUNDO nombre de variable
    // para cada color (--primario además de --color-accion). Se quitaron.
    expect(json).not.toContain('alias')
  })

  // Un token de sombra se usa como `box-shadow: var(--sombra-*)`: si solo trae
  // el color, la sombra desaparece sin que ningún test de color lo note.
  it('cada --sombra-* trae su geometría (offsets), no solo el color', () => {
    const texto = readFileSync(join(DISENO, 'producto', 'tokens-producto.css'), 'utf8')
    const sombras = [...texto.matchAll(/(--sombra-[\w-]*)\s*:\s*([^;]+);/g)].map(
      (m) => [m[1], m[2].trim()] as [string, string],
    )
    expect(sombras.length).toBeGreaterThan(0)
    const malFormadas = sombras
      .filter(([, valor]) => {
        // box-shadow: <x> <y> [blur] [spread] [color]: mínimo dos medidas
        const medidas = valor.match(/\b\d+(?:\.\d+)?(?:px|rem|em)\b/g) ?? []
        const tieneColor = /(?:color-mix|var\(--color-|#[0-9a-fA-F]{3,8}|rgba?\()/.test(valor)
        return medidas.length < 2 || !tieneColor
      })
      .map(([nombre, valor]) => `${nombre}: ${valor}`)
    expect(malFormadas).toEqual([])
  })

  it('ningún CSS escribe la geometría de una sombra a mano', () => {
    const aMano = archivosDeSrc(SRC)
      .filter((ruta) => ruta.endsWith('.css'))
      .flatMap((ruta) => {
        const texto = readFileSync(ruta, 'utf8')
        return [...texto.matchAll(/box-shadow\s*:\s*([^;}]+)/g)]
          .map((m) => m[1].trim())
          .filter((valor) => valor !== 'none' && !/^var\(--sombra-[\w-]+\)$/.test(valor))
          .map((valor) => `${relative(SRC, ruta)}: ${valor}`)
      })
    expect(aMano).toEqual([])
  })

  it('los íconos de public salen de los tokens (nada desactualizado)', () => {
    const generados = generarIconosEnMemoria()
    expect(generados.svg.match(COLOR_LITERAL)?.length).toBeGreaterThan(0)

    function getPng(tam: number): Buffer {
      const b = generados.pngs.get(tam)
      if (!b) throw new Error(`png ${tam} no generado`)
      return b
    }

    for (const [nombre, bytes] of [
      ['pwa-192.png', getPng(192)],
      ['pwa-512.png', getPng(512)],
      ['apple-touch-icon.png', getPng(180)],
      ['icono.ico', generados.ico],
      ['icono.svg', Buffer.from(generados.svg, 'utf8')],
    ] as const) {
      const enDisco = readFileSync(join(RAIZ, 'public', nombre))
      expect(
        Buffer.from(enDisco).equals(Buffer.from(bytes)),
        `${nombre} no está al día con los tokens (npm run iconos)`,
      ).toBe(true)
    }
    // Generar los PNG en memoria tarda ~3 s y con la suite completa pasa de 5 s: margen propio
  }, 20_000)
})
