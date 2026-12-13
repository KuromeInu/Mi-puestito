import { useCallback, useEffect, useRef, useState } from 'react'
import { useSesion } from '../../stores/sesion'
import { textoParaLeer } from './textoParaLeer'

/**
 * Voz de salida del Asistente (ADR-073): lee en voz alta lo mismo que aparece en pantalla.
 *
 * - Si el servidor del puesto tiene Piper (`vozLocal: true`), pide el audio WAV a
 *   `POST /api/asistente/hablar` (local, sin salir del puesto).
 * - Si Piper no está disponible o falla, usa la voz del navegador (`speechSynthesis` en es-PE).
 * - Si el navegador tampoco tiene síntesis, sigue en silencio sin errores.
 */

function sintetizadorDelNavegador(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  return window.speechSynthesis
}

function elegirVoz(voces: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  return (
    voces.find((v) => v.lang.toLowerCase() === 'es-pe') ??
    voces.find((v) => /^es-(?:419|mx|co|cl|ar|us)$/i.test(v.lang)) ??
    voces.find((v) => v.lang.toLowerCase().startsWith('es'))
  )
}

/** Medio segundo de silencio: tocarlo en el toque de «Hablar» destraba el audio en el teléfono */
const SILENCIO_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='

export function useVozSalida({ vozLocal }: { vozLocal: boolean }) {
  const [hablando, setHablando] = useState(false)
  const turnoRef = useRef(0)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  // UN solo reproductor para toda la conversación: el teléfono solo deja sonar audio que llega
  // después (la respuesta de Piper) si ese mismo reproductor ya sonó en un toque de la persona.
  // Antes se creaba uno nuevo por respuesta, el teléfono lo bloqueaba y sonaba la voz del navegador
  const reproductorRef = useRef<HTMLAudioElement | null>(null)
  const urlRef = useRef<string | null>(null)
  const abortarRef = useRef<AbortController | null>(null)

  const soportado = vozLocal || sintetizadorDelNavegador() !== null

  const limpiarAudio = useCallback(() => {
    abortarRef.current?.abort()
    abortarRef.current = null
    if (audioRef.current) {
      audioRef.current.onended = null
      audioRef.current.onerror = null
      audioRef.current.pause()
      audioRef.current.removeAttribute('src')
      audioRef.current = null
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
  }, [])

  const callar = useCallback(() => {
    turnoRef.current += 1
    limpiarAudio()
    sintetizadorDelNavegador()?.cancel()
    setHablando(false)
  }, [limpiarAudio])

  useEffect(() => callar, [callar])

  /** En teléfonos, tocar un botón destraba el sintetizador para la respuesta que llega después. */
  const desbloquear = useCallback(() => {
    sintetizadorDelNavegador()?.resume?.()
    if (typeof Audio === 'undefined') return
    if (!reproductorRef.current) reproductorRef.current = new Audio()
    const reproductor = reproductorRef.current
    if (reproductor.dataset.destrabado) return
    reproductor.src = SILENCIO_WAV
    void reproductor
      .play()
      .then(() => {
        reproductor.dataset.destrabado = '1'
      })
      .catch(() => {})
  }, [])

  const hablarEnNavegador = useCallback((texto: string, miTurno: number, alTerminar?: () => void) => {
    const synth = sintetizadorDelNavegador()
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      if (turnoRef.current === miTurno) {
        setHablando(false)
        alTerminar?.()
      }
      return
    }
    synth.cancel()
    const frase = new SpeechSynthesisUtterance(texto)
    frase.lang = 'es-PE'
    const voz = elegirVoz(synth.getVoices?.() ?? [])
    if (voz) frase.voice = voz
    let cerrado = false
    const terminar = () => {
      if (cerrado) return
      cerrado = true
      if (turnoRef.current !== miTurno) return
      setHablando(false)
      alTerminar?.()
    }
    frase.onend = terminar
    frase.onerror = terminar
    setHablando(true)
    try {
      synth.speak(frase)
    } catch {
      terminar()
    }
  }, [])

  const hablar = useCallback(
    (texto: string, alTerminar?: () => void) => {
      // La pantalla muestra el texto tal cual; la voz lee una versión sin símbolos ni formato
      const limpio = textoParaLeer(texto)
      if (!limpio) {
        alTerminar?.()
        return
      }
      turnoRef.current += 1
      const miTurno = turnoRef.current
      limpiarAudio()
      sintetizadorDelNavegador()?.cancel()

      if (!vozLocal) {
        hablarEnNavegador(limpio, miTurno, alTerminar)
        return
      }

      const controlador = new AbortController()
      abortarRef.current = controlador
      const token = useSesion.getState().token
      setHablando(true)

      void fetch('/api/asistente/hablar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ texto: limpio }),
        signal: controlador.signal,
      })
        .then(async (respuesta) => {
          if (!respuesta.ok) throw new Error('sin_piper')
          return respuesta.blob()
        })
        .then((blob) => {
          if (turnoRef.current !== miTurno) return
          const url = URL.createObjectURL(blob)
          urlRef.current = url
          const audio = reproductorRef.current ?? new Audio()
          reproductorRef.current = audio
          audio.src = url
          audioRef.current = audio
          let cerrado = false
          const terminar = () => {
            if (cerrado) return
            cerrado = true
            limpiarAudio()
            if (turnoRef.current !== miTurno) return
            setHablando(false)
            alTerminar?.()
          }
          audio.onended = terminar
          audio.onerror = terminar
          return audio.play().catch(() => {
            if (turnoRef.current !== miTurno) return
            limpiarAudio()
            hablarEnNavegador(limpio, miTurno, alTerminar)
          })
        })
        .catch(() => {
          if (turnoRef.current !== miTurno) return
          limpiarAudio()
          hablarEnNavegador(limpio, miTurno, alTerminar)
        })
    },
    [vozLocal, limpiarAudio, hablarEnNavegador],
  )

  return { soportado, hablando, desbloquear, hablar, callar }
}
