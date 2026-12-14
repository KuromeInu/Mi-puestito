import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useInventario } from '../inventario/almacen'
import { useSesion } from '../../stores/sesion'
import { useGestion } from './almacen'
import { Traslados } from './Movimientos'

vi.mock('../perifericos/EscanearCodigo', () => ({
  EscanearCodigo: () => null,
}))

describe('Traslados y sección de mínimos por reponer', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    useSesion.setState({ proyecto: null })
    useInventario.setState({ productos: [] } as never)
    useGestion.setState({ ubicaciones: [], traslados: [], avisosDelTraslado: [] } as never)
  })

  it('muestra productos en mínimo con su posición exacta y prepara el traslado en un toque', async () => {
    useSesion.setState({ proyecto: null })
    useGestion.setState({
      cargarTraslados: vi.fn(async () => {}),
      ubicaciones: [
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
        {
          uuid: 'u-p2',
          codigo: 'MP-UB-0002',
          corto: 'P2',
          nombre: 'Almacén',
          nivel: 'puesto',
          padre_uuid: null,
          puesto_uuid: 'u-p2',
          vende: false,
          almacena: true,
          activa: true,
        },
        {
          uuid: 'u-p2-e1',
          codigo: 'MP-UB-0003',
          corto: 'P2-E01',
          nombre: 'Estante 1',
          nivel: 'estante',
          padre_uuid: 'u-p2',
          puesto_uuid: 'u-p2',
          vende: false,
          almacena: true,
          activa: true,
        },
      ],
      traslados: [],
      avisosDelTraslado: [],
    } as never)
    useInventario.setState({
      productos: [
        {
          uuid: 'prod-arroz',
          nombre: 'Arroz Costeño',
          unidad: 'kg',
          precio_venta: '4.50',
          stock_actual: '12.000',
          stock_minimo: '10.000',
          codigo_barras: null,
          tiene_vencimiento: false,
          foto: null,
          costo_ultimo: null,
          vence_el: null,
          bajo_minimo: false,
          descuadre: false,
          vence_pronto: false,
          vencido: false,
          stock_por_puesto: [
            { puesto_uuid: 'u-p1', corto: 'P1', nombre: 'Puesto 1', stock: '2.000' },
            { puesto_uuid: 'u-p2', corto: 'P2', nombre: 'Almacén', stock: '10.000' },
          ],
          lotes: [
            {
              ubicacion_uuid: 'u-p2-e1',
              ubicacion_corto: 'P2-E01',
              ubicacion_nombre: 'Estante 1',
              vence_el: null,
              cantidad: '10.000',
            },
          ],
        },
      ],
    } as never)

    render(<Traslados />)
    fireEvent.click(screen.getByRole('button', { name: 'Mínimos por trasladar (1)' }))

    await waitFor(() => {
      expect(screen.getByText(/Recoger en: P2-E01 · Estante 1 \(Almacén\)/)).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Preparar traslado' }))

    await waitFor(() => {
      expect(document.querySelector('[data-ai-id="traslados.preparado-aviso"]')).not.toBeNull()
    })
    expect(document.querySelector('[data-ai-id="traslados.lista"]')?.textContent).toContain('Arroz Costeño')
  })
})
