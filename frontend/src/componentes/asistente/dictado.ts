import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Hablarle al Asistente en vez de escribir (ADR-049), con el dictado del navegador (Web Speech
 * API). Chrome y Edge envían la voz a Google o Microsoft para pasarla a texto y necesitan
 * internet; en un negocio real la pantalla lo avisa. Firefox no lo tiene: ahí el botón no
 * aparece y se sigue escribiendo como siempre.
 *
 * Lo que se va entendiendo aparece en la caja de texto mientras se habla; al terminar, el
 * texto completo se envía como una pregunta escrita (y viaja seudonimizado, ADR-034).
 */

// Lo mínimo de la Web Speech API que se usa (TypeScript no la trae en lib.dom)
interface ResultadoReconocimiento {
  readonly isFinal: boolean
  readonly 0: { readonly transcript: string }
}
interface EventoReconocimiento {
  readonly resultIndex: number
  readonly results: ArrayLike<ResultadoReconocimiento>
}
interface Reconocimiento {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((evento: EventoReconocimiento) => void) | null
  onerror: ((evento: { error: string }) => void) | null
  onend: (() => void) | null
  /** El navegador de verdad abrió el micrófono */
  onstart?: (() => void) | null
  onaudiostart?: (() => void) | null
  /** Hay sonido o voz en el micrófono: para mostrar que de verdad está oyendo */
  onsoundstart?: (() => void) | null
  onspeechstart?: (() => void) | null
  onspeechend?: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type ConstructorReconocimiento = new () => Reconocimiento

function constructorDelNavegador(): ConstructorReconocimiento | null {
  const ventana = window as unknown as {
    SpeechRecognition?: ConstructorReconocimiento
    webkitSpeechRecognition?: ConstructorReconocimiento
  }
  return ventana.SpeechRecognition ?? ventana.webkitSpeechRecognition ?? null
}

export const IDIOMA_DICTADO = 'es-PE'

const AVISOS: Record<string, string> = {
  'not-allowed':
    'El navegador no dejó usar el micrófono. Puedes permitirlo en el candado de la barra de direcciones.',
  'service-not-allowed': 'El navegador no dejó usar el micrófono.',
  'no-speech': 'No te escuché. Toca «Hablar» y habla cerca del teléfono o la tablet.',
  network: 'Para hablar hace falta internet. Puedes escribir tu pregunta.',
  'audio-capture': 'No encontré un micrófono en este equipo.',
}

/** Lo que responde el navegador al pedir el micrófono (getUserMedia), en palabras del operador */
const AVISOS_PERMISO: Record<string, string> = {
  NotAllowedError:
    'El micrófono está bloqueado. Toca el ícono junto a la dirección → Permisos → Micrófono → Permitir (si ya lo está: Ajustes del teléfono → Aplicaciones → Chrome → Permisos → Micrófono). Luego vuelve a tocar «Hablar».',
  SecurityError: AVISOS['not-allowed'],
  NotFoundError: AVISOS['audio-capture'],
  NotReadableError: 'Otra aplicación está usando el micrófono. Ciérrala y vuelve a tocar «Hablar».',
}

/** Si el navegador no abre el micrófono en este tiempo, se avisa en vez de quedarse callado */
export const ESPERA_MICROFONO_MS = 6000
const SIN_RESPUESTA =
  'El micrófono no respondió. Revisa el permiso del micrófono en el candado junto a la dirección, o escribe tu pregunta.'

/** Sin https (salvo en la propia computadora) el navegador no deja usar el micrófono */
function sinConexionSegura(): boolean {
  if (window.isSecureContext !== false) return false
  return !['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
}

export function useDictado({
  alEscuchar,
  alTerminar,
  alSilencio,
}: {
  /** Lo que se va entendiendo, para mostrarlo mientras se habla */
  alEscuchar: (texto: string) => void
  /** El texto completo al terminar de hablar */
  alTerminar: (texto: string) => void
  /** Opcional: cuando el micrófono cierra por silencio (`no-speech`) */
  alSilencio?: () => void
}) {
  const [escuchando, setEscuchando] = useState(false)
  /** El micrófono capta voz ahora mismo (no solo está abierto) */
  const [oyendo, setOyendo] = useState(false)
  /** Lo que va entendiendo, para mostrarlo grande mientras habla */
  const [entendido, setEntendido] = useState('')
  const [aviso, setAviso] = useState<string | null>(null)
  /** Esperando que la persona permita el micrófono */
  const [pidiendoPermiso, setPidiendoPermiso] = useState(false)
  const reconocimiento = useRef<Reconocimiento | null>(null)
  const pidiendo = useRef(false)
  const permisoOk = useRef(false)
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textoFinal = useRef('')
  // Las funciones más recientes, sin reiniciar el reconocimiento en cada render
  const llamadas = useRef({ alEscuchar, alTerminar, alSilencio })
  llamadas.current = { alEscuchar, alTerminar, alSilencio }

  const soportado = constructorDelNavegador() !== null

  const dejarDeEsperar = useCallback(() => {
    if (espera.current) clearTimeout(espera.current)
    espera.current = null
  }, [])

  useEffect(
    () => () => {
      dejarDeEsperar()
      reconocimiento.current?.abort()
    },
    [dejarDeEsperar],
  )

  const arrancar = useCallback(
    (Constructor: ConstructorReconocimiento) => {
      const nuevo = new Constructor()
      nuevo.lang = IDIOMA_DICTADO
      nuevo.interimResults = true
      nuevo.continuous = false
      textoFinal.current = ''
      // Cualquier señal del navegador confirma que el micrófono se abrió
      const abrio = () => {
        permisoOk.current = true
        dejarDeEsperar()
      }
      nuevo.onstart = abrio
      nuevo.onaudiostart = abrio
      let huboError = false
      nuevo.onresult = (evento) => {
        abrio()
        let provisional = ''
        for (let i = evento.resultIndex; i < evento.results.length; i += 1) {
          const resultado = evento.results[i]
          if (resultado.isFinal) textoFinal.current += resultado[0].transcript
          else provisional += resultado[0].transcript
        }
        const hastaAhora = `${textoFinal.current}${provisional}`.trim()
        setOyendo(true)
        setEntendido(hastaAhora)
        llamadas.current.alEscuchar(hastaAhora)
      }
      nuevo.onsoundstart = () => {
        abrio()
        setOyendo(true)
      }
      nuevo.onspeechstart = () => {
        abrio()
        setOyendo(true)
      }
      nuevo.onspeechend = () => setOyendo(false)
      nuevo.onerror = (evento) => {
        dejarDeEsperar()
        huboError = true
        // En la conversación, el silencio lo maneja quien llama (reabre o pregunta si sigue ahí)
        if (evento.error === 'no-speech' && llamadas.current.alSilencio) {
          llamadas.current.alSilencio()
          return
        }
        if (evento.error !== 'aborted')
          setAviso(AVISOS[evento.error] ?? 'No pude escucharte. Puedes escribir tu pregunta.')
      }
      nuevo.onend = () => {
        dejarDeEsperar()
        reconocimiento.current = null
        setEscuchando(false)
        setOyendo(false)
        setEntendido('')
        const texto = textoFinal.current.trim()
        if (texto) llamadas.current.alTerminar(texto)
        // Algunos teléfonos cierran el micrófono sin error ni texto: también es un silencio
        else if (!huboError) llamadas.current.alSilencio?.()
      }
      reconocimiento.current = nuevo
      setAviso(null)
      setOyendo(false)
      setEntendido('')
      setEscuchando(true)
      try {
        nuevo.start()
        espera.current = setTimeout(() => {
          espera.current = null
          if (reconocimiento.current !== nuevo) return
          // Vuelve al estado inicial sin esperar onend: si el navegador no lo dispara, no queda trabado
          reconocimiento.current = null
          nuevo.onend = null
          setEscuchando(false)
          setOyendo(false)
          setEntendido('')
          setAviso(SIN_RESPUESTA)
          nuevo.abort()
        }, ESPERA_MICROFONO_MS)
      } catch {
        reconocimiento.current = null
        setEscuchando(false)
        setAviso('No pude empezar a escuchar. Puedes escribir tu pregunta.')
      }
    },
    [dejarDeEsperar],
  )

  const empezar = useCallback(() => {
    const Constructor = constructorDelNavegador()
    if (!Constructor || reconocimiento.current || pidiendo.current) return
    setAviso(null)
    if (sinConexionSegura()) {
      setAviso('Para hablar, la app tiene que abrirse con https. Puedes escribir tu pregunta.')
      return
    }
    const medios = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
    if (!medios?.getUserMedia || permisoOk.current) {
      arrancar(Constructor)
      return
    }
    // Pedir el micrófono primero hace que el navegador muestre su pregunta de permiso, y si lo
    // niega se sabe por qué. En algunos teléfonos el dictado solo no la muestra y se queda callado
    pidiendo.current = true
    setPidiendoPermiso(true)
    medios
      .getUserMedia({ audio: true })
      .then((flujo) => {
        permisoOk.current = true
        flujo.getTracks().forEach((pista) => pista.stop())
        arrancar(Constructor)
      })
      .catch((fallo: unknown) => {
        const nombre = fallo instanceof Error ? fallo.name : ''
        setAviso(AVISOS_PERMISO[nombre] ?? 'No pude abrir el micrófono. Puedes escribir tu pregunta.')
      })
      .finally(() => {
        pidiendo.current = false
        setPidiendoPermiso(false)
      })
  }, [arrancar])

  /** Deja de escuchar y envía lo entendido hasta ahora */
  const detener = useCallback(() => reconocimiento.current?.stop(), [])

  /** Cancela la escucha actual sin enviar lo que se entendió hasta ahora */
  const cancelar = useCallback(() => {
    dejarDeEsperar()
    textoFinal.current = ''
    const actual = reconocimiento.current
    reconocimiento.current = null
    setEscuchando(false)
    setOyendo(false)
    setEntendido('')
    actual?.abort()
  }, [dejarDeEsperar])

  return { soportado, escuchando, pidiendoPermiso, oyendo, entendido, aviso, empezar, detener, cancelar }
}
