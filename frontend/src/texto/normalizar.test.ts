import { describe, expect, it } from 'vitest'
import { contiene, normalizar } from './normalizar'

describe('normalizar (buscadores sin tildes)', () => {
  it.each([
    ['María Pérez', 'maria perez'],
    ['  JOSÉ   Ángel ', 'jose angel'],
    ['Señora Ñañez', 'senora nanez'],
    ['Doña Güera', 'dona guera'],
    ['', ''],
  ])('%s → %s', (texto, esperado) => {
    expect(normalizar(texto)).toBe(esperado)
  })

  it('contiene: busca sin tildes ni mayúsculas, y lo vacío encuentra todo', () => {
    expect(contiene('Sra. María Pérez', 'maria')).toBe(true)
    expect(contiene('Sra. María Pérez', 'PEREZ')).toBe(true)
    expect(contiene('Sra. María Pérez', 'mária   pé')).toBe(true)
    expect(contiene('Sra. María Pérez', 'juana')).toBe(false)
    expect(contiene('Lo que sea', '  ')).toBe(true)
  })
})
