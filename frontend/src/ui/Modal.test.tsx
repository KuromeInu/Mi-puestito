import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

function EjemploModal({ alCerrar = vi.fn(), cerrarAlTocarFondo = true }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setAbierto(true)}>
        Abrir popup
      </button>
      <Modal
        abierto={abierto}
        alCerrar={() => {
          setAbierto(false)
          alCerrar()
        }}
        titulo="Ventana de prueba"
        aiId="prueba.modal"
        cerrarAlTocarFondo={cerrarAlTocarFondo}
      >
        <p>Contenido del popup</p>
        <button type="button">Botón interno</button>
      </Modal>
    </div>
  )
}

describe('Modal reutilizable (reglas de popup)', () => {
  afterEach(() => {
    cleanup()
    document.body.style.overflow = ''
  })

  it('renderiza en portal como dialog modal, bloquea scroll y devuelve el foco al cerrar', () => {
    render(<EjemploModal />)
    const disparador = screen.getByRole('button', { name: 'Abrir popup' })
    disparador.focus()
    expect(document.body.style.overflow).toBe('')

    fireEvent.click(disparador)
    const dialogo = screen.getByRole('dialog', { name: 'Ventana de prueba' })
    expect(dialogo.getAttribute('aria-modal')).toBe('true')
    expect(dialogo.parentElement?.parentElement).toBe(document.body)
    expect(document.body.style.overflow).toBe('hidden')

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
    expect(document.activeElement).toBe(disparador)
  })

  it('cierra con Escape y al tocar el fondo, pero no al tocar el contenido interno', () => {
    render(<EjemploModal />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir popup' }))

    const dialogo = screen.getByRole('dialog')
    fireEvent.mouseDown(dialogo)
    fireEvent.click(dialogo)
    expect(screen.getByRole('dialog')).toBeTruthy()

    const fondo = dialogo.parentElement as HTMLElement
    fireEvent.mouseDown(fondo)
    fireEvent.click(fondo)
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Abrir popup' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('con dos modales apilados, Escape solo cierra el de más arriba y conserva el bloqueo de scroll', () => {
    const cerrarPadre = vi.fn()
    const cerrarHijo = vi.fn()
    render(
      <Modal abierto alCerrar={cerrarPadre} titulo="Modal padre" aiId="padre.modal">
        <Modal abierto alCerrar={cerrarHijo} titulo="Modal hijo" aiId="hijo.modal">
          <p>Encima</p>
        </Modal>
      </Modal>,
    )

    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(cerrarHijo).toHaveBeenCalledTimes(1)
    expect(cerrarPadre).not.toHaveBeenCalled()
  })
})
