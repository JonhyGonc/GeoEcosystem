import { afterEach, describe, expect, it, vi } from 'vitest'
import { importGeoMapPackage, isPackageFile } from './importPackage'
import { listZipEntries } from './zipArchive'
import { buildZip } from './zipTestSupport'

const projectId = '60000000-0000-4000-8000-000000000001'
const network = (type: string) => JSON.stringify({ contractVersion: '0.3', network: { type } })

afterEach(() => {
  vi.unstubAllGlobals()
})

function packageFile(bytes: Uint8Array, name = 'obra.geomap.zip'): File {
  return { name, arrayBuffer: async () => bytes.slice().buffer } as unknown as File
}

describe('zip archive', () => {
  it('reads stored and deflated entries and skips folders', async () => {
    const bytes = await buildZip([
      { name: 'redes/', text: '' },
      { name: 'redes/linhas.geomap.json', text: '{"a":1}'.repeat(20), deflate: true },
      { name: 'anomalias.geomap.json', text: '{"b":2}' },
    ])

    const entries = listZipEntries(bytes)

    expect(entries.map((entry) => entry.name)).toEqual(['redes/linhas.geomap.json', 'anomalias.geomap.json'])
    expect(new TextDecoder().decode(await entries[0].read())).toBe('{"a":1}'.repeat(20))
    expect(new TextDecoder().decode(await entries[1].read())).toBe('{"b":2}')
  })

  it('rejects something that is not a zip', () => {
    expect(() => listZipEntries(new TextEncoder().encode('{"contractVersion":"0.3"}'))).toThrow('não é um .zip')
  })
})

describe('importGeoMapPackage', () => {
  it('imports the networks first and the anomalies last, ignoring photos', async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init: { body: File }) => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true, imported: 1, replaced: 0, projectId, errors: [], name: init.body.name }),
    }))
    vi.stubGlobal('fetch', fetchMock)
    const bytes = await buildZip([
      { name: 'anomalias.geomap.json', text: network('inspection-anomalies'), deflate: true },
      { name: 'imagens/1.png', text: 'png' },
      { name: 'redes/GF-REDE PLUVIAL.geomap.json', text: network('stormwater') },
      { name: 'redes/GF-REDE PLUVIAL-blocos.geomap.json', text: network('stormwater') },
    ])
    const progress: string[] = []

    const results = await importGeoMapPackage('/api', packageFile(bytes), undefined, (current) =>
      progress.push(current),
    )

    expect(results.map((result) => result.fileName)).toEqual([
      'obra.geomap.zip › redes/GF-REDE PLUVIAL.geomap.json',
      'obra.geomap.zip › redes/GF-REDE PLUVIAL-blocos.geomap.json',
      'obra.geomap.zip › anomalias.geomap.json',
    ])
    expect(results.every((result) => result.kind === 'imported')).toBe(true)
    expect(progress).toHaveLength(3)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(isPackageFile({ name: 'obra.GEOMAP.ZIP' })).toBe(true)
    expect(isPackageFile({ name: 'obra.geomap.json' })).toBe(false)
  })

  it('sends the photos to the project of the anomalies after the documents', async () => {
    const anomalyProject = '60000000-0000-4000-8000-000000000002'
    const calls: string[] = []
    const fetchMock = vi.fn().mockImplementation(async (url: string, init: { method: string; body: File }) => {
      calls.push(`${init.method} ${url}`)
      if (init.method === 'PUT') return { ok: true, status: 204 }
      const anomalies = init.body.name.endsWith('anomalias.geomap.json')
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          imported: 1,
          replaced: 0,
          projectId: anomalies ? anomalyProject : projectId,
          errors: [],
        }),
      }
    })
    vi.stubGlobal('fetch', fetchMock)
    const bytes = await buildZip([
      { name: 'imagens/0e0c00000000400080000000000000c1.png', text: 'png' },
      { name: 'anomalias.geomap.json', text: network('inspection-anomalies') },
      { name: 'imagens/0e0c00000000400080000000000000c2.jpg', text: 'jpg' },
      { name: 'redes/rede-PLUVIAL.geomap.json', text: network('stormwater') },
    ])

    const results = await importGeoMapPackage('/api', packageFile(bytes))

    expect(calls).toEqual([
      'POST /api/imports',
      'POST /api/imports',
      `PUT /api/projects/${anomalyProject}/inspection-images/0e0c00000000400080000000000000c1.png`,
      `PUT /api/projects/${anomalyProject}/inspection-images/0e0c00000000400080000000000000c2.jpg`,
    ])
    expect(results.at(-1)).toEqual({
      kind: 'imported',
      fileName: 'obra.geomap.zip › imagens/',
      projectId: anomalyProject,
      imported: 2,
      replaced: 0,
      unit: 'foto(s)',
    })
  })

  it('reports photos that could not be sent', async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init: { method: string }) =>
      init.method === 'PUT'
        ? { ok: false, status: 400, json: async () => ({ code: 'GMI_CONTENT_INVALID', message: 'Não é imagem' }) }
        : {
            ok: true,
            status: 200,
            json: async () => ({ success: true, imported: 1, replaced: 0, projectId, errors: [] }),
          },
    )
    vi.stubGlobal('fetch', fetchMock)
    const bytes = await buildZip([
      { name: 'anomalias.geomap.json', text: network('inspection-anomalies') },
      { name: 'imagens/0e0c00000000400080000000000000c1.png', text: 'x' },
    ])

    const results = await importGeoMapPackage('/api', packageFile(bytes))

    expect(results.at(-1)).toEqual({
      kind: 'rejected',
      fileName: 'obra.geomap.zip › imagens/',
      errors: [
        { code: 'GMI_PARTIAL', message: '1 de 1 foto(s) não foram enviadas' },
        { code: 'GMI_CONTENT_INVALID', message: 'Não é imagem' },
      ],
    })
  })

  it('reports a broken or empty package without calling the API', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const broken = await importGeoMapPackage('/api', packageFile(new Uint8Array([1, 2, 3])))
    const empty = await importGeoMapPackage('/api', packageFile(await buildZip([{ name: 'leia.txt', text: 'x' }])))

    expect(broken).toEqual([
      { kind: 'rejected', fileName: 'obra.geomap.zip', errors: [{ code: 'GM_PACKAGE', message: 'O arquivo não é um .zip' }] },
    ])
    expect(empty[0]).toMatchObject({
      kind: 'rejected',
      errors: [{ message: 'O pacote não tem nenhum arquivo .geomap.json' }],
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
