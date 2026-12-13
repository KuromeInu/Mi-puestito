import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useInventario } from '../../modules/inventario/almacen'
import { useNavegacion } from '../../stores/navegacion'
import { useSesion } from '../../stores/sesion'
import { BuscadorGlobal } from './BuscadorGlobal'

vi.mock('../../api/cliente', () => ({
  pedir: vi
    .fn()
    .mockResolvedValue([
      { uuid: 'cli-1', nombre: 'María López', telefono: null, limite_credito: null, creado_en: '2026-12-01' },
    ]),
}))

describe('BuscadorGlobal en BarraSuperior', () => {
  beforeEach(() => {
    useSesion.setState({ proyecto: 'demo', rol: 'vendedor' })
    useNavegacion.getState().irA('caja')
    useInventario.setState({
      proyecto: 'demo',
      productos: [
        {
          uuid: 'prod-1',
          nombre: 'Azúcar Rubia',
          unidad: 'kg',
          precio_venta: '4.50',
          stock_actual: '10',
          stock_minimo: null,
          codigo_barras: '7750123',
          tiene_vencimiento: false,
          foto: null,
          costo_ultimo: null,
          vence_el: null,
          bajo_minimo: false,
          descuadre: false,
          vence_pronto: false,
          vencido: false,
          stock_por_puesto: [],
          lotes: [],
        },
      ],
      desdeDispositivo: true,
    })
  })

  afterEach(cleanup)

  it('encuentra productos sin tildes y oculta pantallas de otro rol', () => {
    render(<BuscadorGlobal />)
    const input = screen.getByLabelText('Buscar producto, cliente o pantalla')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'azucar' } })
    expect(screen.getByText('Azúcar Rubia')).toBeDefined()

    fireEvent.change(input, { target: { value: 'Usuarios' } })
    expect(screen.queryByRole('option', { name: /Usuarios/ })).toBeNull()

    fireEvent.change(input, { target: { value: 'ventas' } })
    fireEvent.click(screen.getByRole('option', { name: /Pantalla\s*Ventas/i }))
    expect(useNavegacion.getState().pantalla).toBe('ventas')
  })

  it('Escape cierra el desplegable', () => {
    render(<BuscadorGlobal />)
    const input = screen.getByLabelText('Buscar producto, cliente o pantalla')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'azucar' } })
    expect(screen.getByRole('listbox')).toBeDefined()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('para vendedor al tocar un producto va a Ventas y en móvil ofrece Cerrar', () => {
    const alCerrarMovil = vi.fn()
    render(<BuscadorGlobal abiertoMovil alCerrarMovil={alCerrarMovil} />)
    const input = screen.getByLabelText('Buscar producto, cliente o pantalla')
    fireEvent.change(input, { target: { value: 'azucar' } })
    fireEvent.click(screen.getByRole('option', { name: /Producto\s*Azúcar Rubia/i }))
    expect(useNavegacion.getState().pantalla).toBe('ventas')
    expect(alCerrarMovil).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(alCerrarMovil).toHaveBeenCalledTimes(2)
  })
})
