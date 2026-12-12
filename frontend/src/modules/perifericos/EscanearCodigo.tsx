import { useEffect, useRef, useState } from 'react'
import { Boton } from '../../ui/componentes'
import estilos from './EscanearCodigo.module.css'

/**
 * Escanear un código de barras o QR con la cámara del celular o la tablet (D-30).
 *
 * Usa el lector del navegador (`BarcodeDetector`, Chrome y Edge en Android). Solo funciona en
 * una conexión segura (HTTPS del puesto, D-65, o localhost). Donde el navegador no lo trae
 * (Chrome de escritorio en Windows, Firefox), el botón no aparece y el código se escribe a mano
 * o con un lector USB, que "escribe" en el campo como un teclado.
 *
 * Nada sale del dispositivo: la imagen se lee en el navegador y solo se usa el texto del código.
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
  return (
    detectorDelNavegador() !== null &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  )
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
      <Boton aiId={aiId} variante="secundario" onClick={() => setAbierto(true)}>
        {etiqueta}
      </Boton>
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
    let activo = true
    const Detector = detectorDelNavegador()
    if (!Detector) return
    const detector = new Detector({ formats: FORMATOS })

    const buscar = async () => {
      if (!activo || !video.current) return
      try {
        const [hallado] = await detector.detect(video.current)
        const codigo = hallado?.rawValue.trim()
        if (activo && codigo) {
          activo = false
          llamadas.current.alEncontrar(codigo)
          return
        }
      } catch {
        // Un cuadro sin imagen todavía: se intenta con el siguiente
      }
      if (activo) reloj = setTimeout(() => void buscar(), CADA_MS)
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async (abierto) => {
        flujo = abierto
        if (!activo || !video.current) return
        video.current.srcObject = abierto
        await video.current.play().catch(() => {})
        void buscar()
      })
      .catch((error: unknown) => {
        const nombre = error instanceof Error ? error.name : ''
        setAviso(AVISOS[nombre] ?? 'No pude abrir la cámara. Escribe el código a mano.')
      })

    return () => {
      activo = false
      if (reloj) clearTimeout(reloj)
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
        <Boton aiId={`${aiId}-cancelar`} variante="secundario" onClick={alCerrar}>
          {aviso ? 'Cerrar' : 'Cancelar'}
        </Boton>
      </div>
    </div>
  )
}
