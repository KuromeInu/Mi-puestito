/**
 * Lo que la voz lee (owner, 2026-12-12: «menciona de forma hablada los símbolos "" o ¿?»).
 *
 * La pantalla muestra el texto tal cual; la voz recibe una versión para el oído: sin comillas,
 * sin signos de apertura (¿ ¡), sin formato (asteriscos, viñetas), con los montos en palabras
 * («S/ 2.10» → «2 soles con 10 céntimos») y los decimales con coma. El ? y el ! finales se
 * quedan: dan la entonación de pregunta o exclamación.
 */

function soles(entero: string, centimos: string | undefined): string {
  const n = Number(entero.replace(/,/g, ''))
  const c = Number(centimos ?? '0')
  const parteSoles = n === 0 ? '' : n === 1 ? '1 sol' : `${n} soles`
  const parteCentimos = c === 0 ? '' : `${c} céntimos`
  if (parteSoles && parteCentimos) return `${parteSoles} con ${parteCentimos}`
  return parteSoles || parteCentimos || '0 soles'
}

export function textoParaLeer(texto: string): string {
  let t = texto
  // Montos: «S/ 1,250.50», «S/2.10», «S/ 12»
  t = t.replace(/S\/\s?(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?/g, (_, entero: string, centimos?: string) =>
    soles(entero, centimos?.padEnd(2, '0')),
  )
  // Formato de texto: negritas, cursivas, títulos, código
  t = t.replace(/[*_#`]+/g, '')
  // Viñetas y listas numeradas al inicio de una línea
  t = t.replace(/^\s*(?:[-•·]|\d+[.)])\s+/gm, '')
  // Cada línea es una frase: si no termina en signo, lleva punto
  t = t
    .split(/\n+/)
    .map((linea) => linea.trim())
    .filter(Boolean)
    .map((linea) => (/[.!?:;,]$/.test(linea) ? linea : `${linea}.`))
    .join(' ')
  // Comillas de todo tipo y signos de apertura
  t = t.replace(/[«»“”„"‘’‹›¿¡]/g, '')
  // Paréntesis y corchetes: una pausa
  t = t.replace(/\s*[([{]\s*/g, ', ').replace(/\s*[)\]}]\s*/g, ', ')
  // Flechas, separadores y signos que no se pronuncian
  t = t.replace(/\s*(?:→|->|=>|·|\||—|–)\s*/g, ', ')
  t = t.replace(/…/g, '.')
  t = t.replace(/[<>~^]/g, ' ')
  // «Yape/Plin» → «Yape o Plin»
  t = t.replace(/(\p{L})\s*\/\s*(\p{L})/gu, '$1 o $2')
  // Decimales con coma (se lee «cero coma cinco», no «cero punto cinco»)
  t = t.replace(/(\d)\.(\d)/g, '$1,$2')
  t = t.replace(/\bkg\b/gi, 'kilos')
  // Emojis y pictogramas
  t = t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
  // Limpieza de comas y espacios sobrantes
  t = t
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*,+/g, ',')
    .replace(/,\s*([.!?;:])/g, '$1')
    .replace(/([.!?;:])\s*,/g, '$1')
    .replace(/^[\s,]+/, '')
  return t.trim()
}
