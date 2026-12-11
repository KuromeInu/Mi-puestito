import { describe, expect, it } from 'vitest'
import type { RedCable } from '../../api/contrato'
import { textoAvisoCertificado } from './AvisoCertificado'

const lan = (cambios: Partial<RedCable>): RedCable => ({
  modo: 'lan',
  nombre: 'puesto.ejemplo.pe',
  certificado_vence_en_dias: 60,
  certificado_por_vencer: false,
  ...cambios,
})

describe('aviso del certificado del puesto (ADR-067)', () => {
  it('en una sola PC nunca aparece', () => {
    expect(textoAvisoCertificado(null)).toBeNull()
    expect(
      textoAvisoCertificado({
        modo: 'local',
        nombre: null,
        certificado_vence_en_dias: null,
        certificado_por_vencer: false,
      }),
    ).toBeNull()
  })

  it('con el certificado al día no molesta', () => {
    expect(textoAvisoCertificado(lan({}))).toBeNull()
  })

  it('dice en cuántos días vence y qué hacer', () => {
    const texto = textoAvisoCertificado(lan({ certificado_vence_en_dias: 9, certificado_por_vencer: true }))
    expect(texto).toContain('en 9 días')
    expect(texto).toContain('internet')
    expect(
      textoAvisoCertificado(lan({ certificado_vence_en_dias: 1, certificado_por_vencer: true })),
    ).toContain('mañana')
    expect(
      textoAvisoCertificado(lan({ certificado_vence_en_dias: 0, certificado_por_vencer: true })),
    ).toContain('vence hoy')
  })

  it('si no se puede leer el certificado también avisa', () => {
    expect(
      textoAvisoCertificado(lan({ certificado_vence_en_dias: null, certificado_por_vencer: true })),
    ).toContain('No se pudo leer')
  })
})
