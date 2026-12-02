/**
 * Leitura de `.zip` no navegador, sem biblioteca: o pacote `.geomap.zip` do GeoAutoEngine (DEC-039) usa só os
 * métodos "stored" (0) e "deflate" (8), que o navegador abre com `DecompressionStream('deflate-raw')`.
 * Lê o diretório central do fim do arquivo; ZIP64, criptografia e arquivos em vários volumes ficam de fora.
 */
export interface ZipEntry {
  readonly name: string
  read(): Promise<Uint8Array>
}

const END_OF_CENTRAL_DIRECTORY = 0x06054b50
const CENTRAL_DIRECTORY_HEADER = 0x02014b50
const LOCAL_FILE_HEADER = 0x04034b50
const MAXIMUM_COMMENT = 0xffff

export class ZipFormatError extends Error {}

export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const end = findEndOfCentralDirectory(view)
  const count = view.getUint16(end + 10, true)
  let offset = view.getUint32(end + 16, true)
  const entries: ZipEntry[] = []
  for (let index = 0; index < count; index++) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== CENTRAL_DIRECTORY_HEADER) {
      throw new ZipFormatError('Diretório do .zip inválido')
    }
    const flags = view.getUint16(offset + 8, true)
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const localHeader = view.getUint32(offset + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    offset += 46 + nameLength + extraLength + commentLength

    if (name.endsWith('/')) continue
    if ((flags & 0x1) !== 0) throw new ZipFormatError(`"${name}" está protegido por senha`)
    if (method !== 0 && method !== 8) {
      throw new ZipFormatError(`"${name}" usa uma compressão que o GeoMap não abre (${method})`)
    }

    entries.push({
      name,
      read: async () => {
        if (view.getUint32(localHeader, true) !== LOCAL_FILE_HEADER) {
          throw new ZipFormatError(`Cabeçalho de "${name}" inválido`)
        }
        const start =
          localHeader + 30 + view.getUint16(localHeader + 26, true) + view.getUint16(localHeader + 28, true)
        const data = bytes.subarray(start, start + compressedSize)
        return method === 0 ? data.slice() : inflateRaw(data)
      },
    })
  }
  return entries
}

function findEndOfCentralDirectory(view: DataView): number {
  const last = view.byteLength - 22
  const first = Math.max(0, last - MAXIMUM_COMMENT)
  for (let offset = last; offset >= first; offset--) {
    if (view.getUint32(offset, true) === END_OF_CENTRAL_DIRECTORY) return offset
  }
  throw new ZipFormatError('O arquivo não é um .zip')
}

// Usa só as duas pontas do próprio DecompressionStream (sem Blob nem Response), que funcionam igual no
// navegador e nos testes.
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const decompressor = new DecompressionStream('deflate-raw')
  const writer = decompressor.writable.getWriter()
  const written = writer.write(data as Uint8Array<ArrayBuffer>).then(() => writer.close())
  const reader = decompressor.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    total += value.byteLength
  }
  await written
  const result = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.byteLength
  }
  return result
}
