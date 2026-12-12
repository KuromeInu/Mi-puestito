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

  it('"Empezar una conversación nueva" la borra también del dispositivo', async () => {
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
})
