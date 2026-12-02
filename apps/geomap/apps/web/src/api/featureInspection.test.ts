import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildFeatureInspectionUrl,
  fetchFeatureInspection,
} from './featureInspection'

const config = {
  apiBaseUrl: '/api',
  projectId: '60000000-0000-4000-8000-000000000001',
}
const selection = {
  color: '#167c80',
  featureId: '62000000-0000-4000-8000-000000000001',
  networkId: '61000000-0000-4000-8000-000000000001',
  networkName: 'Rede de drenagem',
  networkType: 'stormwater',
}
const inspection = {
  anomalyNetworkId: '71000000-0000-4000-8000-000000000001',
  anomalyNetworkName: 'RL-1 (anomalias)',
  importedAt: '2026-12-02T10:00:00Z',
  report: 'RL-1',
  section: 'Trecho 01',
  location: 'Rua Exemplo',
  investigatedMetres: 40,
  diameterMm: 600,
  occurrences: 4,
  severeOccurrences: 1,
  summary: null,
  mostFrequentAnomaly: 'Fissura',
  mostFrequentAnomalyCount: 2,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubResponse(response: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('feature inspection API', () => {
  it('asks the selected pipe for its inspection', async () => {
    const fetchMock = stubResponse({ ok: true, status: 200, json: async () => ({ inspection }) })

    await expect(fetchFeatureInspection(config, selection)).resolves.toEqual(inspection)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/projects/60000000-0000-4000-8000-000000000001/networks/61000000-0000-4000-8000-000000000001/features/62000000-0000-4000-8000-000000000001/inspection',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
    expect(buildFeatureInspectionUrl(config, selection)).toMatch(/\/inspection$/)
  })

  it('returns null when the pipe has no inspection or no longer exists', async () => {
    stubResponse({ ok: true, status: 200, json: async () => ({ inspection: null }) })
    await expect(fetchFeatureInspection(config, selection)).resolves.toBeNull()

    stubResponse({ ok: false, status: 404 })
    await expect(fetchFeatureInspection(config, selection)).resolves.toBeNull()
  })

  it('rejects failures and invalid payloads', async () => {
    stubResponse({ ok: false, status: 500 })
    await expect(fetchFeatureInspection(config, selection)).rejects.toThrow('Inspeção indisponível (500)')

    stubResponse({ ok: true, status: 200, json: async () => ({ inspection: { ...inspection, occurrences: -1 } }) })
    await expect(fetchFeatureInspection(config, selection)).rejects.toThrow('Resposta inválida da inspeção')

    stubResponse({ ok: true, status: 200, json: async () => ({}) })
    await expect(fetchFeatureInspection(config, selection)).rejects.toThrow('Resposta inválida da inspeção')
  })
})
