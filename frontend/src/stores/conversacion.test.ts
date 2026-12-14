import { beforeEach, describe, expect, it } from 'vitest'
import { baseDe } from '../sincronizacion/base-local'
import { MAX_GUARDADOS, SALUDO, useConversacion } from './conversacion'

/** Simula recargar la app: el store vuelve a su estado inicial y lee lo guardado */
async function recargar(proyecto: string) {
  useConversacion.setState({ proyecto: null, mensajes: [{ quienHabla: 'asistente', texto: SALUDO }] })
  useConversacion.getState().usarProyecto(proyecto)
  await useConversacion.getState().cargando
}

/** Espera a que terminen las escrituras pendientes en IndexedDB */
const guardado = async () => {
  await useConversacion.getState().cargando
  await new Promise((listo) => setTimeout(listo, 0))
}

describe('la conversación con el Asistente se guarda en el dispositivo (D-26)', () => {
  beforeEach(async () => {
    await Promise.all(['demo', 'anita'].map((p) => baseDe(p).conversacion.clear()))
    useConversacion.setState({ proyecto: null })
  })

  it('sobrevive a recargar la app', async () => {
    await recargar('demo')
    useConversacion.getState().agregar({ quienHabla: 'operador', texto: '¿Cuánto vendí hoy?' })
    useConversacion
      .getState()
      .agregar({ quienHabla: 'asistente', texto: 'Vendiste S/ 485.50.', idRespuesta: 'x' })
    await guardado()

    await recargar('demo')
    const textos = useConversacion.getState().mensajes.map((m) => m.texto)
    expect(textos).toEqual([SALUDO, '¿Cuánto vendí hoy?', 'Vendiste S/ 485.50.'])
  })

  it('"Limpiar conversación" la borra también del dispositivo', async () => {
    await recargar('demo')
    useConversacion.getState().agregar({ quienHabla: 'operador', texto: 'hola' })
    await guardado()
    useConversacion.getState().empezarDeNuevo()
    await guardado()

    await recargar('demo')
    expect(useConversacion.getState().mensajes).toHaveLength(1)
  })

  it('guarda solo los últimos mensajes', async () => {
    await recargar('demo')
    for (let i = 0; i < MAX_GUARDADOS + 5; i++) {
      useConversacion.getState().agregar({ quienHabla: 'operador', texto: `pregunta ${i}` })
    }
    await guardado()

    await recargar('demo')
    const mensajes = useConversacion.getState().mensajes
    expect(mensajes).toHaveLength(MAX_GUARDADOS + 1)
    expect(mensajes[1].texto).toBe('pregunta 5')
  })

  it('acota también la lista en memoria para evitar que el chat crezca sin límite', () => {
    useConversacion.setState({ proyecto: 'demo', mensajes: [{ quienHabla: 'asistente', texto: SALUDO }] })
    for (let i = 0; i < MAX_GUARDADOS + 12; i++) {
      useConversacion.getState().agregar({ quienHabla: 'operador', texto: `turno ${i}` })
    }
    const enMemoria = useConversacion.getState().mensajes
    expect(enMemoria).toHaveLength(MAX_GUARDADOS + 1)
    expect(enMemoria[0].texto).toBe(SALUDO)
    expect(enMemoria[1].texto).toBe('turno 12')
  })

  it('cada negocio tiene la suya', async () => {
    await recargar('demo')
    useConversacion.getState().agregar({ quienHabla: 'operador', texto: 'pregunta de práctica' })
    await guardado()

    await recargar('anita')
    expect(useConversacion.getState().mensajes).toHaveLength(1)
    await recargar('demo')
    expect(useConversacion.getState().mensajes[1].texto).toBe('pregunta de práctica')
  })

  it('lo valorado y lo olvidado también se recuerda', async () => {
    await recargar('demo')
    useConversacion.getState().agregar({
      quienHabla: 'asistente',
      texto: 'Lo tendré en cuenta.',
      idRespuesta: 'r1',
      recordado: [{ uuid: 'u1', texto: 'Los sábados vendo menú' }],
    })
    useConversacion.getState().marcarValorada(1)
    useConversacion.getState().marcarOlvidado(1, 'u1')
    await guardado()

    await recargar('demo')
    const mensaje = useConversacion.getState().mensajes[1]
    expect(mensaje.valorada).toBe(true)
    expect(mensaje.olvidados).toEqual(['u1'])
  })

  it('lo dicho mientras se leía lo guardado no se pierde', async () => {
    await recargar('demo')
    useConversacion.getState().agregar({ quienHabla: 'operador', texto: 'antes' })
    await guardado()

    useConversacion.setState({ proyecto: null })
    useConversacion.getState().usarProyecto('demo')
    useConversacion.getState().agregar({ quienHabla: 'operador', texto: 'después' })
    await guardado()

    expect(useConversacion.getState().mensajes.map((m) => m.texto)).toEqual([SALUDO, 'antes', 'después'])
    await recargar('demo')
    expect(useConversacion.getState().mensajes.map((m) => m.texto)).toEqual([SALUDO, 'antes', 'después'])
  })

  it('«Deshacer» devuelve lo borrado con «Limpiar», también al dispositivo', async () => {
    await recargar('demo')
    useConversacion.getState().agregar({ quienHabla: 'operador', texto: 'hola' })
    useConversacion.getState().empezarDeNuevo()
    expect(useConversacion.getState().borrada).toHaveLength(2)
    useConversacion.getState().deshacerLimpiar()
    await guardado()
    await recargar('demo')
    expect(useConversacion.getState().mensajes.map((m) => m.texto)).toEqual([SALUDO, 'hola'])
  })

  it('«Corregir» quita el mensaje y su respuesta, y devuelve lo dicho', async () => {
    await recargar('demo')
    const { agregar } = useConversacion.getState()
    agregar({ quienHabla: 'operador', texto: '¿Cuánto vendí hoy?' })
    agregar({ quienHabla: 'asistente', texto: 'S/ 485.50' })
    agregar({ quienHabla: 'operador', texto: 'medio kilo de aros' })
    agregar({ quienHabla: 'asistente', texto: 'No encontré «aros».' })
    expect(useConversacion.getState().retirarDesde(3)).toBe('medio kilo de aros')
    expect(useConversacion.getState().mensajes.map((m) => m.texto)).toEqual([
      SALUDO,
      '¿Cuánto vendí hoy?',
      'S/ 485.50',
    ])
    // Una respuesta del Asistente no se "corrige"
    expect(useConversacion.getState().retirarDesde(2)).toBe('')
  })
})
