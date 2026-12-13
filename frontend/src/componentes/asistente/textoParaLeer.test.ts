import { describe, expect, it } from 'vitest'
import { textoParaLeer } from './textoParaLeer'

describe('lo que lee la voz (owner, 2026-12-12)', () => {
  it.each([
    ['Toca «Guardar orden».', 'Toca Guardar orden.'],
    ['¿Te la guardo? Dime "sí".', 'Te la guardo? Dime sí.'],
    ['¡Listo!', 'Listo!'],
    ['Vendiste S/ 485.50 hoy.', 'Vendiste 485 soles con 50 céntimos hoy.'],
    ['Son S/ 2.00.', 'Son 2 soles.'],
    ['Cuesta S/1.00', 'Cuesta 1 sol.'],
    ['Vuelto: S/ 0.50', 'Vuelto: 50 céntimos.'],
    ['Te deben S/ 1,250.5', 'Te deben 1250 soles con 50 céntimos.'],
    ['**Nuevo producto**: el nombre (por ejemplo, queso).', 'Nuevo producto: el nombre, por ejemplo, queso.'],
    ['Necesitas:\n1. El nombre\n2. El precio', 'Necesitas: El nombre. El precio.'],
    ['- Arroz\n- Azúcar', 'Arroz. Azúcar.'],
    ['Cobra con Yape/Plin', 'Cobra con Yape o Plin.'],
    ['Lleva 0.5 kg de arroz', 'Lleva 0,5 kilos de arroz.'],
    ['Listo 👍', 'Listo.'],
    ['Señora Berta · S/ 2.10', 'Señora Berta, 2 soles con 10 céntimos.'],
  ])('%j → %j', (entrada, esperado) => {
    expect(textoParaLeer(entrada)).toBe(esperado)
  })

  it('nunca deja símbolos que la voz diría en voz alta', () => {
    const leido = textoParaLeer('«¿Qué?» "¡Sí!" (S/ 3.50) **ok** → listo… # fin')
    expect(leido).not.toMatch(/[«»"“”¿¡*#()→…]|S\//)
  })
})
