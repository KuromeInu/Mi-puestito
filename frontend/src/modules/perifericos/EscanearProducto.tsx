import { useState } from 'react'
import { useNavegacion } from '../../stores/navegacion'
import { Boton, Nota } from '../../ui/componentes'
import { EscanearCodigo } from './EscanearCodigo'

/**
 * Escanear el código de barras de un producto donde se elige o se escribe uno (Ventas,
 * Compras, Gestión): busca el código en la lista que se le da y entrega el producto.
 * Si ningún producto tiene ese código, lo dice en palabras y ofrece ir a Productos
 * para crearlo con su código. Donde el navegador no trae lector, no aparece (D-30).
 *
 * Un test (pruebas/escaner-productos.test.ts) exige que todo campo de producto lo ofrezca.
 */

/** Lo mínimo que se necesita de un producto para reconocerlo por su código */
export interface ConCodigo {
  codigo_barras: string | null
}

/** El producto con ese código (sin espacios a los lados), o undefined */
export function buscarPorCodigo<P extends ConCodigo>(productos: P[], codigo: string): P | undefined {
  const limpio = codigo.trim()
  if (!limpio) return undefined
  return productos.find((p) => p.codigo_barras !== null && p.codigo_barras.trim() === limpio)
}

export function EscanearProducto<P extends ConCodigo>({
  aiId,
  productos,
  alEncontrar,
  etiqueta = 'Escanear el producto',
}: {
  aiId: string
  productos: P[]
  alEncontrar: (producto: P) => void
  etiqueta?: string
}) {
  const [noExiste, setNoExiste] = useState<string | null>(null)
  return (
    <>
      <EscanearCodigo
        aiId={aiId}
        etiqueta={etiqueta}
        alEncontrar={(codigo) => {
          const producto = buscarPorCodigo(productos, codigo)
          setNoExiste(producto ? null : codigo)
          if (producto) alEncontrar(producto)
        }}
      />
      {noExiste && (
        <div data-ai-id={`${aiId}-no-existe`}>
          <Nota>{`No tengo ese código (${noExiste}). ¿Lo creas en Productos?`}</Nota>
          <Boton
            aiId={`${aiId}-crear`}
            variante="discreto"
            onClick={() => useNavegacion.getState().irA('inventario')}
          >
            Crear en Productos
          </Boton>
        </div>
      )}
    </>
  )
}
