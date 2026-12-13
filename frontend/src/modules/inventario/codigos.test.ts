import { describe, expect, it } from 'vitest'
import {
  digitoControlEan13,
  esCodigoInterno,
  esEan13Valido,
  generarCodigoInterno,
  patronBarrasCode128B,
  patronBarrasEan13,
  siguienteCodigoInterno,
} from './codigos'

describe('códigos internos y patrones de barras', () => {
  it('calcula dígito de control EAN-13 y valida códigos 200', () => {
    expect(digitoControlEan13('200000000001')).toBe('5')
    expect(esEan13Valido('2000000000015')).toBe(true)
    expect(esEan13Valido('2000000000018')).toBe(false)
    expect(esCodigoInterno('2000000000015')).toBe(true)
    expect(esCodigoInterno('7750123456789')).toBe(false)
  })

  it('genera códigos correlativos sin repetir los existentes', () => {
    const lote = generarCodigoInterno(['2000000000015', '77501234'], 3)
    expect(lote).toEqual(['2000000000022', '2000000000039', '2000000000046'])
    expect(lote.every((c) => esCodigoInterno(c))).toBe(true)
    expect(siguienteCodigoInterno(lote)).toBe('2000000000053')
  })

  it('arma patrones EAN-13 de 95 módulos y Code 128B para respaldo', () => {
    const bits = patronBarrasEan13('2000000000015')
    expect(bits).not.toBeNull()
    expect(bits?.length).toBe(95)
    expect(bits?.startsWith('101')).toBe(true)
    expect(bits?.endsWith('101')).toBe(true)

    const c128 = patronBarrasCode128B('MP-ITEM-01')
    expect(c128).not.toBeNull()
    expect(c128?.startsWith('11010010000')).toBe(true) // Start Code B
    expect(c128?.endsWith('1100011101011')).toBe(true) // Stop
  })
})
