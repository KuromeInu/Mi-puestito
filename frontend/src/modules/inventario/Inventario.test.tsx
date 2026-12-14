import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as cliente from '../../api/cliente'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { usePuesto } from '../../stores/puesto'
import { useSesion } from '../../stores/sesion'
import { useInventario } from './almacen'
import { Inventario } from './Inventario'

describe('Inventario: cámara junto al nombre y creación asistida', () => {
  const crear = vi.fn(async () => 'nuevo-uuid')
  const iniciar = vi.fn(async () => {})
  const ingreso = vi.fn(async () => {})

  beforeEach(() => {
    vi.clearAllMocks()
    useSesion.setState({ proyecto: 'demo', rol: 'dueno' } as never)
    usePuesto.setState({ elegido: null, puestos: [] } as never)
    useInventario.setState({
      proyecto: 'demo',
      productos: [],
      desdeDispositivo: false,
      iniciar,
      crear,
      contar: vi.fn(async () => {}),
      merma: vi.fn(async () => {}),
      ingreso,
      editar: vi.fn(async () => {}),
    } as never)
    useBorradorAsistente.setState({
      borrador: null,
      ultimaGuardada: null,
      formulario: null,
      productoPendiente: null,
      ultimoProductoGuardado: null,
      pedidoDeConfirmacion: 0,
      confirmacionPorVoz: false,
      pedidoConfirmacionProducto: 0,
      confirmacionProductoPorVoz: false,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    cleanup()
  })

  it('ubica el botón de cámara dentro de la misma fila del campo Nombre', () => {
    render(<Inventario />)
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo producto' }))

    const campoNombre = document.querySelector('[data-ai-id="inventario.nombre"]')
    const botonCamara = document.querySelector('[data-ai-id="inventario.tomar-foto"]')
    const filaNombre = document.querySelector('[data-ai-id="inventario.fila-nombre"]')

    expect(filaNombre).not.toBeNull()
    expect(campoNombre).not.toBeNull()
    expect(botonCamara).not.toBeNull()
    expect(filaNombre?.contains(campoNombre as Node)).toBe(true)
    expect(filaNombre?.contains(botonCamara as Node)).toBe(true)
  })

  it('prellena Nuevo producto desde el Asistente, consulta la web por código y confirma al guardar', async () => {
    const pedirSpy = vi.spyOn(cliente, 'pedir').mockResolvedValue({
      encontrado: false,
      codigo: '7750182001234',
      nombre: null,
      unidad: 'unidad',
      foto: null,
      fuente: null,
    })

    render(<Inventario />)

    act(() => {
      useBorradorAsistente.getState().ponerFormulario('demo', {
        tipo: 'producto',
        cliente: null,
        producto: 'Queso fresco',
        monto: '18.00',
        cantidad: '5',
        medio: null,
        ambito: null,
        categoria: null,
        nota: null,
        unidad: 'kg',
        stock_minimo: '2',
        codigo_barras: '7750182001234',
        tiene_vencimiento: true,
      })
    })

    await waitFor(() => {
      expect(document.querySelector('[data-ai-id="inventario.nuevo-asistente"]')).not.toBeNull()
    })
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('Queso fresco')
    expect((screen.getByLabelText('Código de barras') as HTMLInputElement).value).toBe('7750182001234')
    expect(pedirSpy).toHaveBeenCalledWith('GET', '/api/inventario/codigo/7750182001234')
    expect(useBorradorAsistente.getState().productoPendiente).toEqual({
      proyecto: 'demo',
      nombre: 'Queso fresco',
    })

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }))
    expect(crear).toHaveBeenCalledWith({
      nombre: 'Queso fresco',
      unidad: 'kg',
      precioVenta: '18.00',
      stockInicial: 5000,
      stockMinimo: 2000,
      tieneVencimiento: true,
      codigoBarras: '7750182001234',
      foto: null,
    })
    expect(useBorradorAsistente.getState().ultimoProductoGuardado?.resumen).toBe('Queso fresco')
    expect(document.querySelector('[data-ai-id="inventario.producto-guardado"]')).not.toBeNull()
  })

  it('abre confirmación al pedir guardar y guarda al tocar Sí, guardar', async () => {
    render(<Inventario />)

    act(() => {
      useBorradorAsistente.getState().ponerFormulario('demo', {
        tipo: 'producto',
        cliente: null,
        producto: 'Yogurt natural',
        monto: '7.50',
        cantidad: null,
        medio: null,
        ambito: null,
        categoria: null,
        nota: null,
        unidad: 'litro',
        stock_minimo: null,
        codigo_barras: null,
        tiene_vencimiento: false,
      })
    })

    await waitFor(() => {
      expect(screen.getByLabelText('Nombre')).toBeDefined()
    })

    act(() => {
      useBorradorAsistente.getState().pedirConfirmacionProducto(false)
    })

    expect(document.querySelector('[data-ai-id="inventario.confirmar-guardar"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Sí, guardar' }))

    expect(crear).toHaveBeenCalledWith({
      nombre: 'Yogurt natural',
      unidad: 'litro',
      precioVenta: '7.50',
      stockInicial: undefined,
      stockMinimo: undefined,
      tieneVencimiento: false,
      codigoBarras: undefined,
      foto: null,
    })
  })

  it('permite inventariar un producto en un stand con fecha de caducidad propia del lote', async () => {
    vi.spyOn(cliente, 'pedir').mockResolvedValue([
      {
        uuid: 'u-p2-e1',
        codigo: 'MP-UB-0002',
        corto: 'P2-E01',
        nombre: 'Vitrina 1',
        nivel: 'estante',
        padre_uuid: 'u-p2',
        puesto_uuid: 'u-p2',
        vende: true,
        almacena: true,
        activa: true,
      },
    ])

    useInventario.setState({
      productos: [
        {
          uuid: 'prod-sin-barcode',
          nombre: 'Queso fresco',
          unidad: 'kg',
          precio_venta: '18.00',
          stock_actual: '0.000',
          stock_minimo: null,
          codigo_barras: null,
          tiene_vencimiento: true,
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
    } as never)

    render(<Inventario />)
    fireEvent.click(screen.getByRole('button', { name: 'Inventariar en stand' }))

    await waitFor(() => {
      expect(document.querySelector('[data-ai-id="inventario.inv-lugar-P2-E01"]')).not.toBeNull()
    })
    fireEvent.click(screen.getByRole('button', { name: /P2-E01/ }))
    fireEvent.change(screen.getByLabelText(/Cantidad/), { target: { value: '3.5' } })
    fireEvent.change(screen.getByLabelText('Fecha de caducidad de este lote'), {
      target: { value: '2026-12-28' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar inventariado' }))

    expect(ingreso).toHaveBeenCalledWith(
      'prod-sin-barcode',
      3500,
      'stock_inicial',
      'u-p2-e1',
      'Inventariado en stand',
      '2026-12-28',
    )
  })

  it('muestra el Kardex diario con datos de dimensión de producto, stand y operario', async () => {
    vi.spyOn(cliente, 'pedir').mockImplementation(async (_metodo, ruta) => {
      if (ruta.startsWith('/api/inventario/ubicaciones')) return []
      return [
        {
          id: 7,
          fecha: '2026-12-13',
          hora: '09:15:30',
          creado_en: '2026-12-13T14:15:30Z',
          tipo: 'entrada',
          motivo: 'compra',
          causa: null,
          delta: '6.000',
          vence_el: '2026-12-30',
          nota: null,
          usuario: 'rosa',
          producto_uuid: 'p-1',
          producto_nombre: 'Leche Gloria',
          producto_codigo_barras: '77501234',
          unidad: 'unidad',
          ubicacion_uuid: 'u-1',
          ubicacion_codigo: 'MP-UB-0001',
          ubicacion_corto: 'P1-E01',
          ubicacion_nombre: 'Estante A',
          puesto_nombre: 'Puesto 1',
        },
      ]
    })

    render(<Inventario />)
    fireEvent.click(screen.getByRole('button', { name: 'Kardex diario' }))

    await waitFor(() => {
      expect(document.querySelector('[data-ai-id="inventario.kardex-fila-7"]')).not.toBeNull()
    })
    const fila = document.querySelector('[data-ai-id="inventario.kardex-fila-7"]')?.textContent ?? ''
    expect(fila).toContain('Leche Gloria')
    expect(fila).toContain('09:15:30')
    expect(fila).toContain('P1-E01')
    expect(fila).toContain('Operario: rosa')
  })

  it('muestra pendientes de inventariar, sugerencia de negativo y completa con regalo o yapa', async () => {
    const postSpy = vi.spyOn(cliente, 'pedir').mockImplementation(async (metodo, ruta, cuerpo) => {
      if (metodo === 'GET' && ruta.startsWith('/api/inventario/ubicaciones')) {
        return [
          {
            uuid: 'u-p1',
            codigo: 'MP-UB-0001',
            corto: 'P1',
            nombre: 'Puesto 1',
            nivel: 'puesto',
            padre_uuid: null,
            puesto_uuid: 'u-p1',
            vende: true,
            almacena: true,
            activa: true,
          },
        ]
      }
      if (metodo === 'GET' && ruta === '/api/inventario/pendientes') {
        return [
          {
            uuid: 'pend-1',
            orden_uuid: 'ord-1',
            proveedor_nombre: 'Gloria Distribuidora',
            producto_uuid: 'prod-neg',
            nombre_producto: 'Leche Gloria',
            unidad: 'unidad',
            codigo_barras: null,
            cantidad_pedida: '10 unidades',
            cantidad_sugerida: '10',
            destino_uuid: 'u-p1',
            vence_el: null,
            stock_actual: '-2.000',
            en_negativo: true,
            recibido_en: '2026-12-13T10:00:00Z',
          },
        ]
      }
      if (metodo === 'GET' && ruta === '/api/inventario/sugerencias-negativos') {
        return [
          {
            producto_uuid: 'prod-neg',
            producto_nombre: 'Leche Gloria',
            unidad: 'unidad',
            stock_actual: '-2.000',
            pendiente_uuid: 'pend-1',
            orden_uuid: 'ord-1',
            proveedor: 'Gloria Distribuidora',
            cantidad_pedida: '10 unidades',
            estado_pedido: 'pendiente_inventariar',
            fecha_pedido: '2026-12-13',
            mensaje: 'Hay stock negativo (-2) y llegó un pedido de Gloria Distribuidora pendiente de ubicar.',
          },
        ]
      }
      if (metodo === 'POST' && ruta === '/api/inventario/pendientes/pend-1/completar') {
        return { ...(cuerpo as object), stock_actual: '10.000' }
      }
      return []
    })

    useInventario.setState({
      cargar: vi.fn().mockResolvedValue(undefined),
      productos: [
        {
          uuid: 'prod-neg',
          nombre: 'Leche Gloria',
          unidad: 'unidad',
          precio_venta: '4.50',
          stock_actual: '-2.000',
          stock_minimo: '3.000',
          codigo_barras: null,
          tiene_vencimiento: false,
          foto: null,
          costo_ultimo: null,
          vence_el: null,
          bajo_minimo: true,
          descuadre: true,
          vence_pronto: false,
          vencido: false,
          stock_por_puesto: [],
          lotes: [],
        },
      ],
    } as never)

    render(<Inventario />)

    await waitFor(() => {
      expect(document.querySelector('[data-ai-id="inventario.pendientes"]')).not.toBeNull()
      expect(document.querySelector('[data-ai-id="inventario.sugerencia-negativo-prod-neg"]')).not.toBeNull()
    })

    const botonAsociar = document.querySelector('[data-ai-id="inventario.asociar-negativo-prod-neg"]')
    expect(botonAsociar).not.toBeNull()
    if (!botonAsociar) return
    fireEvent.click(botonAsociar)
    await waitFor(() => {
      expect(document.querySelector('[data-ai-id="inventario.inv-regalo"]')).not.toBeNull()
    })

    fireEvent.change(screen.getByLabelText(/regalo o yapa/i), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar inventariado' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        'POST',
        '/api/inventario/pendientes/pend-1/completar',
        expect.objectContaining({
          producto_uuid: 'prod-neg',
          cantidad: '10',
          cantidad_regalo: '2',
        }),
      )
    })
  })

  it('genera un código interno al crear y muestra etiquetas imprimibles con comodines', async () => {
    vi.spyOn(cliente, 'pedir').mockResolvedValue([])
    useInventario.setState({
      productos: [
        {
          uuid: 'p-con-cod',
          nombre: 'Queso fresco',
          unidad: 'kg',
          precio_venta: '18.00',
          stock_actual: '3.000',
          stock_minimo: null,
          codigo_barras: '2000000000015',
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
    } as never)

    render(<Inventario />)
    fireEvent.click(screen.getByRole('button', { name: 'Etiquetas de códigos' }))
    await waitFor(() => {
      expect(document.querySelector('[data-ai-id="inventario.etiquetas"]')).not.toBeNull()
    })
    expect(screen.getByLabelText('Código de barras 2000000000015')).toBeTruthy()
    expect(document.querySelector('[data-ai-id="inventario.etiqueta-comodin-1"]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Volver a productos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo producto' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generar código interno' }))
    const campoCodigo = screen.getByLabelText(/Código de barras/i) as HTMLInputElement
    expect(campoCodigo.value).toBe('2000000000022')
  })

  it('consulta internet al presionar Enter en el código y bloquea códigos de stand en Nuevo producto', async () => {
    const pedirSpy = vi.spyOn(cliente, 'pedir').mockResolvedValue({
      encontrado: true,
      codigo: '4005808890590',
      nombre: 'Crema Nivea 200 ml',
      unidad: 'unidad',
      foto: null,
      fuente: 'Open Beauty Facts',
    })
    const crearSpy = vi.fn(async () => {})
    useInventario.setState({ crear: crearSpy } as never)

    render(<Inventario />)
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo producto' }))
    const campoCodigo = screen.getByLabelText(/Código de barras/i)
    fireEvent.change(campoCodigo, { target: { value: '4005808890590' } })
    fireEvent.keyDown(campoCodigo, { key: 'Enter', code: 'Enter' })

    await waitFor(() => {
      expect(pedirSpy).toHaveBeenCalledWith('GET', '/api/inventario/codigo/4005808890590')
    })
    expect(screen.getByText('Crema Nivea 200 ml')).toBeTruthy()
    expect(crearSpy).not.toHaveBeenCalled()

    fireEvent.change(campoCodigo, { target: { value: 'MP-UB-0001' } })
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Producto inválido' } })
    expect(document.querySelector('[data-ai-id="inventario.codigo-es-stand"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }))
    expect(crearSpy).not.toHaveBeenCalled()
  })
})
