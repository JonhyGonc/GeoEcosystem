import type { ImportError } from './importFile'

/** Nome de uma foto no pacote e na API (M5.5, DEC-040): o código da captura, sem hífens. */
const PHOTO_NAME = /^[0-9a-f]{32}\.(png|jpg|jpeg)$/
export const PHOTOS_FOLDER = 'imagens/'

export function buildInspectionImageUrl(apiBaseUrl: string, projectId: string, fileName: string): string {
  return `${apiBaseUrl}/projects/${encodeURIComponent(projectId)}/inspection-images/${encodeURIComponent(fileName)}`
}

/** Nome da foto a partir da propriedade `foto` da anomalia (`imagens/<captureId>.png`), ou `null`. */
export function photoFileName(foto: unknown): string | null {
  if (typeof foto !== 'string' || !foto.startsWith(PHOTOS_FOLDER)) return null
  const name = foto.slice(PHOTOS_FOLDER.length)
  return PHOTO_NAME.test(name) ? name : null
}

/** Envia uma foto do pacote; devolve o erro, ou `null` quando deu certo. */
export async function uploadInspectionImage(
  apiBaseUrl: string,
  projectId: string,
  fileName: string,
  bytes: Uint8Array,
  signal?: AbortSignal,
): Promise<ImportError | null> {
  let response: Response
  try {
    response = await fetch(buildInspectionImageUrl(apiBaseUrl, projectId, fileName), {
      method: 'PUT',
      headers: { 'Content-Type': fileName.endsWith('.png') ? 'image/png' : 'image/jpeg' },
      body: bytes as Uint8Array<ArrayBuffer>,
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    return { code: 'GMI_NETWORK', message: 'Não foi possível falar com a API' }
  }

  if (response.ok) return null
  try {
    const body: unknown = await response.json()
    if (typeof body === 'object' && body !== null) {
      const { code, message } = body as { code?: unknown; message?: unknown }
      if (typeof code === 'string' && typeof message === 'string') return { code, message }
    }
  } catch {
    // corpo vazio (404) ou não JSON
  }
  return {
    code: response.status === 404 ? 'GMI_PROJECT_NOT_FOUND' : `HTTP_${response.status}`,
    message: response.status === 404 ? 'Projeto não encontrado' : `A API respondeu ${response.status}`,
  }
}
