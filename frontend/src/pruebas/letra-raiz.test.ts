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
  it.each(['html', 'html[data-letra="grande"]', 'html[data-letra="muygrande"]'])(
    '%s se adapta a la pantalla y nunca está fija en px',
    (selector) => {
      const valor = raiz(selector)
      expect(valor, `falta font-size en ${selector}`).toBeTruthy()
      expect(valor).toMatch(/^clamp\(/)
      expect(valor).toMatch(/vw/)
      expect(valor).not.toMatch(/px/)
    },
  )

  it('en un teléfono Normal ronda 16 px y en laptop llega a 20 px', () => {
    // clamp(min, base + k·vw, max) con 1rem = 16 px
    const [min, base, k, max] = ((raiz('html') ?? '').match(/[\d.]+/g) ?? []).map(Number)
    const enPx = (ancho: number) => Math.min(max * 16, Math.max(min * 16, base * 16 + (k * ancho) / 100))
    expect(enPx(375)).toBeLessThanOrEqual(17)
    expect(enPx(1366)).toBe(20)
  })
})
