import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useVozSalida } from './voz'

class UtteranceFalsa {
  text: string
  lang = ''
  voice: unknown = null
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(text: string) {
    this.text = text
  }
}

describe('voz de salida del Asistente (ADR-073)', () => {
  const originalSynth = window.speechSynthesis
  const originalUtterance = globalThis.SpeechSynthesisUtterance
  const originalFetch = globalThis.fetch
  const originalAudio = globalThis.Audio
  const originalCreateUrl = URL.createObjectURL
  const originalRevokeUrl = URL.revokeObjectURL

  afterEach(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: originalSynth, configurable: true })
    globalThis.SpeechSynthesisUtterance = originalUtterance
    globalThis.fetch = originalFetch
    globalThis.Audio = originalAudio
    URL.createObjectURL = originalCreateUrl
    URL.revokeObjectURL = originalRevokeUrl
    vi.restoreAllMocks()
  })

  it('sin Piper usa speechSynthesis en es-PE y llama alTerminar al finalizar', () => {
    let ultima: UtteranceFalsa | null = null
    const speak = vi.fn((u: UtteranceFalsa) => {
      ultima = u
    })
    const cancel = vi.fn()
    Object.defineProperty(window, 'speechSynthesis', {
      value: { speak, cancel, getVoices: () => [], resume: vi.fn() },
      configurable: true,
    })
    globalThis.SpeechSynthesisUtterance = UtteranceFalsa as unknown as typeof SpeechSynthesisUtterance

    const { result } = renderHook(() => useVozSalida({ vozLocal: false }))
    expect(result.current.soportado).toBe(true)

    const alTerminar = vi.fn()
    act(() => result.current.hablar('Hola, vendiste S/ 100.00.', alTerminar))
    expect(speak).toHaveBeenCalledTimes(1)
    expect((ultima as unknown as UtteranceFalsa).lang).toBe('es-PE')
    expect(result.current.hablando).toBe(true)

    act(() => (ultima as unknown as UtteranceFalsa).onend?.())
    expect(result.current.hablando).toBe(false)
    expect(alTerminar).toHaveBeenCalledTimes(1)
  })

  it('callar() cancela la lectura sin disparar alTerminar', () => {
    let ultima: UtteranceFalsa | null = null
    const cancel = vi.fn(() => {
      // Chrome dispara onerror al cancelar: no debe reabrir el micrófono
      ultima?.onerror?.()
    })
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak: (u: UtteranceFalsa) => {
          ultima = u
        },
        cancel,
        getVoices: () => [],
      },
      configurable: true,
    })
    globalThis.SpeechSynthesisUtterance = UtteranceFalsa as unknown as typeof SpeechSynthesisUtterance

    const { result } = renderHook(() => useVozSalida({ vozLocal: false }))
    const alTerminar = vi.fn()
    act(() => result.current.hablar('Texto largo', alTerminar))
    act(() => result.current.callar())
    expect(cancel).toHaveBeenCalled()
    expect(result.current.hablando).toBe(false)
    expect(alTerminar).not.toHaveBeenCalled()
  })

  it('con vozLocal=true pide /api/asistente/hablar y reproduce el audio WAV', async () => {
    const audioCreado = {
      onended: null as (() => void) | null,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      removeAttribute: vi.fn(),
      src: '',
      dataset: {} as Record<string, string>,
    }
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['wav'], { type: 'audio/wav' }),
    }) as unknown as typeof fetch
    URL.createObjectURL = vi.fn(() => 'blob:piper-wav')
    URL.revokeObjectURL = vi.fn()
    globalThis.Audio = vi.fn(function () {
      return audioCreado
    }) as unknown as typeof Audio

    const { result } = renderHook(() => useVozSalida({ vozLocal: true }))
    const alTerminar = vi.fn()
    await act(async () => {
      result.current.hablar('Listo.', alTerminar)
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/asistente/hablar',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(audioCreado.play).toHaveBeenCalled()
    act(() => audioCreado.onended?.())
    expect(alTerminar).toHaveBeenCalledTimes(1)
  })

  it('en el teléfono usa el MISMO reproductor que se destrabó al tocar «Hablar»', async () => {
    // Owner 2026-12-12: sonaba la voz del navegador porque el teléfono bloqueaba un audio nuevo
    const reproductor = {
      onended: null as (() => void) | null,
      onerror: null as (() => void) | null,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      removeAttribute: vi.fn(),
      src: '',
      dataset: {} as Record<string, string>,
    }
    const crear = vi.fn(function () {
      return reproductor
    })
    globalThis.Audio = crear as unknown as typeof Audio
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['wav'], { type: 'audio/wav' }),
    }) as unknown as typeof fetch
    URL.createObjectURL = vi.fn(() => 'blob:piper-wav')
    URL.revokeObjectURL = vi.fn()

    const { result } = renderHook(() => useVozSalida({ vozLocal: true }))
    await act(async () => {
      result.current.desbloquear()
      await Promise.resolve()
    })
    expect(reproductor.dataset.destrabado).toBe('1')
    await act(async () => {
      result.current.hablar('Listo.')
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(crear).toHaveBeenCalledTimes(1)
    expect(reproductor.src).toBe('blob:piper-wav')
    expect(reproductor.play).toHaveBeenCalledTimes(2)
  })
})

describe('frase por frase (owner, 2026-12-12: latencia y qué parte lee)', () => {
  it('frasesDe parte en frases sin perder nada del texto', async () => {
    const { frasesDe } = await import('./voz')
    const texto = '¡Hola! Sí, te escucho. ¿En qué te ayudo?\n1. El nombre\n2. El precio: S/ 2.10.'
    const frases = frasesDe(texto)
    expect(frases.map((f) => f.texto.trim())).toEqual([
      '¡Hola!',
      'Sí, te escucho.',
      '¿En qué te ayudo?',
      '1. El nombre',
      '2. El precio:',
      'S/ 2.10.',
    ])
    expect(frases.map((f) => f.texto + f.separador).join('')).toBe(texto)
  })

  it('la voz del navegador no recibe ? ni !', async () => {
    const { paraVozDelNavegador } = await import('./voz')
    expect(paraVozDelNavegador('Hola! En qué te ayudo?')).toBe('Hola. En qué te ayudo.')
  })

  it('con Piper pide cada frase aparte, suena la primera sin esperar las demás y dice cuál suena', async () => {
    const pedidas: string[] = []
    globalThis.fetch = vi.fn((_url: string, init: { body: string }) => {
      pedidas.push(JSON.parse(init.body).texto)
      return Promise.resolve(new Response(new Blob(['wav']), { status: 200 }))
    }) as unknown as typeof fetch
    URL.createObjectURL = vi.fn(() => `blob:${pedidas.length}`)
    URL.revokeObjectURL = vi.fn()
    const audios: AudioFalso[] = []
    class AudioFalso {
      src = ''
      dataset: Record<string, string> = {}
      onended: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor() {
        audios.push(this)
      }
      play = vi.fn(() => Promise.resolve())
      pause = vi.fn()
      removeAttribute = vi.fn()
    }
    globalThis.Audio = AudioFalso as unknown as typeof Audio
    const { useVozSalida: usar } = await import('./voz')
    const { result } = renderHook(() => usar({ vozLocal: true }))
    const alTerminar = vi.fn()
    await act(async () => {
      result.current.hablar('¡Hola! Vendiste S/ 2.10 hoy.', alTerminar, 3)
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(pedidas).toEqual(['Hola!', 'Vendiste 2 soles con 10 céntimos hoy.'])
    expect(result.current.leyendo).toEqual({ clave: 3, frase: 0 })
    expect(audios).toHaveLength(1)
    await act(async () => {
      audios[0].onended?.()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.leyendo).toEqual({ clave: 3, frase: 1 })
    act(() => audios[0].onended?.())
    expect(result.current.leyendo).toBeNull()
    expect(alTerminar).toHaveBeenCalledTimes(1)
  })
})
