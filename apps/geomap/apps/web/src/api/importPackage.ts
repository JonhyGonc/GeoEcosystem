import { importGeoMapFile, type ImportError, type ImportFileResult } from './importFile'
import { PHOTOS_FOLDER, photoFileName, uploadInspectionImage } from './inspectionImages'
import { listZipEntries, ZipFormatError, type ZipEntry } from './zipArchive'

/** Tipo da rede de anomalias da vídeo-inspeção (M5.4): vai por último, depois dos tubos. */
const ANOMALY_NETWORK_TYPE = 'inspection-anomalies'
const GEOMAP_SUFFIX = '.geomap.json'

/**
 * Pacote `.geomap.zip` do GeoAutoEngine (DEC-039, pedido do usuário em 02/12/2026): todos os `.geomap.json` de
 * dentro, as redes primeiro e as anomalias por último, cada um pelo mesmo `POST /imports` de um arquivo solto.
 * Depois, as fotos de `imagens/` vão para o projeto das anomalias (M5.5, DEC-040), uma de cada vez, e aparecem
 * no resultado como uma linha só.
 */
export async function importGeoMapPackage(
  apiBaseUrl: string,
  file: File,
  signal?: AbortSignal,
  onProgress?: (current: string) => void,
): Promise<ImportFileResult[]> {
  let documents: { name: string; text: string; anomalies: boolean }[]
  let photos: { name: string; entry: ZipEntry }[]
  try {
    const all = listZipEntries(new Uint8Array(await file.arrayBuffer()))
    const entries = all.filter((entry) => entry.name.toLowerCase().endsWith(GEOMAP_SUFFIX))
    photos = all.flatMap((entry) => {
      const name = photoFileName(entry.name)
      return name ? [{ name, entry }] : []
    })
    documents = []
    for (const entry of entries) {
      const text = new TextDecoder().decode(await entry.read())
      documents.push({ name: entry.name, text, anomalies: networkType(text) === ANOMALY_NETWORK_TYPE })
    }
  } catch (error) {
    if (signal?.aborted) throw error
    const message =
      error instanceof ZipFormatError ? error.message : 'Não foi possível abrir o pacote .zip'
    return [rejected(file.name, message)]
  }

  if (documents.length === 0) {
    return [rejected(file.name, 'O pacote não tem nenhum arquivo .geomap.json')]
  }

  const ordered = [...documents.filter((item) => !item.anomalies), ...documents.filter((item) => item.anomalies)]
  const results: ImportFileResult[] = []
  let photoProject: string | null = null
  for (const document of ordered) {
    const displayName = `${file.name} › ${document.name}`
    onProgress?.(displayName)
    const result = await importGeoMapFile(
      apiBaseUrl,
      new File([document.text], displayName, { type: 'application/json' }),
      signal,
    )
    results.push(result)
    // As fotos vão para o projeto das anomalias (o mesmo das redes no pacote do GAE).
    if (result.kind === 'imported' && (document.anomalies || photoProject === null)) {
      photoProject = result.projectId
    }
  }

  if (photos.length > 0) {
    results.push(await uploadPhotos(apiBaseUrl, file.name, photoProject, photos, signal, onProgress))
  }
  return results
}

async function uploadPhotos(
  apiBaseUrl: string,
  packageName: string,
  projectId: string | null,
  photos: readonly { name: string; entry: ZipEntry }[],
  signal: AbortSignal | undefined,
  onProgress: ((current: string) => void) | undefined,
): Promise<ImportFileResult> {
  const fileName = `${packageName} › ${PHOTOS_FOLDER}`
  if (projectId === null) {
    return rejected(fileName, 'As fotos não foram enviadas porque nenhum arquivo do pacote foi importado')
  }

  let sent = 0
  const errors = new Map<string, ImportError>()
  for (const [index, photo] of photos.entries()) {
    onProgress?.(`${packageName} › fotos (${index + 1} de ${photos.length})`)
    const error = await uploadInspectionImage(apiBaseUrl, projectId, photo.name, await photo.entry.read(), signal)
    if (error) errors.set(error.code, error)
    else sent++
  }

  if (errors.size === 0) {
    return { kind: 'imported', fileName, projectId, imported: sent, replaced: 0, unit: 'foto(s)' }
  }
  return {
    kind: 'rejected',
    fileName,
    errors: [
      { code: 'GMI_PARTIAL', message: `${photos.length - sent} de ${photos.length} foto(s) não foram enviadas` },
      ...errors.values(),
    ],
  }
}

export function isPackageFile(file: Pick<File, 'name'>): boolean {
  return file.name.toLowerCase().endsWith('.zip')
}

function networkType(text: string): string | null {
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed !== 'object' || parsed === null) return null
    const network = (parsed as { network?: unknown }).network
    if (typeof network !== 'object' || network === null) return null
    const type = (network as { type?: unknown }).type
    return typeof type === 'string' ? type.trim().toLowerCase() : null
  } catch {
    return null
  }
}

function rejected(fileName: string, message: string): ImportFileResult {
  return { kind: 'rejected', fileName, errors: [{ code: 'GM_PACKAGE', message }] }
}
