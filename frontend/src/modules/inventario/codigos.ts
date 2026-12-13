/**
 * Códigos de barras internos (prefijo GS1 200 de uso privado en tienda) y patrones
 * vectoriales EAN-13 / Code 128B para imprimir etiquetas en productos sin código propio.
 */

const PARIDAD_EAN13 = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
] as const

const TABLA_L = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
] as const

const TABLA_G = TABLA_L.map((pat) =>
  pat
    .split('')
    .reverse()
    .map((b) => (b === '1' ? '0' : '1'))
    .join(''),
)

const TABLA_R = TABLA_L.map((pat) =>
  pat
    .split('')
    .map((b) => (b === '1' ? '0' : '1'))
    .join(''),
)

// Pesos estándar Code 128 (valores 0..106)
const PATRONES_CODE128 = [
  '212222',
  '222122',
  '222221',
  '121223',
  '121322',
  '131222',
  '122213',
  '122312',
  '132212',
  '221213',
  '221312',
  '231212',
  '112232',
  '122132',
  '122231',
  '113222',
  '123122',
  '123221',
  '223211',
  '221132',
  '221231',
  '213212',
  '223112',
  '312131',
  '311222',
  '321122',
  '321221',
  '312212',
  '322112',
  '322211',
  '212123',
  '212321',
  '232121',
  '111323',
  '131123',
  '131321',
  '112313',
  '132113',
  '132311',
  '211313',
  '231113',
  '231311',
  '112133',
  '112331',
  '132131',
  '113123',
  '113321',
  '133121',
  '313121',
  '211331',
  '231131',
  '213113',
  '213311',
  '213131',
  '311123',
  '311321',
  '331121',
  '312113',
  '312311',
  '332111',
  '314111',
  '221411',
  '431111',
  '111224',
  '111422',
  '121124',
  '121421',
  '141122',
  '141221',
  '112214',
  '112412',
  '122114',
  '122411',
  '142112',
  '142211',
  '241211',
  '221114',
  '413111',
  '241112',
  '134111',
  '111242',
  '121142',
  '121241',
  '114212',
  '124112',
  '124211',
  '411212',
  '421112',
  '421211',
  '212141',
  '214121',
  '412121',
  '111143',
  '111341',
  '131141',
  '114113',
  '114311',
  '411113',
  '411311',
  '113141',
  '114131',
  '311141',
  '411131',
  '211412',
  '211214',
  '211232',
  '2331112',
] as const

export function digitoControlEan13(doceDigitos: string): string {
  if (!/^\d{12}$/.test(doceDigitos)) {
    throw new Error('Se requieren exactamente 12 dígitos para calcular EAN-13.')
  }
  let suma = 0
  for (let i = 0; i < 12; i++) {
    suma += Number(doceDigitos[i]) * (i % 2 === 0 ? 1 : 3)
  }
  return String((10 - (suma % 10)) % 10)
}

export function esEan13Valido(codigo: string): boolean {
  const limpio = codigo.trim()
  if (!/^\d{13}$/.test(limpio)) return false
  return digitoControlEan13(limpio.slice(0, 12)) === limpio[12]
}

export function esCodigoInterno(codigo: string | null | undefined): boolean {
  if (!codigo) return false
  const limpio = codigo.trim()
  return limpio.startsWith('20') && esEan13Valido(limpio)
}

export function generarCodigoInterno(existentes: (string | null | undefined)[], cantidad = 1): string[] {
  const usados = new Set(existentes.map((c) => c?.trim()).filter((c): c is string => Boolean(c)))
  let mayor = 0
  for (const cod of usados) {
    if (/^20\d{11}$/.test(cod)) {
      const seq = Number(cod.slice(2, 12))
      if (seq > mayor) mayor = seq
    }
  }
  const salida: string[] = []
  let siguiente = mayor + 1
  while (salida.length < cantidad) {
    const base = `20${String(siguiente).padStart(10, '0')}`
    const completo = `${base}${digitoControlEan13(base)}`
    if (!usados.has(completo)) {
      usados.add(completo)
      salida.push(completo)
    }
    siguiente += 1
  }
  return salida
}

export function siguienteCodigoInterno(existentes: (string | null | undefined)[]): string {
  return generarCodigoInterno(existentes, 1)[0]
}

export function patronBarrasEan13(codigo: string): string | null {
  const limpio = codigo.trim()
  if (!esEan13Valido(limpio)) return null
  const paridad = PARIDAD_EAN13[Number(limpio[0])]
  let izquierda = ''
  for (let i = 0; i < 6; i++) {
    const digito = Number(limpio[i + 1])
    izquierda += paridad[i] === 'L' ? TABLA_L[digito] : TABLA_G[digito]
  }
  let derecha = ''
  for (let i = 7; i < 13; i++) {
    derecha += TABLA_R[Number(limpio[i])]
  }
  return `101${izquierda}01010${derecha}101`
}

function pesosABits(pesos: string): string {
  let bits = ''
  for (let i = 0; i < pesos.length; i++) {
    bits += (i % 2 === 0 ? '1' : '0').repeat(Number(pesos[i]))
  }
  return bits
}

export function patronBarrasCode128B(texto: string): string | null {
  const limpio = texto.trim()
  if (!limpio) return null
  const valores: number[] = [104] // Start Code B
  let suma = 104
  for (let i = 0; i < limpio.length; i++) {
    const code = limpio.charCodeAt(i)
    if (code < 32 || code > 126) return null
    const val = code - 32
    valores.push(val)
    suma += val * (i + 1)
  }
  valores.push(suma % 103)
  valores.push(106) // Stop
  return valores.map((v) => pesosABits(PATRONES_CODE128[v])).join('')
}
