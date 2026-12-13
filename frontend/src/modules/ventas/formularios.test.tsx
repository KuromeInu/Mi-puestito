import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProductoCable } from '../../api/contrato'
import { useCorregir } from '../../stores/corregir'
import { useSesion } from '../../stores/sesion'
import { useInventario } from '../inventario/almacen'
import { useVentas } from './almacen'
import { FormularioProducto, FormularioVentaRapida, SelectorCliente } from './formularios'

function producto(nombre: string, uuid: string, precio = '4.00', stock = '10.000'): ProductoCable {
  return {
    uuid,
    nombre,
    unidad: 'kg',
    precio_venta: precio,
    stock_actual: stock,
    stock_minimo: null,
    codigo_barras: null,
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
  }
}

const CATALOGO: ProductoCable[] = [
  producto('Aceite Primor', 'u-aceite', '9.50'),
  producto('Arroz Costeño', 'u-arroz', '4.20'),
  producto('Azúcar rubia', 'u-azucar', '3.80'),
  producto('Fideos Anita', 'u-fideos', '4.80'),
  producto('Leche Gloria', 'u-leche', '4.20'),
  producto('Papa amarilla', 'u-papa', '3.50'),
  producto('Pollo', 'u-pollo', '9.90'),
  producto('Sal de mesa', 'u-sal', '1.50'),
]

describe('FormularioProducto: más vendidos y «Ver todos» (Orden 15.1)', () => {
  beforeEach(() => {
    localStorage.clear()
    useInventario.setState({ proyecto: 'demo', productos: CATALOGO, desdeDispositivo: true })
    useVentas.setState({ proyecto: 'demo', usoProductos: {} })
  })

  afterEach(cleanup)

  it('muestra los 6 más vendidos debajo de Producto más «Ver todos» con data-ai-id únicos', () => {
    render(<FormularioProducto prefijo="orden-1" alAgregar={vi.fn()} />)
    const bloque = screen.getByText('Más vendidos').closest('[data-ai-id="orden-1.mas-vendidos"]')
    expect(bloque).not.toBeNull()

    const botones = [...(bloque?.querySelectorAll('button') ?? [])]
    // 6 productos + «Ver todos»
    expect(botones).toHaveLength(7)
    expect(botones.at(-1)?.textContent).toBe('Ver todos')
    expect(botones.at(-1)?.getAttribute('data-ai-id')).toBe('orden-1.ver-todos')

    const ids = botones.map((b) => b.getAttribute('data-ai-id'))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('ordena por uso local offline-first y permite expandir con «Ver todos»', () => {
    useVentas.setState({ usoProductos: { 'u-pollo': 5, 'u-sal': 2 } })
    render(<FormularioProducto prefijo="orden-1" alAgregar={vi.fn()} />)

    const bloque = screen.getByText('Más vendidos').closest('[data-ai-id="orden-1.mas-vendidos"]')
    const nombresIniciales = [...(bloque?.querySelectorAll('button') ?? [])]
      .slice(0, 6)
      .map((b) => b.textContent)
    expect(nombresIniciales[0]).toBe('Pollo')
    expect(nombresIniciales[1]).toBe('Sal de mesa')

    fireEvent.click(screen.getByRole('button', { name: 'Ver todos' }))
    expect(screen.getByText('Todos los productos')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Ver solo los más vendidos' })).toBeDefined()
    const bloqueExpandido = screen
      .getByText('Todos los productos')
      .closest('[data-ai-id="orden-1.mas-vendidos"]')
    expect(bloqueExpandido?.querySelectorAll('button')).toHaveLength(CATALOGO.length + 1)
  })

  it('tocar un producto más vendido lo elige y acepta fracciones habladas al agregar', () => {
    const alAgregar = vi.fn()
    render(<FormularioProducto prefijo="orden-1" alAgregar={alAgregar} />)

    fireEvent.click(screen.getByRole('button', { name: 'Arroz Costeño' }))
    expect(screen.getByText(/quedan 10 kg/)).toBeDefined()

    const campoCantidad = screen.getByLabelText(/¿Cuántos kilos\?/)
    fireEvent.change(campoCantidad, { target: { value: 'medio kilo' } })
    expect((screen.getByLabelText('Monto en soles') as HTMLInputElement).value).toBe('2.10')

    fireEvent.click(screen.getByRole('button', { name: 'Agregar producto' }))
    expect(alAgregar).toHaveBeenCalledWith({
      nombre: 'Arroz Costeño',
      cantidad: '0.5 kg',
      centimos: 210,
      producto: { uuid: 'u-arroz', milesimas: 500 },
    })
  })
})

describe('Formularios de Ventas sin botones «Hablar» (revisión visual)', () => {
  beforeEach(() => {
    localStorage.clear()
    useInventario.setState({ proyecto: 'demo', productos: CATALOGO, desdeDispositivo: true })
    useVentas.setState({
      proyecto: 'demo',
      usoProductos: {},
      clientes: [],
      buscarClientes: vi.fn().mockResolvedValue(undefined),
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('no muestra botones «Hablar» en Producto, Monto, Venta rápida ni Cliente', () => {
    render(<FormularioProducto prefijo="orden-1" alAgregar={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Hablar' })).toBeNull()
    expect(document.querySelector('[data-ai-id="orden-1.monto.hablar"]')).toBeNull()

    cleanup()
    render(<FormularioVentaRapida alTerminar={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Hablar' })).toBeNull()

    cleanup()
    render(<SelectorCliente alElegir={vi.fn()} alCancelar={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Hablar' })).toBeNull()
  })
})

describe('FormularioProducto: foco con teclado (Orden 15, N6)', () => {
  /** matchMedia de mentira: `fino` = mouse y teclado (laptop); si no, pantalla táctil */
  function puntero(fino: boolean) {
    vi.stubGlobal(
      'matchMedia',
      (consulta: string) =>
        ({
          matches: fino && consulta === '(pointer: fine)',
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    )
  }

  beforeEach(() => {
    useInventario.setState({ proyecto: 'demo', productos: CATALOGO, desdeDispositivo: true })
    useVentas.setState({ proyecto: 'demo', usoProductos: {} })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('con teclado, al abrir la orden el foco cae en «Producto» y vuelve ahí después de agregar', () => {
    puntero(true)
    const alAgregar = vi.fn()
    render(<FormularioProducto prefijo="orden-1" alAgregar={alAgregar} enfocarAlAbrir />)
    const campo = screen.getByLabelText('Producto')
    expect(document.activeElement).toBe(campo)

    fireEvent.change(campo, { target: { value: 'Pan' } })
    fireEvent.change(screen.getByLabelText(/Monto/), { target: { value: '2' } })
    fireEvent.submit(campo.closest('form') as HTMLFormElement)
    expect(alAgregar).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(screen.getByLabelText('Producto'))
  })

  it('en pantalla táctil no enfoca solo (no abre el teclado de la pantalla)', () => {
    puntero(false)
    render(<FormularioProducto prefijo="orden-1" alAgregar={vi.fn()} enfocarAlAbrir />)
    expect(document.activeElement).not.toBe(screen.getByLabelText('Producto'))
  })

  it('«Escribir otro producto» deja el foco en «Producto» también en tablet', () => {
    puntero(false)
    render(<FormularioProducto prefijo="orden-1" alAgregar={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Arroz Costeño' }))
    fireEvent.click(screen.getByRole('button', { name: 'Escribir otro producto' }))
    expect(document.activeElement).toBe(screen.getByLabelText('Producto'))
  })
})

describe('FormularioProducto: código de barras (pedido del owner)', () => {
  beforeEach(() => {
    const conCodigo = { ...producto('Arroz Costeño', 'u-arroz', '4.20'), codigo_barras: '7750885012345' }
    useInventario.setState({
      proyecto: 'demo',
      productos: [conCodigo, ...CATALOGO.filter((p) => p.uuid !== 'u-arroz')],
      desdeDispositivo: true,
    })
    useVentas.setState({ proyecto: 'demo', usoProductos: {} })
  })

  afterEach(cleanup)

  it('el lector USB escribe el código en «Producto» y con Enter elige ese producto con su precio', () => {
    const alAgregar = vi.fn()
    render(<FormularioProducto prefijo="orden-1" alAgregar={alAgregar} />)
    const campo = screen.getByLabelText('Producto')
    fireEvent.change(campo, { target: { value: '7750885012345' } })
    fireEvent.submit(campo.closest('form') as HTMLFormElement)
    expect(alAgregar).not.toHaveBeenCalled()
    expect(screen.getByText('Arroz Costeño')).toBeDefined()
    expect(screen.getByText(/quedan 10 kg/)).toBeDefined()
  })
})

describe('FormularioProducto: «Corregir» un producto que no se agregó (R4)', () => {
  beforeEach(() => {
    useInventario.setState({ proyecto: 'demo', productos: CATALOGO, desdeDispositivo: true })
    useVentas.setState({ proyecto: 'demo', usoProductos: {} })
    useSesion.setState({ proyecto: 'demo' })
  })

  afterEach(cleanup)

  it('el formulario queda lleno con lo que no se guardó, sin agregarlo solo', () => {
    const alAgregar = vi.fn()
    useCorregir
      .getState()
      .poner({ tipo: 'item', proyecto: 'demo', nombre: 'Pan', cantidad: '4', monto: '2.00' })
    render(<FormularioProducto prefijo="orden-1" alAgregar={alAgregar} />)
    expect((screen.getByLabelText('Producto') as HTMLInputElement).value).toBe('Pan')
    expect(screen.getByText(/Es el producto que no se agregó/)).toBeDefined()
    expect(alAgregar).not.toHaveBeenCalled()
    expect(useCorregir.getState().pendiente).toBeNull()
  })
})
