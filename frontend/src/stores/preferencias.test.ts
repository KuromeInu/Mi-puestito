import { beforeEach, describe, expect, it } from 'vitest'
import { CLAVE_DISPOSITIVO, clavePerfil, usePreferencias } from './preferencias'

/** Vuelve al estado de una tablet recién encendida, sin nadie adentro. */
function reiniciar() {
  localStorage.clear()
  usePreferencias.getState().usarPerfil(null, null)
  usePreferencias.setState({ tamanoLetra: 'normal', menuCompleto: null, elegidaEnIngreso: false })
  delete document.documentElement.dataset.letra
  localStorage.clear()
}

describe('preferencias guardadas en el dispositivo por proyecto y usuario (Orden 13)', () => {
  beforeEach(reiniciar)

  it('arranca en Normal (sin atributo data-letra) y con el menú automático', () => {
    expect(usePreferencias.getState().tamanoLetra).toBe('normal')
    expect(usePreferencias.getState().menuCompleto).toBeNull()
    expect(document.documentElement.dataset.letra).toBeUndefined()
  })

  it('al elegir "Muy grande" escribe data-letra en <html>; volver a Normal lo quita', () => {
    usePreferencias.getState().cambiarTamanoLetra('muygrande')
    expect(document.documentElement.dataset.letra).toBe('muygrande')
    usePreferencias.getState().cambiarTamanoLetra('normal')
    expect(document.documentElement.dataset.letra).toBeUndefined()
  })

  it('la letra y el menú de cada persona se guardan en localStorage (sobreviven a cerrar la app)', () => {
    usePreferencias.getState().usarPerfil('demo', 'rosa')
    usePreferencias.getState().cambiarTamanoLetra('grande')
    usePreferencias.getState().cambiarMenuCompleto(true)
    const guardado = JSON.parse(localStorage.getItem(clavePerfil('demo', 'rosa')) ?? '{}')
    expect(guardado).toEqual({ tamanoLetra: 'grande', menuCompleto: true })
    expect(sessionStorage.length).toBe(0)
  })

  it('al volver a entrar, cada persona encuentra lo suyo; otra persona en la misma tablet, lo de ella', () => {
    const { usarPerfil, cambiarTamanoLetra, cambiarMenuCompleto } = usePreferencias.getState()
    usarPerfil('demo', 'rosa')
    cambiarTamanoLetra('muygrande')
    cambiarMenuCompleto(false)
    usarPerfil(null, null) // sale
    usarPerfil('demo', 'luis')
    cambiarTamanoLetra('normal')
    usarPerfil(null, null)

    usarPerfil('demo', 'rosa')
    expect(usePreferencias.getState().tamanoLetra).toBe('muygrande')
    expect(usePreferencias.getState().menuCompleto).toBe(false)
    expect(document.documentElement.dataset.letra).toBe('muygrande')
  })

  it('la pantalla de ingreso usa la última letra elegida en el dispositivo', () => {
    usePreferencias.getState().usarPerfil('demo', 'rosa')
    usePreferencias.getState().cambiarTamanoLetra('grande')
    usePreferencias.getState().usarPerfil(null, null)
    expect(JSON.parse(localStorage.getItem(CLAVE_DISPOSITIVO) ?? '{}').tamanoLetra).toBe('grande')
    expect(usePreferencias.getState().tamanoLetra).toBe('grande')
  })

  it('la primera vez que alguien entra, conserva la letra que eligió en el ingreso', () => {
    usePreferencias.getState().cambiarTamanoLetra('muygrande') // en la pantalla de ingreso
    usePreferencias.getState().usarPerfil('demo', 'nueva')
    expect(usePreferencias.getState().tamanoLetra).toBe('muygrande')
  })

  it('lo que elige en el ingreso gana sobre lo guardado en su cuenta, y queda guardado (Auditora 13g)', () => {
    const { usarPerfil, cambiarTamanoLetra, cambiarMenuCompleto } = usePreferencias.getState()
    usarPerfil('demo', 'rosa')
    cambiarTamanoLetra('normal')
    cambiarMenuCompleto(true)
    usarPerfil(null, null) // sale

    usePreferencias.getState().cambiarTamanoLetra('muygrande') // en el ingreso
    usePreferencias.getState().usarPerfil('demo', 'rosa') // entra
    expect(usePreferencias.getState().tamanoLetra).toBe('muygrande')
    expect(document.documentElement.dataset.letra).toBe('muygrande')
    const guardado = JSON.parse(localStorage.getItem(clavePerfil('demo', 'rosa')) ?? '{}')
    expect(guardado).toEqual({ tamanoLetra: 'muygrande', menuCompleto: true })
  })

  it('si no tocó la letra en el ingreso, al entrar vuelve la de su cuenta', () => {
    const { usarPerfil, cambiarTamanoLetra } = usePreferencias.getState()
    usarPerfil('demo', 'rosa')
    cambiarTamanoLetra('grande')
    usarPerfil(null, null)
    usarPerfil('demo', 'luis')
    usePreferencias.getState().cambiarTamanoLetra('normal')
    usarPerfil(null, null) // el ingreso queda en Normal, la última elegida
    usePreferencias.getState().usarPerfil('demo', 'rosa')
    expect(usePreferencias.getState().tamanoLetra).toBe('grande')
  })

  it('un valor dañado en el almacenamiento vuelve a lo de siempre en vez de romper', () => {
    localStorage.setItem(clavePerfil('demo', 'rosa'), '{"tamanoLetra":"enorme","menuCompleto":"si"}')
    usePreferencias.getState().usarPerfil('demo', 'rosa')
    expect(usePreferencias.getState().tamanoLetra).toBe('normal')
    expect(usePreferencias.getState().menuCompleto).toBeNull()
  })
})
