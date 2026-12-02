import { importGeoMapFile, type ImportFileResult } from './importFile'
import { listZipEntries, ZipFormatError } from './zipArchive'

/** Tipo da rede de anomalias da vídeo-inspeção (M5.4): vai por último, depois dos tubos. */
const ANOMALY_NETWORK_TYPE = 'inspection-anomalies'
const GEOMAP_SUFFIX = '.geomap.json'

/**
 * Pacote `.geomap.zip` do GeoAutoEngine (DEC-039, pedido do usuário em 02/12/2026): todos os `.geomap.json` de
 * dentro, as redes primeiro e as anomalias por último, cada um pelo mesmo `POST /imports` de um arquivo solto.
 * As fotos (`imagens/`) ainda não são importadas.
 */
export async function importGeoMapPackage(
  apiBaseUrl: string,
  file: File,
  signal?: AbortSignal,
  onProgress?: (current: string) => void,
): Promise<ImportFileResult[]> {
  let documents: { name: string; text: string; anomalies: boolean }[]
  try {
    const entries = listZipEntries(new Uint8Array(await file.arrayBuffer())).filter((entry) =>
      entry.name.toLowerCase().endsWith(GEOMAP_SUFFIX),
    )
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
  for (const document of ordered) {
    const displayName = `${file.name} › ${document.name}`
    onProgress?.(displayName)
    results.push(
      await importGeoMapFile(
        apiBaseUrl,
        new File([document.text], displayName, { type: 'application/json' }),
        signal,
      ),
    )
  }
  return results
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
