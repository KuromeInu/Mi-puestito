import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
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
    costo_ultimo: null,
    vence_el: null,
    bajo_minimo: false,
    descuadre: false,
    vence_pronto: false,
    vencido: false,
    stock_por_puesto: [],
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

class ReconocimientoFalso {
  static ultimo: ReconocimientoFalso | null = null
  lang = ''
  interimResults = false
  continuous = true
  onresult: ((evento: unknown) => void) | null = null
  onerror: ((evento: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start = vi.fn()
  stop = vi.fn(() => this.onend?.())
  abort = vi.fn()
  constructor() {
    ReconocimientoFalso.ultimo = this
  }
  oir(texto: string, final: boolean) {
    const resultado = Object.assign([{ transcript: texto }], { isFinal: final })
    this.onresult?.({ resultIndex: 0, results: [resultado] })
  }
}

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

describe('Dictado («Hablar») en Ventas (Orden 15.3)', () => {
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
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
  })

  it('sin dictado en el navegador no muestra botones «Hablar»', () => {
    render(<FormularioProducto prefijo="orden-1" alAgregar={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Hablar' })).toBeNull()
  })

  it('muestra «Hablar» en Producto, Monto y Cliente y llena el campo sin enviar solo', () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const alAgregar = vi.fn()
    render(<FormularioProducto prefijo="orden-1" alAgregar={alAgregar} />)

    const hablarProducto = document.querySelector(
      '[data-ai-id="orden-1.producto.hablar"]',
    ) as HTMLButtonElement
    const hablarMonto = document.querySelector('[data-ai-id="orden-1.monto.hablar"]') as HTMLButtonElement
    expect(hablarProducto?.textContent).toBe('Hablar')
    expect(hablarMonto?.textContent).toBe('Hablar')

    // Dictado en Producto: llena el campo y no envía el formulario
    act(() => fireEvent.click(hablarProducto))
    act(() => {
      ReconocimientoFalso.ultimo?.oir('Arroz Costeño', true)
      ReconocimientoFalso.ultimo?.onend?.()
    })
    expect((screen.getByLabelText('Producto') as HTMLInputElement).value).toBe('Arroz Costeño')
    expect(alAgregar).not.toHaveBeenCalled()

    // Dictado en Monto: normaliza "12 soles" → "12.00" sin enviar
    act(() => fireEvent.click(hablarMonto))
    act(() => {
      ReconocimientoFalso.ultimo?.oir('12 soles', true)
      ReconocimientoFalso.ultimo?.onend?.()
    })
    expect((screen.getByLabelText('Monto en soles') as HTMLInputElement).value).toBe('12.00')
    expect(alAgregar).not.toHaveBeenCalled()

    // Venta rápida también tiene dictado en Monto
    cleanup()
    render(<FormularioVentaRapida alTerminar={vi.fn()} />)
    const hablarRapida = document.querySelector(
      '[data-ai-id="ventas.venta-rapida.monto.hablar"]',
    ) as HTMLButtonElement
    expect(hablarRapida?.textContent).toBe('Hablar')
    act(() => fireEvent.click(hablarRapida))
    act(() => {
      ReconocimientoFalso.ultimo?.oir('S/ 15.50', true)
      ReconocimientoFalso.ultimo?.onend?.()
    })
    expect((screen.getByLabelText('¿Cuánto cobraste?') as HTMLInputElement).value).toBe('15.50')

    // SelectorCliente tiene dictado en Cliente
    cleanup()
    render(<SelectorCliente alElegir={vi.fn()} alCancelar={vi.fn()} />)
    const hablarCliente = document.querySelector(
      '[data-ai-id="ventas.selector-cliente.buscar.hablar"]',
    ) as HTMLButtonElement
    expect(hablarCliente?.textContent).toBe('Hablar')
    act(() => fireEvent.click(hablarCliente))
    act(() => {
      ReconocimientoFalso.ultimo?.oir('Sra. Flora', true)
      ReconocimientoFalso.ultimo?.onend?.()
    })
    expect((screen.getByLabelText('¿A quién le fías?') as HTMLInputElement).value).toBe('Sra. Flora')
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
