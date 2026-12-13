import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as cliente from '../../api/cliente'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { usePuesto } from '../../stores/puesto'
import { useSesion } from '../../stores/sesion'
import { useInventario } from './almacen'
import { Inventario } from './Inventario'

describe('Inventario: cámara junto al nombre y creación asistida', () => {
  const crear = vi.fn(async () => {})
  const iniciar = vi.fn(async () => {})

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
})
