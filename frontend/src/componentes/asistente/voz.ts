import { useCallback, useEffect, useRef, useState } from 'react'
import { useSesion } from '../../stores/sesion'
import { textoParaLeer } from './textoParaLeer'

/**
 * Voz de salida del Asistente (ADR-074): lee en voz alta lo mismo que aparece en pantalla.
 *
 * - Si el servidor del puesto tiene Piper (`vozLocal: true`), pide el audio WAV a
 *   `POST /api/asistente/hablar` (local, sin salir del puesto).
 * - Si Piper no está disponible o falla, usa la voz del navegador (`speechSynthesis` en es-PE).
 * - Si el navegador tampoco tiene síntesis, sigue en silencio sin errores.
 *
 * Lee FRASE POR FRASE (owner, 2026-12-12: «hay latencia y no me muestra qué parte lee»): la
 * primera suena apenas está lista mientras se prepara la siguiente, y `leyendo` dice qué frase
 * de qué mensaje suena, para resaltarla en pantalla.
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

/** Un trozo del mensaje: la frase y lo que la separa de la siguiente (espacios o saltos de línea) */
export interface Frase {
  texto: string
  separador: string
}

/**
 * Parte el texto de la pantalla en frases sin perder nada: unir `texto + separador` de todas
 * devuelve el texto original. Una frase termina en . ! ? … o : seguido de espacio, o en un salto.
 */
export function frasesDe(texto: string): Frase[] {
  const frases: Frase[] = []
  const patron = /([^\n]*?(?:[.!?…:](?=\s)|$|(?=\n)))(\s*)/gy
  patron.lastIndex = 0
  while (patron.lastIndex < texto.length) {
    const inicio = patron.lastIndex
    const encontrado = patron.exec(texto)
    if (!encontrado || patron.lastIndex === inicio) {
      frases.push({ texto: texto.slice(inicio), separador: '' })
      break
    }
    const [, frase, separador] = encontrado
    const anterior = frases[frases.length - 1]
    // «1.» o «2)» al inicio de una línea es el número de la lista, no una frase: va con lo que sigue
    if (anterior && /^\s*\d+[.)]$/.test(anterior.texto) && !anterior.separador.includes('\n')) {
      anterior.texto += anterior.separador + frase
      anterior.separador = separador
    } else if (frase.trim()) frases.push({ texto: frase, separador })
    else if (frases.length > 0) frases[frases.length - 1].separador += frase + separador
    else frases.push({ texto: frase, separador })
  }
  return frases
}

/**
 * Una décima de segundo de silencio (WAV de 8 kHz, 8 bits): sonarlo en un toque de la persona
 * destraba el reproductor en el teléfono. Un WAV vacío no sirve: el teléfono no lo reproduce.
 */
function silencioWav(): string {
  const muestras = 800
  const datos = new Uint8Array(44 + muestras)
  const vista = new DataView(datos.buffer)
  const escribir = (inicio: number, valor: string) =>
    [...valor].forEach((letra, i) => vista.setUint8(inicio + i, letra.charCodeAt(0)))
  escribir(0, 'RIFF')
  vista.setUint32(4, 36 + muestras, true)
  escribir(8, 'WAVEfmt ')
  vista.setUint32(16, 16, true)
  vista.setUint16(20, 1, true) // PCM
  vista.setUint16(22, 1, true) // mono
  vista.setUint32(24, 8000, true)
  vista.setUint32(28, 8000, true)
  vista.setUint16(32, 1, true)
  vista.setUint16(34, 8, true)
  escribir(36, 'data')
  vista.setUint32(40, muestras, true)
  datos.fill(128, 44) // silencio en 8 bits
  let binario = ''
  datos.forEach((byte) => (binario += String.fromCharCode(byte)))
  return `data:audio/wav;base64,${btoa(binario)}`
}

/** Para la voz del navegador: algunos teléfonos leen «?» y «!» en voz alta */
export function paraVozDelNavegador(texto: string): string {
  return texto.replace(/[?!]+/g, '.').replace(/\.{2,}/g, '.')
}

/** Qué suena ahora: la frase número `frase` del mensaje `clave` */
export interface Leyendo {
  clave: number | string
  frase: number
}

export function useVozSalida({ vozLocal }: { vozLocal: boolean }) {
  const [hablando, setHablando] = useState(false)
  const [leyendo, setLeyendo] = useState<Leyendo | null>(null)
  const turnoRef = useRef(0)
  // UN solo reproductor para toda la conversación: el teléfono solo deja sonar audio que llega
  // después (la respuesta de Piper) si ese mismo reproductor ya sonó en un toque de la persona.
  const reproductorRef = useRef<HTMLAudioElement | null>(null)
  const urlsRef = useRef<string[]>([])
  const abortarRef = useRef<AbortController | null>(null)

  const soportado = vozLocal || sintetizadorDelNavegador() !== null

  const limpiarAudio = useCallback(() => {
    abortarRef.current?.abort()
    abortarRef.current = null
    const reproductor = reproductorRef.current
    if (reproductor) {
      reproductor.onended = null
      reproductor.onerror = null
      reproductor.pause()
      reproductor.removeAttribute('src')
    }
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url))
    urlsRef.current = []
  }, [])

  const callar = useCallback(() => {
    turnoRef.current += 1
    limpiarAudio()
    sintetizadorDelNavegador()?.cancel()
    setHablando(false)
    setLeyendo(null)
  }, [limpiarAudio])

  useEffect(() => callar, [callar])

  /** En teléfonos, un toque destraba el reproductor para el audio que llega después. */
  const desbloquear = useCallback(() => {
    sintetizadorDelNavegador()?.resume?.()
    if (typeof Audio === 'undefined') return
    if (!reproductorRef.current) reproductorRef.current = new Audio()
    const reproductor = reproductorRef.current
    if (reproductor.dataset.destrabado) return
    reproductor.src = silencioWav()
    void reproductor
      .play()
      .then(() => {
        reproductor.dataset.destrabado = '1'
      })
      .catch(() => {})
  }, [])

  // El primer toque o tecla en cualquier parte de la app destraba la voz: así suena la voz del
  // puesto también al escribir la pregunta (antes solo «Hablar» la destrababa)
  useEffect(() => {
    if (!vozLocal || typeof document === 'undefined') return
    const alPrimerToque = () => desbloquear()
    document.addEventListener('pointerdown', alPrimerToque, { capture: true, once: true })
    document.addEventListener('keydown', alPrimerToque, { capture: true, once: true })
    return () => {
      document.removeEventListener('pointerdown', alPrimerToque, true)
      document.removeEventListener('keydown', alPrimerToque, true)
    }
  }, [vozLocal, desbloquear])

  const hablar = useCallback(
    (texto: string, alTerminar?: () => void, clave: number | string = 'ultima') => {
      // La pantalla muestra el texto tal cual; la voz lee cada frase sin símbolos ni formato
      const paraLeer = frasesDe(texto).map((frase) => textoParaLeer(frase.texto))
      turnoRef.current += 1
      const miTurno = turnoRef.current
      limpiarAudio()
      sintetizadorDelNavegador()?.cancel()
      if (!paraLeer.some(Boolean)) {
        setLeyendo(null)
        alTerminar?.()
        return
      }
      const vigente = () => turnoRef.current === miTurno
      const siguienteConTexto = (i: number) => {
        let j = i
        while (j < paraLeer.length && !paraLeer[j]) j += 1
        return j
      }
      setHablando(true)

      const terminar = () => {
        if (!vigente()) return
        limpiarAudio()
        setHablando(false)
        setLeyendo(null)
        alTerminar?.()
      }

      const enNavegador = (desde: number) => {
        const synth = sintetizadorDelNavegador()
        if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
          terminar()
          return
        }
        const voz = elegirVoz(synth.getVoices?.() ?? [])
        const decir = (indice: number) => {
          if (!vigente()) return
          const i = siguienteConTexto(indice)
          if (i >= paraLeer.length) {
            terminar()
            return
          }
          const frase = new SpeechSynthesisUtterance(paraVozDelNavegador(paraLeer[i]))
          frase.lang = 'es-PE'
          if (voz) frase.voice = voz
          let siguio = false
          const seguir = () => {
            if (siguio) return
            siguio = true
            decir(i + 1)
          }
          frase.onend = seguir
          frase.onerror = seguir
          setLeyendo({ clave, frase: i })
          try {
            synth.speak(frase)
          } catch {
            terminar()
          }
        }
        decir(desde)
      }

      if (!vozLocal) {
        enNavegador(0)
        return
      }

      // Piper: suena cada frase apenas llega mientras se prepara la siguiente (antes se esperaba
      // el audio de la respuesta entera)
      const controlador = new AbortController()
      abortarRef.current = controlador
      const token = useSesion.getState().token
      const pedidos = new Map<number, Promise<string>>()
      const pedir = (i: number): Promise<string> => {
        const ya = pedidos.get(i)
        if (ya) return ya
        const pedido = fetch('/api/asistente/hablar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ texto: paraLeer[i] }),
          signal: controlador.signal,
        })
          .then(async (respuesta) => {
            if (!respuesta.ok) throw new Error('sin_piper')
            return respuesta.blob()
          })
          .then((blob) => {
            const url = URL.createObjectURL(blob)
            urlsRef.current.push(url)
            return url
          })
        // Si nadie la espera todavía, que un fallo no quede como promesa rechazada suelta
        pedido.catch(() => {})
        pedidos.set(i, pedido)
        return pedido
      }

      const sonar = (indice: number) => {
        if (!vigente()) return
        const i = siguienteConTexto(indice)
        if (i >= paraLeer.length) {
          terminar()
          return
        }
        const actual = pedir(i)
        // Mientras suena esta, se prepara la siguiente
        const siguiente = siguienteConTexto(i + 1)
        if (siguiente < paraLeer.length) void pedir(siguiente)
        actual
          .then((url) => {
            if (!vigente()) return
            const audio = reproductorRef.current ?? new Audio()
            reproductorRef.current = audio
            let siguio = false
            const seguir = () => {
              if (siguio) return
              siguio = true
              sonar(i + 1)
            }
            audio.onended = seguir
            audio.onerror = seguir
            audio.src = url
            setLeyendo({ clave, frase: i })
            return audio.play().catch(() => {
              // El teléfono no dejó sonar el audio: lo que falta lo lee la voz del navegador
              if (vigente()) enNavegador(i)
            })
          })
          .catch(() => {
            if (vigente()) enNavegador(i)
          })
      }
      sonar(0)
    },
    [vozLocal, limpiarAudio],
  )

  return { soportado, hablando, leyendo, desbloquear, hablar, callar }
}
