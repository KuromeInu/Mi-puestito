export type TipoCodigoEsperado = 'producto' | 'stand' | 'cualquiera'

/** True si el código tiene el formato de un stand/puesto/estante (`MP-UB-0001`, `P1`, `P1-E01`). */
export function esCodigoStand(codigo: string): boolean {
  const limpio = codigo.trim().toUpperCase()
  return /^MP-UB-\d+$/.test(limpio) || /^P\d+(?:-E\d+)?$/.test(limpio)
}

/** True si corresponde a una etiqueta interna de producto generada por la app (`20...` o `MP-` no stand). */
export function esCodigoProductoInterno(codigo: string): boolean {
  const limpio = codigo.trim().toUpperCase()
  return (
    (/^\d{13}$/.test(limpio) && limpio.startsWith('20')) ||
    (limpio.startsWith('MP-') && !esCodigoStand(limpio))
  )
}

/** Valida que el código leído coincida con el tipo esperado; devuelve el mensaje de error o `null`. */
export function validarCodigoParaTipo(codigo: string, tipo: TipoCodigoEsperado): string | null {
  if (tipo === 'cualquiera') return null
  if (tipo === 'producto' && esCodigoStand(codigo)) {
    return 'Ese código es de un stand o puesto, no de un producto. Apunta al código de barras del producto.'
  }
  if (tipo === 'stand' && !esCodigoStand(codigo)) {
    return 'Ese código es de un producto, no el QR de un stand o puesto. Apunta al QR pegado en el stand.'
  }
  return null
}
