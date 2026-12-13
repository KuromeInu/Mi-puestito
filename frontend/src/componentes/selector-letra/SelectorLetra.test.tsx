import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { usePreferencias } from '../../stores/preferencias'
import { SelectorLetra } from './SelectorLetra'

describe('SelectorLetra (Orden 13, A6/A7)', () => {
  beforeEach(() => {
    localStorage.clear()
    usePreferencias.getState().cambiarTamanoLetra('normal')
  })
  afterEach(cleanup)

  it('con «Mi letra» en ventana ancha muestra los cuatro «Aa» a la vista', () => {
    render(<SelectorLetra aiId="barra" />)
    expect(screen.getByRole('group', { name: 'Tamaño de letra' })).toBeDefined()
    expect(screen.getAllByRole('button')).toHaveLength(4)
  })

  it('con letra grande es UN botón «Aa Letra» (se anuncia «Letra: Grande») que abre las tres opciones y se cierra al elegir', () => {
    usePreferencias.getState().cambiarTamanoLetra('grande')
    render(<SelectorLetra aiId="barra" />)
    const elegir = screen.getByRole('button', { name: 'Letra: Grande' })
    expect(screen.queryByRole('group', { name: 'Tamaño de letra' })).toBeNull()

    fireEvent.click(elegir)
    expect(elegir.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /^Aa\s*Muy grande/ }))
    expect(usePreferencias.getState().tamanoLetra).toBe('muygrande')
    expect(screen.queryByRole('group', { name: 'Tamaño de letra' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Letra: Muy grande' })).toBeDefined()
  })

  it('Escape cierra las opciones sin cambiar la letra', () => {
    usePreferencias.getState().cambiarTamanoLetra('muygrande')
    render(<SelectorLetra aiId="barra" />)
    fireEvent.click(screen.getByRole('button', { name: 'Letra: Muy grande' }))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Tamaño de letra' })).toBeNull()
    expect(usePreferencias.getState().tamanoLetra).toBe('muygrande')
  })

  it('en el ingreso se pueden forzar los tres «Aa» a la vista, aun con letra grande', () => {
    usePreferencias.getState().cambiarTamanoLetra('muygrande')
    render(<SelectorLetra aiId="login" compacto={false} />)
    expect(screen.getByRole('group', { name: 'Tamaño de letra' })).toBeDefined()
    expect(document.querySelector('[data-ai-id="login.letra-grande"]')).not.toBeNull()
  })

  it('en pantalla angosta el menú desplegable limita su ancho a la ventana y reparte en 2 columnas', () => {
    const css = readFileSync(join(__dirname, 'SelectorLetra.module.css'), 'utf8')
    const angosta = css.slice(css.indexOf('@media (width <= 47.5em)'))
    expect(angosta).toMatch(/\.desplegadas\s*\{[^}]*grid-template-columns:\s*repeat\(2/)
    expect(angosta).toMatch(/\.desplegadas\s*\{[^}]*width:\s*min\(19rem,\s*calc\(100vw/)
    expect(angosta).toMatch(/\.desplegadas\s*\{[^}]*max-width:\s*calc\(100vw/)
  })
})
