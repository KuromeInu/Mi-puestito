import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNavegacion } from '../../stores/navegacion'
import { useSesion } from '../../stores/sesion'
import { AsistenteFlotante } from './Asistente'
import { useConversacion } from '../../stores/conversacion'

const abortarMock = vi.fn()
const detenerMock = vi.fn()
const iniciarMock = vi.fn()

class ReconocimientoFalso {
  lang = ''
  interimResults = true
  continuous = false
  onresult: null = null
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

  it('«Opciones» abre Voz y Pantalla completa en una barra aparte', () => {
    render(<AsistenteFlotante />)
    expect(document.querySelector('[data-ai-id="asistente-ventana.barra-opciones"]')).toBeNull()
    fireEvent.click(document.querySelector('[data-ai-id="asistente-ventana.opciones"]') as HTMLElement)
    expect(document.querySelector('[data-ai-id="asistente-ventana.barra-opciones"]')).not.toBeNull()
    expect(document.querySelector('[data-ai-id="asistente-ventana.voz"]')).not.toBeNull()
    expect(document.querySelector('[data-ai-id="asistente-ventana.ampliar"]')).not.toBeNull()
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
})
