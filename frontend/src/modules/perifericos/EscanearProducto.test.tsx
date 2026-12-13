import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useNavegacion } from '../../stores/navegacion'
import { EscanearProducto, buscarPorCodigo } from './EscanearProducto'

// La cámara se prueba en EscanearCodigo.test.tsx: aquí el lector "lee" el código que se le diga
let codigoLeido = ''
vi.mock('./EscanearCodigo', () => ({
  EscanearCodigo: ({ alEncontrar, etiqueta }: { alEncontrar: (c: string) => void; etiqueta: string }) => (
    <button type="button" onClick={() => alEncontrar(codigoLeido)}>
      {etiqueta}
    </button>
  ),
}))

const PRODUCTOS = [
  { nombre: 'Arroz Costeño', codigo_barras: '7750885012345' },
  { nombre: 'Pan', codigo_barras: null },
]

describe('escanear un producto (pedido del owner)', () => {
  afterEach(cleanup)

  it('buscarPorCodigo ignora espacios y los productos sin código', () => {
    expect(buscarPorCodigo(PRODUCTOS, ' 7750885012345 ')?.nombre).toBe('Arroz Costeño')
    expect(buscarPorCodigo(PRODUCTOS, '')).toBeUndefined()
    expect(buscarPorCodigo(PRODUCTOS, '123')).toBeUndefined()
  })

  it('con un código conocido entrega el producto', () => {
    codigoLeido = '7750885012345'
    const alEncontrar = vi.fn()
    render(<EscanearProducto aiId="p.escanear" productos={PRODUCTOS} alEncontrar={alEncontrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Escanear el producto' }))
    expect(alEncontrar).toHaveBeenCalledWith(PRODUCTOS[0])
    expect(screen.queryByText(/No tengo ese código/)).toBeNull()
  })

  it('con un código desconocido lo dice y lleva a Productos para crearlo', () => {
    codigoLeido = '999'
    const alEncontrar = vi.fn()
    render(<EscanearProducto aiId="p.escanear" productos={PRODUCTOS} alEncontrar={alEncontrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Escanear el producto' }))
    expect(alEncontrar).not.toHaveBeenCalled()
    expect(screen.getByText('No tengo ese código (999). ¿Lo creas en Productos?')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Crear en Productos' }))
    expect(useNavegacion.getState().pantalla).toBe('inventario')
  })
})
