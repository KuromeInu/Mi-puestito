import { useEffect, useRef, useState } from 'react'
import { Icono } from '../../ui/iconos'
import estilos from './EscanearCodigo.module.css'

/**
 * Escanear un código de barras o QR con la cámara del celular, tablet o webcam de laptop (D-30).
 *
 * Usa `BarcodeDetector` nativo si el navegador lo trae (Chrome Android); en computadora o Firefox
 * usa `@zxing/browser` local (offline, sin enviar imágenes fuera del dispositivo).
 */

interface Detector {
  detect: (fuente: HTMLVideoElement) => Promise<{ rawValue: string }[]>
}
type ConstructorDetector = new (opciones?: { formats?: string[] }) => Detector

/** Formatos de productos (EAN/UPC), etiquetas internas (Code 128) y QR de los estantes */
export const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code']
const CADA_MS = 250

function detectorDelNavegador(): ConstructorDetector | null {
  const ventana = window as unknown as { BarcodeDetector?: ConstructorDetector }
  return ventana.BarcodeDetector ?? null
}

export function escanerSoportado(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function'
}

const AVISOS: Record<string, string> = {
  NotAllowedError:
    'El navegador no dejó usar la cámara. Puedes permitirlo en el candado de la barra de direcciones.',
  NotFoundError: 'No encontré una cámara en este equipo.',
  NotReadableError: 'Otra aplicación está usando la cámara. Ciérrala e inténtalo de nuevo.',
}

export function EscanearCodigo({
  aiId,
  alEncontrar,
  etiqueta = 'Escanear con la cámara',
}: {
  aiId: string
  /** El código leído, sin espacios a los lados */
  alEncontrar: (codigo: string) => void
  etiqueta?: string
}) {
  const [abierto, setAbierto] = useState(false)
  if (!escanerSoportado()) return null
  return (
    <>
      <button
        type="button"
        className={estilos.botonIcono}
        data-ai-id={aiId}
        aria-label={etiqueta}
        title={etiqueta}
        onClick={() => setAbierto(true)}
      >
        <Icono nombre="codigoBarras" tamano="1.6rem" />
      </button>
      {abierto && (
        <VisorCamara
          aiId={`${aiId}-visor`}
          alEncontrar={(codigo) => {
            setAbierto(false)
            alEncontrar(codigo)
          }}
          alCerrar={() => setAbierto(false)}
        />
      )}
    </>
  )
}

function VisorCamara({
  aiId,
  alEncontrar,
  alCerrar,
}: {
  aiId: string
  alEncontrar: (codigo: string) => void
  alCerrar: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const llamadas = useRef({ alEncontrar })
  llamadas.current = { alEncontrar }

  useEffect(() => {
    let flujo: MediaStream | null = null
    let reloj: ReturnType<typeof setTimeout> | null = null
    let detenerZxing: (() => void) | null = null
    let activo = true
    const Detector = detectorDelNavegador()
    const detector = Detector ? new Detector({ formats: FORMATOS }) : null

    const entregar = (codigo: string) => {
      const limpio = codigo.trim()
      if (!activo || !limpio) return
      activo = false
      llamadas.current.alEncontrar(limpio)
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(async (abierto) => {
        flujo = abierto
        if (!activo || !video.current) {
          abierto.getTracks().forEach((pista) => pista.stop())
          return
        }
        const elementoVideo = video.current
        elementoVideo.srcObject = abierto
        await elementoVideo.play().catch(() => {})

        if (detector) {
          const buscar = async () => {
            if (!activo || !video.current) return
            try {
              const [hallado] = await detector.detect(video.current)
              if (hallado?.rawValue.trim()) {
                entregar(hallado.rawValue)
                return
              }
            } catch {
              // Un cuadro sin imagen todavía: se intenta con el siguiente
            }
            if (activo) reloj = setTimeout(() => void buscar(), CADA_MS)
          }
          void buscar()
          return
        }

        // Respaldo offline para navegadores sin BarcodeDetector nativo (desktop / Firefox)
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        if (!activo) return
        const lector = new BrowserMultiFormatReader()
        const controles = await lector.decodeFromStream(abierto, elementoVideo, (resultado) => {
          const texto = resultado?.getText()
          if (texto?.trim()) entregar(texto)
        })
        detenerZxing = () => controles.stop()
      })
      .catch((error: unknown) => {
        const nombre = error instanceof Error ? error.name : ''
        setAviso(AVISOS[nombre] ?? 'No pude abrir la cámara. Escribe el código a mano.')
      })

    return () => {
      activo = false
      if (reloj) clearTimeout(reloj)
      detenerZxing?.()
      flujo?.getTracks().forEach((pista) => pista.stop())
    }
  }, [])

  return (
    <div className={estilos.fondo}>
      <div
        className={estilos.visor}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${aiId}-titulo`}
        data-ai-id={aiId}
      >
        <h2 id={`${aiId}-titulo`} className={estilos.titulo}>
          Apunta la cámara al código
        </h2>
        {aviso ? (
          <p className={estilos.aviso} role="alert">
            {aviso}
          </p>
        ) : (
          <video ref={video} className={estilos.video} muted playsInline aria-label="Lo que ve la cámara" />
        )}
        <button
          type="button"
          className={estilos.botonCerrar}
          data-ai-id={`${aiId}-cancelar`}
          onClick={alCerrar}
        >
          {aviso ? 'Cerrar' : 'Cancelar'}
        </button>
      </div>
    </div>
  )
}
