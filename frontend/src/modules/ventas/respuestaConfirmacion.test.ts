import { describe, expect, it } from 'vitest'
import { clasificarRespuesta } from './respuestaConfirmacion'

describe('respuesta a "¿Guardo la venta…?" (Orden 7)', () => {
  it.each(['sí', 'Sí, guárdala', 'dale', 'ya', 'correcto', 'ok', 'está bien', 'claro que sí', 'confírmala'])(
    '«%s» es sí',
    (dicho) => expect(clasificarRespuesta(dicho)).toBe('si'),
  )

  it.each(['no', 'espera', 'cambia el arroz', 'todavía', 'mejor no', 'revísala primero', 'cancela'])(
    '«%s» es no',
    (dicho) => expect(clasificarRespuesta(dicho)).toBe('no'),
  )

  it.each(['', 'mmm', 'medio kilo de arroz', 'no, sí guárdala', '¿cuánto es?'])(
    '«%s» no se entiende: no hace nada',
    (dicho) => expect(clasificarRespuesta(dicho)).toBeNull(),
  )
})
