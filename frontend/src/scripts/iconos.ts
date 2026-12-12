#!/usr/bin/env node
/** Genera los íconos PWA desde la plantilla SVG + tokens.css (ADR-068).
 *  - Lee docs/design-system/tokens/tokens.css para obtener los valores hex de --color-fondo, --color-accion, --color-aviso, --color-peligro, --color-superficie
 *  - Sustituye %COLOR_FONDO%, %COLOR_ACCION%, %COLOR_AVISO%, %COLOR_PELIGRO%, %COLOR_SUPERFICIE% en docs/design-system/producto/assets/icono.plantilla.svg
 *  - Renderiza con @resvg/resvg-js y escribe: frontend/public/icono.svg, pwa-192.png, pwa-512.png, apple-touch-icon.png, icono.ico (multi-PNG)
 *  - No borra nada: sobrescribe en las mismas rutas.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Rutas (desde frontend/src/scripts/)
const RAIZ = resolve(__dirname, '..', '..', '..')
const PLANTILLA = join(RAIZ, 'docs', 'design-system', 'producto', 'assets', 'icono.plantilla.svg')
const TOKENS_CSS = join(RAIZ, 'docs', 'design-system', 'tokens', 'tokens.css')
const PUBLIC = join(RAIZ, 'frontend', 'public')

/** Obtiene el color requerido o lanza: ADR-068 prohíbe respaldo "a mano". */
function requerido(mapa: Map<string, string>, clave: string): string {
  const v = mapa.get(clave)
  if (!v) throw new Error(`tokens/tokens.css no define ${clave}`)
  return v
}

// Leer tokens.css y extraer colores
function leerTokensCss(ruta: string): Map<string, string> {
  const texto = readFileSync(ruta, 'utf8')
  const mapa = new Map<string, string>()
  const re = /(--[\w-]+)\s*:\s*#([0-9A-Fa-f]{6});/g
  let m: RegExpExecArray | null
  while ((m = re.exec(texto))) {
    mapa.set(m[1], '#' + m[2])
  }
  return mapa
}

// Leer plantilla y sustituir marcadores.
// Si un color no está en tokens.css, el script falla: no hay respaldo "a mano"
// (ADR-068: el Design System es la única fuente de color).
function procesarPlantilla(ruta: string, colores: Map<string, string>): string {
  let svg = readFileSync(ruta, 'utf8')
  const sustituciones: [string, string][] = [
    ['%COLOR_FONDO%', requerido(colores, '--color-fondo')],
    ['%COLOR_ACCION%', requerido(colores, '--color-accion')],
    ['%COLOR_AVISO%', requerido(colores, '--color-aviso')],
    ['%COLOR_PELIGRO%', requerido(colores, '--color-peligro')],
    ['%COLOR_SUPERFICIE%', requerido(colores, '--color-superficie')],
  ]
  for (const [marcador, valor] of sustituciones) {
    svg = svg.replaceAll(marcador, valor)
  }
  return svg
}

// Renderizar SVG a PNG con resvg
function renderizarPng(svg: string, ancho: number): Buffer {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: ancho } })
  return resvg.render().asPng()
}

// Crear ICO multi-tamaño a partir de PNGs (Vista+)
// Formato ICO: ICONDIR (6) + n*ICONDIRENTRY (16) + datos de cada imagen PNG
function crearIco(pngs: Map<number, Buffer>): Buffer {
  const tamanos = Array.from(pngs.keys()).sort((a, b) => a - b)
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)           // reserved
  header.writeUInt16LE(1, 2)           // type 1 = ICO
  header.writeUInt16LE(tamanos.length, 4) // count
  
  const entradas: Buffer[] = []
  let offset = 6 + 16 * tamanos.length
  const imagenes: Buffer[] = []
  
  for (const tam of tamanos) {
    const png = pngs.get(tam)
    if (!png) throw new Error(`png ${tam} no encontrado para el ico`)
    const entrada = Buffer.alloc(16)
    // En ICO, 0 significa 256
    const w = tam === 256 ? 0 : tam
    const h = tam === 256 ? 0 : tam
    entrada.writeUInt8(w, 0)           // width (0 = 256)
    entrada.writeUInt8(h, 1)           // height (0 = 256)
    entrada.writeUInt8(0, 2)           // color count
    entrada.writeUInt8(0, 3)           // reserved
    entrada.writeUInt16LE(1, 4)        // planes
    entrada.writeUInt16LE(32, 6)       // bits per pixel
    entrada.writeUInt32LE(png.length, 8) // size in bytes
    entrada.writeUInt32LE(offset, 12)  // offset
    entradas.push(entrada)
    imagenes.push(png)
    offset += png.length
  }
  
  return Buffer.concat([header, ...entradas, ...imagenes])
}

// Lógica pura exportable para tests (regenerar en memoria y comparar)
export function generarIconosEnMemoria(): {
  svg: string
  pngs: Map<number, Buffer>
  ico: Buffer
} {
  const colores = leerTokensCss(TOKENS_CSS)
  const svg = procesarPlantilla(PLANTILLA, colores)
  
  const pngs = new Map<number, Buffer>([
    [16, renderizarPng(svg, 16)],
    [32, renderizarPng(svg, 32)],
    [48, renderizarPng(svg, 48)],
    [180, renderizarPng(svg, 180)],
    [192, renderizarPng(svg, 192)],
    [512, renderizarPng(svg, 512)],
  ])

  const getPng = (tam: number) => {
    const b = pngs.get(tam)
    if (!b) throw new Error(`png ${tam} no generado`)
    return b
  }

  const ico = crearIco(new Map([
    [16, getPng(16)],
    [32, getPng(32)],
    [48, getPng(48)],
    [256, getPng(512)],
  ]))
  
  return { svg, pngs, ico }
}

function main() {
  const { svg, pngs, ico } = generarIconosEnMemoria()

  const png = (tam: number) => {
    const b = pngs.get(tam)
    if (!b) throw new Error(`png ${tam} no generado`)
    return b
  }

  // icono.svg (512x512, viewBox intacto)
  writeFileSync(join(PUBLIC, 'icono.svg'), svg)
  console.log('✓ icono.svg')

  // PNGs para PWA
  writeFileSync(join(PUBLIC, 'pwa-192.png'), png(192))
  writeFileSync(join(PUBLIC, 'pwa-512.png'), png(512))
  writeFileSync(join(PUBLIC, 'apple-touch-icon.png'), png(180))
  console.log('✓ pwa-192.png, pwa-512.png, apple-touch-icon.png')

  // icono.ico
  writeFileSync(join(PUBLIC, 'icono.ico'), ico)
  console.log('✓ icono.ico')

  console.log('Íconos generados en', PUBLIC)
}

// Solo ejecuta main si es el entry point
if (import.meta.url === pathToFileURL(__filename).href) {
  main()
}
