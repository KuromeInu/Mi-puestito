import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clavePerfil, usePreferencias } from '../../stores/preferencias'
import { useNavegacion } from '../../stores/navegacion'
import { useSesion } from '../../stores/sesion'
import { MenuLateral } from './MenuLateral'

function menu(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Menú principal' })
}

describe('menú lateral compacto y plegable (Orden 13, ADR-072)', () => {
  beforeEach(() => {
    localStorage.clear()
    useSesion.setState({
      autenticado: true,
      proyecto: 'demo',
      nombreProyecto: 'Puesto de práctica',
      usuario: 'rosa',
      rol: 'vendedor',
      esReal: false,
    })
    usePreferencias.getState().usarPerfil('demo', 'rosa')
    usePreferencias.setState({ tamanoLetra: 'normal', menuCompleto: null })
    useNavegacion.setState({ pantalla: 'ventas', menuAbierto: false, menuPlegado: false })
  })

  afterEach(cleanup)

  it('«Salir» va en el pie, fuera de la lista que se desplaza: nunca hace falta bajar para verlo', () => {
    render(<MenuLateral />)
    const salir = screen.getByRole('button', { name: /Salir de este negocio/ })
    const lista = menu().querySelector('[data-ai-id="menu.lista"]')
    expect(lista).not.toBeNull()
    expect(lista?.contains(salir)).toBe(false)
    expect(menu().contains(salir)).toBe(true)
  })

  it('el menú tiene UN solo desplazamiento: la lista no se desplaza por su cuenta (Auditora 13f)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const css = readFileSync(join(__dirname, 'MenuLateral.module.css'), 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )
    const regla = (clase: string) =>
      new RegExp(`(?:^|\\})\\s*\\.${clase}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''
    expect(regla('menu')).toMatch(/overflow-y:\s*auto/)
    expect(regla('lista')).not.toMatch(/overflow/)
    expect(regla('pie')).toMatch(/position:\s*sticky/)
    expect(regla('pie')).toMatch(/bottom:\s*0/)
  })

  it('con letra grande arranca compacto; «Ver menú completo» lo agranda y se recuerda por persona', () => {
    usePreferencias.setState({ tamanoLetra: 'grande' })
    render(<MenuLateral />)
    expect(menu().getAttribute('data-compacto')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Ver menú completo' }))
    expect(menu().getAttribute('data-compacto')).toBe('false')
    expect(screen.getByRole('button', { name: 'Achicar menú' })).toBeDefined()
    expect(JSON.parse(localStorage.getItem(clavePerfil('demo', 'rosa')) ?? '{}').menuCompleto).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Achicar menú' }))
    expect(menu().getAttribute('data-compacto')).toBe('true')
    expect(usePreferencias.getState().menuCompleto).toBe(false)
  })

  it('en una ventana baja (1366x768) arranca compacto aun con letra Normal (Auditora U2)', () => {
    // matchMedia de mentira: la ventana es ancha (≥ 80em) pero baja (< 50em de alto)
    vi.stubGlobal(
      'matchMedia',
      (consulta: string) =>
        ({
          matches: consulta === '(width >= 80em)' || consulta === '(height < 50em)',
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    )
    try {
      render(<MenuLateral />)
      expect(menu().getAttribute('data-compacto')).toBe('true')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('en una ventana ancha y alta, con letra Normal, va completo', () => {
    vi.stubGlobal(
      'matchMedia',
      (consulta: string) =>
        ({
          matches: consulta === '(width >= 80em)',
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    )
    try {
      render(<MenuLateral />)
      expect(menu().getAttribute('data-compacto')).toBe('false')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('compacto, la pantalla actual sigue diciendo «Aquí estás» (no solo color)', () => {
    usePreferencias.setState({ tamanoLetra: 'muygrande' })
    render(<MenuLateral />)
    const actual = screen.getByRole('button', { current: 'page' })
    expect(actual.textContent).toContain('Aquí estás')
  })

  it('plegado (lo pide el Asistente) se marca para abrirse encima con «Menú»', () => {
    render(<MenuLateral />)
    expect(menu().className).not.toMatch(/plegado/)
    useNavegacion.getState().plegarMenu()
    cleanup()
    render(<MenuLateral />)
    expect(menu().className).toMatch(/plegado/)
  })

  it('en compacto ajusta márgenes y pie en rem para que quepan 5 destinos a 768 px de alto (Auditora U2)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const css = readFileSync(join(__dirname, 'MenuLateral.module.css'), 'utf8')
    expect(css).toMatch(/\.compacto\s*\{[^}]*padding-top:\s*var\(--esp-1\)/)
    expect(css).toMatch(/\.compacto\s+\.opcion\s*\{[^}]*min-height:\s*2\.75rem/)
    expect(css).toMatch(/\.compacto\s+\.pie\s*\{[^}]*padding-block:\s*var\(--esp-1\)/)
  })

  it('Salir de este negocio pide confirmación en dos pasos antes de cerrar sesión', () => {
    const cerrar = vi.fn()
    useSesion.setState({ cerrarSesion: cerrar })
    render(<MenuLateral />)
    fireEvent.click(screen.getByRole('button', { name: /Salir de este negocio/ }))
    expect(cerrar).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Sí, salir ahora' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Seguir aquí' }))
    expect(screen.getByRole('button', { name: /Salir de este negocio/ })).toBeDefined()
    expect(cerrar).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /Salir de este negocio/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, salir ahora' }))
    expect(cerrar).toHaveBeenCalledTimes(1)
  })
})
