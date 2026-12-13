import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ESPERA_MICROFONO_MS, IDIOMA_DICTADO, useDictado } from './dictado'

/** Un reconocimiento de voz falso: el test decide qué "se escuchó" */
class ReconocimientoFalso {
  static ultimo: ReconocimientoFalso | null = null
  lang = ''
  interimResults = false
  continuous = true
  onresult: ((evento: unknown) => void) | null = null
  onerror: ((evento: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start = vi.fn()
  stop = vi.fn(() => this.onend?.())
  abort = vi.fn()
  constructor() {
    ReconocimientoFalso.ultimo = this
  }
  oir(texto: string, final: boolean) {
    const resultado = Object.assign([{ transcript: texto }], { isFinal: final })
    this.onresult?.({ resultIndex: 0, results: [resultado] })
  }
}

describe('hablarle al Asistente', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  })

  it('sin dictado en el navegador, no se ofrece', () => {
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar: vi.fn() }))
    expect(result.current.soportado).toBe(false)
  })

  it('muestra lo que va entendiendo y envía el texto completo al terminar', () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const alEscuchar = vi.fn()
    const alTerminar = vi.fn()
    const { result } = renderHook(() => useDictado({ alEscuchar, alTerminar }))
    expect(result.current.soportado).toBe(true)

    act(() => result.current.empezar())
    const reconocimiento = ReconocimientoFalso.ultimo
    expect(reconocimiento?.lang).toBe(IDIOMA_DICTADO)
    expect(result.current.escuchando).toBe(true)

    act(() => reconocimiento?.oir('quiero registrar', false))
    expect(alEscuchar).toHaveBeenLastCalledWith('quiero registrar')
    act(() => reconocimiento?.oir('quiero registrar dos fideos', true))
    act(() => result.current.detener())

    expect(alTerminar).toHaveBeenCalledWith('quiero registrar dos fideos')
    expect(result.current.escuchando).toBe(false)
  })

  it('si no hay permiso de micrófono, lo dice con palabras', () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const alTerminar = vi.fn()
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar }))
    act(() => result.current.empezar())
    act(() => {
      ReconocimientoFalso.ultimo?.onerror?.({ error: 'not-allowed' })
      ReconocimientoFalso.ultimo?.onend?.()
    })
    expect(result.current.aviso).toMatch(/micrófono/)
    expect(alTerminar).not.toHaveBeenCalled()
  })
})

describe('se nota que la app oye (Orden 6)', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  })

  it('distingue micrófono abierto de voz oída y expone lo entendido', () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar: vi.fn() }))
    act(() => result.current.empezar())
    const reconocimiento = ReconocimientoFalso.ultimo as unknown as ReconocimientoFalso & {
      onspeechstart?: () => void
      onspeechend?: () => void
    }
    expect(result.current.escuchando).toBe(true)
    expect(result.current.oyendo).toBe(false)
    expect(result.current.entendido).toBe('')

    act(() => reconocimiento.onspeechstart?.())
    expect(result.current.oyendo).toBe(true)
    act(() => reconocimiento.oir('medio kilo', false))
    expect(result.current.entendido).toBe('medio kilo')
    act(() => reconocimiento.onspeechend?.())
    expect(result.current.oyendo).toBe(false)

    act(() => result.current.detener())
    expect(result.current.escuchando).toBe(false)
    expect(result.current.entendido).toBe('')
  })
})

describe('el micrófono nunca se queda callado (owner, 2026-12-12)', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
    vi.useRealTimers()
  })

  it('pide el micrófono primero y, si lo niegan, dice cómo permitirlo', async () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const negado = Object.assign(new Error('denied'), { name: 'NotAllowedError' })
    const getUserMedia = vi.fn().mockRejectedValue(negado)
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
    ReconocimientoFalso.ultimo = null
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar: vi.fn() }))
    await act(async () => result.current.empezar())
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true })
    expect(result.current.aviso).toMatch(/Permisos → Micrófono → Permitir/)
    expect(ReconocimientoFalso.ultimo).toBeNull()
    expect(result.current.pidiendoPermiso).toBe(false)
  })

  it('con permiso, suelta el micrófono y empieza a escuchar', async () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const pista = { stop: vi.fn() }
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [pista] })
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar: vi.fn() }))
    await act(async () => result.current.empezar())
    expect(pista.stop).toHaveBeenCalled()
    expect(ReconocimientoFalso.ultimo?.start).toHaveBeenCalled()
    expect(result.current.escuchando).toBe(true)
  })

  it('si el navegador no abre el micrófono, lo avisa en vez de quedarse callado', () => {
    vi.useFakeTimers()
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar: vi.fn() }))
    act(() => result.current.empezar())
    const reconocimiento = ReconocimientoFalso.ultimo
    act(() => vi.advanceTimersByTime(ESPERA_MICROFONO_MS + 10))
    expect(reconocimiento?.abort).toHaveBeenCalled()
    expect(result.current.aviso).toMatch(/micrófono no respondió/)
  })

  it('avisa silencio (no-speech), cancela sin enviar y recuerda el permiso en el siguiente turno', async () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const pista = { stop: vi.fn() }
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [pista] })
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })

    const alTerminar = vi.fn()
    const alSilencio = vi.fn()
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar, alSilencio }))

    await act(async () => result.current.empezar())
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    act(() => ReconocimientoFalso.ultimo?.oir('hola', false))
    act(() => result.current.cancelar())
    expect(result.current.escuchando).toBe(false)
    expect(alTerminar).not.toHaveBeenCalled()

    // Segundo turno: ya no vuelve a pedir getUserMedia
    await act(async () => result.current.empezar())
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    act(() => ReconocimientoFalso.ultimo?.onerror?.({ error: 'no-speech' }))
    expect(alSilencio).toHaveBeenCalledTimes(1)
  })
})

describe('la conversación por voz no se corta con un silencio (owner, 2026-12-12)', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    vi.useRealTimers()
  })

  it('si el micrófono cierra sin texto ni error, avisa como silencio', () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const alSilencio = vi.fn()
    const alTerminar = vi.fn()
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar, alSilencio }))
    act(() => result.current.empezar())
    act(() => ReconocimientoFalso.ultimo?.onend?.())
    expect(alSilencio).toHaveBeenCalledTimes(1)
    expect(alTerminar).not.toHaveBeenCalled()
  })

  it('no-speech en la conversación lo maneja quien llama, sin aviso de error', () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const alSilencio = vi.fn()
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar: vi.fn(), alSilencio }))
    act(() => result.current.empezar())
    act(() => {
      ReconocimientoFalso.ultimo?.onerror?.({ error: 'no-speech' })
      ReconocimientoFalso.ultimo?.onend?.()
    })
    expect(alSilencio).toHaveBeenCalledTimes(1)
    expect(result.current.aviso).toBeNull()
  })

  it('si el micrófono nunca arranca, vuelve al estado inicial aunque no llegue onend', () => {
    vi.useFakeTimers()
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconocimientoFalso
    const { result } = renderHook(() => useDictado({ alEscuchar: vi.fn(), alTerminar: vi.fn() }))
    act(() => result.current.empezar())
    act(() => vi.advanceTimersByTime(ESPERA_MICROFONO_MS + 10))
    expect(result.current.escuchando).toBe(false)
  })
})
