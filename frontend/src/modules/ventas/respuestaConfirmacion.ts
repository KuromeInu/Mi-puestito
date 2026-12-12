/**
 * Lo que respondió la persona, de viva voz, a "¿Guardo la venta…?" (Orden 7, enmienda ADR-049).
 *
 * Regla fija en la app: el modelo nunca decide. Solo se usa mientras la confirmación está a la
 * vista; fuera de ella, un "sí" no guarda nada. Si la respuesta mezcla sí y no ("no, sí
 * guárdala") o no se entiende, devuelve null y la app pide tocar un botón.
 */
export type RespuestaConfirmacion = 'si' | 'no' | null

function plano(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const SI =
  /\b(?:si|sip|guard\w*|grab\w*|dale|ya|correcto|ok|okey|listo|claro|confirm\w*|de acuerdo|esta bien|eso es|asi es|perfecto|hazlo)\b/
const NO =
  /\b(?:no|espera\w*|cambi\w*|todavia|aun no|corrig\w*|revis\w*|cancel\w*|mejor no|para|alto|un momento)\b/

export function clasificarRespuesta(dicho: string): RespuestaConfirmacion {
  const texto = plano(dicho)
  if (!texto) return null
  const si = SI.test(texto)
  const no = NO.test(texto)
  if (si === no) return null
  return si ? 'si' : 'no'
}
