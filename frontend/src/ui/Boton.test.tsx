import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Boton } from './componentes'

describe('Boton con rótulo corto (Auditora O9-4b)', () => {
  afterEach(cleanup)

  it('el nombre completo queda para los lectores de pantalla y el corto sigue siendo texto', () => {
    render(
      <Boton aiId="prueba.ventana" corto="En ventana">
        Usar en ventana mientras trabajo
      </Boton>,
    )
    const boton = screen.getByRole('button', { name: 'Usar en ventana mientras trabajo' })
    expect(boton.textContent).toContain('En ventana')
    expect(boton.textContent).toContain('Usar en ventana mientras trabajo')
  })

  it('sin rótulo corto no agrega aria-label', () => {
    render(<Boton aiId="prueba.normal">Guardar</Boton>)
    expect(screen.getByRole('button', { name: 'Guardar' }).getAttribute('aria-label')).toBeNull()
  })
})
