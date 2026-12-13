/**
 * Comparar textos como los escribe una persona: sin importar mayúsculas, tildes ni
 * espacios de más ("María  Pérez" = "maria perez"). Para buscadores (clientes en Fiados).
 * Función pura. Si el backend expone su propio normalizar(), las dos deben coincidir.
 */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** ¿`texto` contiene lo buscado? Una búsqueda vacía encuentra todo. */
export function contiene(texto: string, buscado: string): boolean {
  return normalizar(texto).includes(normalizar(buscado))
}
