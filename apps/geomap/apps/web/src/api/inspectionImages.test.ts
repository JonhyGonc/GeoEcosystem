import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildInspectionImageUrl, photoFileName, uploadInspectionImage } from './inspectionImages'

const projectId = '60000000-0000-4000-8000-000000000001'
const name = '0e0c00000000400080000000000000c1.png'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('inspection images', () => {
  it('reads the photo name from the anomaly property', () => {
    expect(photoFileName(`imagens/${name}`)).toBe(name)
    expect(photoFileName('imagens/0e0c00000000400080000000000000c1.jpeg')).toBe('0e0c00000000400080000000000000c1.jpeg')
    expect(photoFileName(name)).toBeNull()
    expect(photoFileName('imagens/../segredo.png')).toBeNull()
    expect(photoFileName('imagens/0E0C00000000400080000000000000C1.png')).toBeNull()
    expect(photoFileName(42)).toBeNull()
    expect(buildInspectionImageUrl('/api', projectId, name)).toBe(`/api/projects/${projectId}/inspection-images/${name}`)
  })

  it('sends the photo with its image type and reports API errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 204 })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ code: 'GMI_CONTENT_INVALID', message: 'Não é imagem' }),
      })
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => Promise.reject(new Error('vazio')) })
    vi.stubGlobal('fetch', fetchMock)
    const bytes = new Uint8Array([1, 2, 3])

    await expect(uploadInspectionImage('/api', projectId, name, bytes)).resolves.toBeNull()
    await expect(uploadInspectionImage('/api', projectId, name, bytes)).resolves.toEqual({
      code: 'GMI_CONTENT_INVALID',
      message: 'Não é imagem',
    })
    await expect(uploadInspectionImage('/api', projectId, name, bytes)).resolves.toEqual({
      code: 'GMI_PROJECT_NOT_FOUND',
      message: 'Projeto não encontrado',
    })
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/projects/${projectId}/inspection-images/${name}`,
      expect.objectContaining({ method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: bytes }),
    )
  })
})
