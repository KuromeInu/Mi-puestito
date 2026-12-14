import { describe, expect, it } from 'vitest'
import { esCodigoProductoInterno, esCodigoStand, validarCodigoParaTipo } from './validarCodigo'

describe('validación de código de stand vs. producto', () => {
  it('reconoce códigos QR y cortos de stand o estante', () => {
    expect(esCodigoStand('MP-UB-0001')).toBe(true)
    expect(esCodigoStand(' mp-ub-0012 ')).toBe(true)
    expect(esCodigoStand('P1')).toBe(true)
    expect(esCodigoStand('P2-E03')).toBe(true)
    expect(esCodigoStand('7751271011693')).toBe(false)
    expect(esCodigoStand('2000000000015')).toBe(false)
  })

  it('reconoce códigos internos de producto sin confundirlos con stands', () => {
    expect(esCodigoProductoInterno('2000000000015')).toBe(true)
    expect(esCodigoProductoInterno('MP-UB-0001')).toBe(false)
    expect(esCodigoProductoInterno('7751271011693')).toBe(false)
  })

  it('bloquea la inserción cruzada según el tipo esperado', () => {
    expect(validarCodigoParaTipo('MP-UB-0001', 'producto')).toContain('stand o puesto')
    expect(validarCodigoParaTipo('P1-E01', 'producto')).toContain('stand o puesto')
    expect(validarCodigoParaTipo('7751271011693', 'producto')).toBeNull()

    expect(validarCodigoParaTipo('7751271011693', 'stand')).toContain('producto')
    expect(validarCodigoParaTipo('MP-UB-0001', 'stand')).toBeNull()
    expect(validarCodigoParaTipo('P2', 'stand')).toBeNull()

    expect(validarCodigoParaTipo('MP-UB-0001', 'cualquiera')).toBeNull()
    expect(validarCodigoParaTipo('7751271011693', 'cualquiera')).toBeNull()
  })
})
