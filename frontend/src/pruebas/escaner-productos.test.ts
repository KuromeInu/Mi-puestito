import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Pedido del owner: donde se elige o se escribe un producto, se puede escanear su código
 * (perifericos/EscanearProducto o EscanearCodigo). Este test recorre los <Campo> de producto
 * y falla si después del campo, antes del siguiente <Campo>, no hay un botón de escáner.
 * El botón solo se dibuja donde el navegador trae lector (D-30).
 */

const SRC = join(__dirname, '..')

/** Campos de producto: por su etiqueta o su data-ai-id */
const ES_DE_PRODUCTO = /\bproducto\b|\.sustituto|\.item-nombre/i

/** Del arquitecto (Orden 6): lo agrega él al borrador del Asistente */
const AJENOS = new Set(['modules/ventas/BorradorAsistente.tsx'])

function componentes(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name)
    if (entrada.isDirectory()) return componentes(ruta)
    return entrada.name.endsWith('.tsx') && !entrada.name.includes('.test.') ? [ruta] : []
  })
}

/** Cada campo de producto del archivo, con si tiene escáner después */
function camposDeProducto(texto: string): { nombres: string; conEscaner: boolean }[] {
  const campos = [...texto.matchAll(/<Campo\b([\s\S]*?)\/>/g)]
  return campos.flatMap((campo, i) => {
    const atributos = campo[1]
    const etiqueta = /etiqueta=(?:"([^"]*)"|\{`([^`]*)`\})/.exec(atributos)
    const aiId = /aiId=(?:"([^"]*)"|\{`([^`]*)`\})/.exec(atributos)
    const nombres = [etiqueta?.[1], etiqueta?.[2], aiId?.[1], aiId?.[2]].filter(Boolean).join(' ')
    if (!ES_DE_PRODUCTO.test(nombres)) return []
    const desde = (campo.index ?? 0) + campo[0].length
    const hasta = campos[i + 1]?.index ?? texto.length
    return [{ nombres, conEscaner: /<Escanear(?:Producto|Codigo)\b/.test(texto.slice(desde, hasta)) }]
  })
}

function camposSinEscaner(texto: string): string[] {
  return camposDeProducto(texto)
    .filter((campo) => !campo.conEscaner)
    .map((campo) => campo.nombres)
}

describe('escanear donde se elige un producto (pedido del owner)', () => {
  it('cada campo de producto ofrece escanear su código', () => {
    const faltan = componentes(SRC).flatMap((ruta) => {
      const nombre = relative(SRC, ruta).replaceAll('\\', '/')
      if (AJENOS.has(nombre)) return []
      return camposSinEscaner(readFileSync(ruta, 'utf8')).map((campo) => `${nombre}: ${campo}`)
    })
    expect(
      faltan,
      'Pon <EscanearProducto> (modules/perifericos) justo después de ese campo de producto',
    ).toEqual([])
  })

  it('el detector encuentra los campos de producto conocidos (Ventas, Compras, Inventario, Gestión)', () => {
    const encontrados = componentes(SRC).flatMap((ruta) => camposDeProducto(readFileSync(ruta, 'utf8')))
    expect(encontrados.length).toBeGreaterThanOrEqual(5)
  })

  it('el detector reconoce un campo de producto sin escáner', () => {
    const sin = '<Campo id="x" aiId="v.producto" etiqueta="Producto" valor={a} alCambiar={b} />'
    expect(camposSinEscaner(sin)).toHaveLength(1)
    expect(camposSinEscaner(`${sin}<EscanearProducto aiId="v.esc" productos={p} alEncontrar={f} />`)).toEqual(
      [],
    )
  })
})
