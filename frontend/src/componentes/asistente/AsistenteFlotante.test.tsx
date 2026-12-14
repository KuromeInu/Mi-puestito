import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as cliente from '../../api/cliente'
import { useNavegacion } from '../../stores/navegacion'
import { useSesion } from '../../stores/sesion'
import { Asistente, AsistenteFlotante } from './Asistente'
import { useConversacion } from '../../stores/conversacion'

const abortarMock = vi.fn()
const detenerMock = vi.fn()
const iniciarMock = vi.fn()
let emitirResultado:
  | ((evento: {
      resultIndex: number
      results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
    }) => void)
  | null = null

class ReconocimientoFalso {
  lang = ''
  interimResults = true
  continuous = false
  set onresult(cb: typeof emitirResultado) {
    emitirResultado = cb
  }
  get onresult() {
    return emitirResultado
  }
  onerror: null = null
  onend: null = null
  onstart: (() => void) | null = null
  start = () => {
    iniciarMock()
    this.onstart?.()
  }
  stop = detenerMock
  abort = abortarMock
}

describe('AsistenteFlotante (chat en paralelo y barra viva achicada)', () => {
  const originalPlay = HTMLMediaElement.prototype.play
  const originalPause = HTMLMediaElement.prototype.pause
  const originalSynth = window.speechSynthesis

  beforeEach(() => {
    abortarMock.mockClear()
    detenerMock.mockClear()
    iniciarMock.mockClear()
    localStorage.clear()
    useSesion.setState({ proyecto: 'demo', rol: 'dueno' })
    useNavegacion.setState({ asistenteFlotante: true, asistenteAchicado: false, menuPlegado: false })
    useConversacion.getState().empezarDeNuevo()
    Object.defineProperty(window, 'SpeechRecognition', { value: ReconocimientoFalso, configurable: true })
    Object.defineProperty(window, 'speechSynthesis', {
      value: { speak: vi.fn(), cancel: vi.fn(), getVoices: () => [], resume: vi.fn() },
      configurable: true,
    })
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
    HTMLMediaElement.prototype.pause = vi.fn()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    emitirResultado = null
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition
    Object.defineProperty(window, 'speechSynthesis', { value: originalSynth, configurable: true })
    HTMLMediaElement.prototype.play = originalPlay
    HTMLMediaElement.prototype.pause = originalPause
  })

  it('abajo muestra solo «Hablar» cuando está vacío y cambia a «Enviar» al escribir', () => {
    render(<AsistenteFlotante />)
    expect(document.querySelector('[data-ai-id="asistente-ventana.hablar"]')).not.toBeNull()
    expect(document.querySelector('[data-ai-id="asistente-ventana.enviar"]')).toBeNull()
    expect(document.querySelector('[data-ai-id="asistente-ventana.voz"]')).toBeNull()

    const campo = screen.getByLabelText('Escribe tu pregunta')
    fireEvent.change(campo, { target: { value: 'hola' } })
    expect(document.querySelector('[data-ai-id="asistente-ventana.enviar"]')).not.toBeNull()
    expect(document.querySelector('[data-ai-id="asistente-ventana.hablar"]')).toBeNull()
  })

  it('«Opciones» abre Voz, ¿Cómo funciona? y Pantalla completa en una barra fija', () => {
    render(<AsistenteFlotante />)
    expect(document.querySelector('[data-ai-id="asistente-ventana.barra-opciones"]')).toBeNull()
    fireEvent.click(document.querySelector('[data-ai-id="asistente-ventana.opciones"]') as HTMLElement)
    expect(document.querySelector('[data-ai-id="asistente-ventana.barra-opciones"]')).not.toBeNull()
    expect(document.querySelector('[data-ai-id="asistente-ventana.voz"]')).not.toBeNull()
    expect(document.querySelector('[data-ai-id="asistente-ventana.como-funciona-abrir"]')).not.toBeNull()
    expect(document.querySelector('[data-ai-id="asistente-ventana.ampliar"]')).not.toBeNull()
  })

  it('en el apartado mantiene fijas las opciones arriba y escribe lo dictado en el cuadro de pregunta', () => {
    useConversacion.getState().agregar({ quienHabla: 'operador', texto: 'hola' })
    render(<Asistente />)

    const barra = document.querySelector('[data-ai-id="asistente.barra-opciones"]') as HTMLElement
    const mensajes = document.querySelector('[data-ai-id="asistente.conversacion"]') as HTMLElement
    expect(barra).not.toBeNull()
    expect(mensajes.contains(barra)).toBe(false)
    expect(barra.querySelector('[data-ai-id="asistente.a-ventana"]')).not.toBeNull()
    expect(barra.querySelector('[data-ai-id="asistente.limpiar"]')).not.toBeNull()
    expect(barra.querySelector('[data-ai-id="asistente.ver-recuerdos"]')).not.toBeNull()
    expect(barra.querySelector('[data-ai-id="asistente.como-funciona-abrir"]')).not.toBeNull()

    fireEvent.click(barra.querySelector('[data-ai-id="asistente.como-funciona-abrir"]') as HTMLElement)
    expect(document.querySelector('[data-ai-id="asistente.como-funciona"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))

    fireEvent.click(document.querySelector('[data-ai-id="asistente.hablar"]') as HTMLElement)
    act(() => {
      emitirResultado?.({
        resultIndex: 0,
        results: [{ isFinal: false, 0: { transcript: 'cuánto vendí hoy' } }],
      })
    })
    const input = screen.getByLabelText('Escribe tu pregunta') as HTMLInputElement
    expect(input.value).toBe('cuánto vendí hoy')
    const bloqueEscucha = document.querySelector('[data-ai-id="asistente.escuchando"]') as HTMLElement
    expect(bloqueEscucha).not.toBeNull()
    expect(bloqueEscucha.textContent).not.toContain('cuánto vendí hoy')
  })

  it('en el saludo inicial de la ventana no muestra «Escuchar» ni valoración', () => {
    render(<AsistenteFlotante />)
    expect(screen.queryByRole('button', { name: 'Escuchar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Me sirvió' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'No me sirvió' })).toBeNull()
  })

  it('al achicar conserva la escucha activa y permite seguir hablando desde la barra', () => {
    render(<AsistenteFlotante />)
    fireEvent.click(document.querySelector('[data-ai-id="asistente-ventana.hablar"]') as HTMLElement)
    expect(iniciarMock).toHaveBeenCalledTimes(1)

    fireEvent.click(document.querySelector('[data-ai-id="asistente-ventana.achicar"]') as HTMLElement)
    expect(abortarMock).not.toHaveBeenCalled()
    expect(document.querySelector('[data-ai-id="asistente-ventana.barra-min"]')).not.toBeNull()
    const botonMin = document.querySelector('[data-ai-id="asistente-ventana.hablar"]') as HTMLElement
    expect(botonMin).not.toBeNull()
    expect(botonMin.textContent).toBe('Listo, enviar')
  })

  it('excluye del historial los avisos locales de fallo de conexión', async () => {
    const pedirSpy = vi.spyOn(cliente, 'pedir').mockImplementation(async (metodo, ruta) => {
      if (metodo === 'GET' && ruta === '/api/asistente/estado') {
        return { listo: true, puede_guardar_llave: true, llave_guardada: false, voz_local: false }
      }
      return {
        respuesta: 'Sí, aquí estoy.',
        acciones: [],
        borrador: null,
        formulario: null,
        recordado: [],
        pedir_confirmacion: false,
        id_respuesta: 'r-ok',
        modelo: 'test',
      }
    })

    useConversacion.getState().agregar({ quienHabla: 'operador', texto: 'Hola me escuchas' })
    useConversacion.getState().agregar({
      quienHabla: 'asistente',
      texto: 'No pude conectarme. El Asistente necesita internet; lo demás de la app sigue funcionando.',
      esError: true,
    })

    render(<Asistente />)
    const campo = screen.getByLabelText('Escribe tu pregunta')
    fireEvent.change(campo, { target: { value: 'me escuchas ahora' } })
    fireEvent.click(document.querySelector('[data-ai-id="asistente.enviar"]') as HTMLElement)

    await waitFor(() => {
      expect(pedirSpy).toHaveBeenCalledWith(
        'POST',
        '/api/asistente/preguntar',
        expect.objectContaining({
          mensaje: 'me escuchas ahora',
          historial: [],
        }),
      )
    })
  })
})
