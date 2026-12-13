import { useEffect, useMemo, useRef, useState } from 'react'
import { pedir } from '../../api/cliente'
import type { ClienteCable } from '../../api/contrato'
import { senalar } from '../asistente/senalar'
import { useInventario } from '../../modules/inventario/almacen'
import { PANTALLAS, useNavegacion } from '../../stores/navegacion'
import { rolAlcanza, useSesion } from '../../stores/sesion'
import { normalizar } from '../../texto/normalizar'
import { Icono } from '../../ui/iconos'
import estilos from './BarraSuperior.module.css'

const MAX_RESULTADOS = 8

interface ResultadoBusqueda {
  clave: string
  tipo: 'Pantalla' | 'Producto' | 'Cliente'
  titulo: string
  subtitulo?: string
  elegir: () => void
}

/**
 * Buscador rápido global en la barra superior: salta con un toque a cualquier pantalla
 * permitida, producto (por nombre o código) o cliente sin salir de donde estás.
 */
export function BuscadorGlobal({
  enMovil = false,
  abiertoMovil = false,
  alAlternarMovil,
  alCerrarMovil,
}: {
  enMovil?: boolean
  abiertoMovil?: boolean
  alAlternarMovil?: () => void
  alCerrarMovil?: () => void
}) {
  const rol = useSesion((estado) => estado.rol)
  const proyecto = useSesion((estado) => estado.proyecto)
  const irA = useNavegacion((estado) => estado.irA)
  const productos = useInventario((estado) => estado.productos)
  const proyectoInventario = useInventario((estado) => estado.proyecto)
  const iniciarInventario = useInventario((estado) => estado.iniciar)

  const [consulta, setConsulta] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [clientes, setClientes] = useState<ClienteCable[]>([])
  const cargadoClientes = useRef<string | null>(null)
  const contenedor = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const prepararDatos = () => {
    if (!proyecto) return
    if (proyectoInventario !== proyecto || productos.length === 0) {
      void iniciarInventario(proyecto).catch(() => {})
    }
    if (cargadoClientes.current !== proyecto) {
      cargadoClientes.current = proyecto
      void pedir<ClienteCable[]>('GET', '/api/ventas/clientes')
        .then(setClientes)
        .catch(() => {})
    }
  }

  useEffect(() => {
    if (!abiertoMovil) return
    prepararDatos()
    inputRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- prepararDatos lee proyecto/tienda al abrir
  }, [abiertoMovil])

  useEffect(() => {
    if (!abierto) return
    const alEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false)
        alCerrarMovil?.()
      }
    }
    const alTocarFuera = (e: PointerEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) {
        setAbierto(false)
      }
    }
    window.addEventListener('keydown', alEsc)
    window.addEventListener('pointerdown', alTocarFuera)
    return () => {
      window.removeEventListener('keydown', alEsc)
      window.removeEventListener('pointerdown', alTocarFuera)
    }
  }, [abierto, alCerrarMovil])

  const resultados = useMemo(() => {
    const limpio = normalizar(consulta)
    if (!limpio) return []
    const lista: ResultadoBusqueda[] = []

    for (const p of PANTALLAS) {
      if (!rolAlcanza(rol, p.rol)) continue
      if (normalizar(p.nombre).includes(limpio) || normalizar(p.ayuda).includes(limpio)) {
        lista.push({
          clave: `pantalla-${p.clave}`,
          tipo: 'Pantalla',
          titulo: p.nombre,
          subtitulo: p.ayuda,
          elegir: () => irA(p.clave),
        })
      }
    }

    for (const prod of productos) {
      const porCodigo = prod.codigo_barras ? normalizar(prod.codigo_barras).includes(limpio) : false
      if (normalizar(prod.nombre).includes(limpio) || porCodigo) {
        const puedeIrAProductos = rolAlcanza(rol, 'gestor')
        lista.push({
          clave: `producto-${prod.uuid}`,
          tipo: 'Producto',
          titulo: prod.nombre,
          subtitulo: prod.codigo_barras ?? undefined,
          elegir: () => {
            if (puedeIrAProductos) {
              irA('inventario')
              void senalar(`inventario.producto-${prod.uuid}`)
            } else {
              irA('ventas')
            }
          },
        })
      }
    }

    for (const cli of clientes) {
      if (normalizar(cli.nombre).includes(limpio)) {
        lista.push({
          clave: `cliente-${cli.uuid}`,
          tipo: 'Cliente',
          titulo: cli.nombre,
          elegir: () => {
            irA('fiados')
            void senalar(`fiados.cliente-${cli.uuid}`)
          },
        })
      }
    }

    return lista.slice(0, MAX_RESULTADOS)
  }, [consulta, rol, productos, clientes, irA])

  const seleccionar = (item: ResultadoBusqueda) => {
    setConsulta('')
    setAbierto(false)
    alCerrarMovil?.()
    item.elegir()
  }

  if (enMovil) {
    return (
      <button
        type="button"
        className={estilos.botonBuscarMovil}
        data-ai-id="barra.buscar-abrir"
        aria-expanded={abiertoMovil}
        onClick={alAlternarMovil}
      >
        <Icono nombre="buscar" tamano="1.1rem" />
        <span>Buscar</span>
      </button>
    )
  }

  return (
    <div ref={contenedor} className={estilos.buscadorContenedor}>
      <div className={estilos.campoBuscar}>
        <Icono nombre="buscar" tamano="1.15rem" />
        <input
          ref={inputRef}
          type="search"
          data-ai-id="barra.buscar"
          aria-label="Buscar producto, cliente o pantalla"
          placeholder="Buscar producto, cliente o pantalla…"
          className={estilos.entradaBuscar}
          value={consulta}
          onFocus={() => {
            prepararDatos()
            setAbierto(true)
          }}
          onChange={(e) => {
            setConsulta(e.target.value)
            setAbierto(true)
          }}
        />
        {abiertoMovil && alCerrarMovil && (
          <button
            type="button"
            className={estilos.cerrarMovilBuscar}
            data-ai-id="barra.buscar-cerrar"
            onClick={() => {
              setConsulta('')
              setAbierto(false)
              alCerrarMovil()
            }}
          >
            Cerrar
          </button>
        )}
      </div>
      {abierto && consulta.trim() && (
        <div
          className={estilos.resultadosBuscar}
          role="listbox"
          aria-label="Resultados de búsqueda"
          data-ai-id="barra.buscar-resultados"
        >
          {resultados.length === 0 ? (
            <p className={estilos.vacioBuscar}>Sin coincidencias para «{consulta.trim()}».</p>
          ) : (
            resultados.map((item) => (
              <button
                key={item.clave}
                type="button"
                role="option"
                aria-selected="false"
                className={estilos.opcionBuscar}
                data-ai-id={`barra.buscar-item-${item.clave}`}
                onClick={() => seleccionar(item)}
              >
                <span className={estilos.tipoBuscar}>{item.tipo}</span>
                <span className={estilos.tituloBuscar}>{item.titulo}</span>
                {item.subtitulo && <span className={estilos.subtituloBuscar}>{item.subtitulo}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
