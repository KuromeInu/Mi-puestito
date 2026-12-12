import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Auditora o5-03: en una tarjeta angosta el monto se partía "S/ 485.5" / "0". */
describe('un monto nunca se parte en dos líneas', () => {
  const css = readFileSync(join(__dirname, 'ui.module.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const regla = (clase: string) => new RegExp(`\\.${clase}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''

  it('.monto no deja partir el número', () => {
    expect(regla('monto'), 'Monto lleva white-space: nowrap').toMatch(/white-space:\s*nowrap/)
    expect(regla('monto'), 'overflow-wrap: anywhere parte "485.50" por la mitad').not.toMatch(/overflow-wrap/)
  })

  it('el monto grande baja de tamaño cuando la pantalla es angosta, en vez de desbordar', () => {
    expect(regla('montoGrande')).toMatch(
      /font-size:\s*clamp\(var\(--tam-monto-orden\),\s*[\d.]+cqi,\s*var\(--tam-monto\)\)/,
    )
  })
})
