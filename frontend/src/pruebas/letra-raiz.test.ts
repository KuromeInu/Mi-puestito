import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * La letra de la raíz se adapta a la pantalla (pedido del owner, 2026-12-12): en un teléfono
 * la UI no puede verse gigante. Toda la UI está en rem, así que basta con que la raíz no sea
 * un número fijo en px: parte de 1rem (la letra que eligió la persona) y crece con el ancho.
 */
const TOKENS = join(__dirname, '..', '..', '..', 'docs', 'design-system', 'producto', 'tokens-producto.css')
const css = readFileSync(TOKENS, 'utf-8')

const raiz = (selector: string) =>
  css.match(
    new RegExp(`^${selector.replace(/[[\]"=]/g, (c) => `\\${c}`)}\\s*\\{\\s*font-size:\\s*([^;]+);`, 'm'),
  )?.[1]

describe('letra de la raíz', () => {
  it('«Mi letra» es la del teléfono o computadora: 100 %, nunca un px fijo (owner, 2026-12-12)', () => {
    expect(raiz('html')).toBe('100%')
  })

  it.each(['html[data-letra="grande"]', 'html[data-letra="muygrande"]', 'html[data-letra="extragrande"]'])(
    '%s parte de la letra del equipo, crece con la pantalla y nunca está fija en px',
    (selector) => {
      const valor = raiz(selector)
      expect(valor, `falta font-size en ${selector}`).toBeTruthy()
      expect(valor).toMatch(/^clamp\(/)
      expect(valor).toMatch(/vw/)
      expect(valor).not.toMatch(/px/)
    },
  )

  it('cada nivel es más grande que el anterior, en el teléfono y en la laptop', () => {
    // clamp(min, base + k·vw, max) con 1rem = 16 px
    const enPx = (selector: string, ancho: number) => {
      const [min, base, k, max] = ((raiz(selector) ?? '').match(/[\d.]+/g) ?? []).map(Number)
      return Math.min(max * 16, Math.max(min * 16, base * 16 + (k * ancho) / 100))
    }
    for (const ancho of [375, 1366]) {
      const tamanos = ['grande', 'muygrande', 'extragrande'].map((t) =>
        enPx(`html[data-letra="${t}"]`, ancho),
      )
      expect(tamanos[0]).toBeGreaterThan(16)
      expect(tamanos[1]).toBeGreaterThan(tamanos[0])
      expect(tamanos[2]).toBeGreaterThan(tamanos[1])
    }
    expect(enPx('html[data-letra="extragrande"]', 375)).toBeLessThanOrEqual(20.5)
  })
})
