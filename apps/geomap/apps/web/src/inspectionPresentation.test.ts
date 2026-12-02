import { describe, expect, it } from 'vitest'
import type { FeatureInspection } from './api/featureInspection'
import { presentInspection } from './inspectionPresentation'

const inspection: FeatureInspection = {
  anomalyNetworkId: '71000000-0000-4000-8000-000000000001',
  anomalyNetworkName: 'GF-RL-02 (anomalias)',
  importedAt: '2026-12-02T10:00:00Z',
  report: 'GF-RL-02-EP01-02-530.26-008',
  section: 'TRECHO 05',
  location: 'RUA RIO DO MORRO',
  investigatedMetres: 38.5,
  diameterMm: 600,
  occurrences: 6,
  severeOccurrences: 2,
  summary: 'Deslocamento das juntas em todo trecho filmado.',
  mostFrequentAnomaly: 'Fissura',
  mostFrequentAnomalyCount: 3,
}

describe('presentInspection', () => {
  it('follows the order asked for the pipe panel', () => {
    const presented = presentInspection(inspection, {
      networkType: 'stormwater',
      networkName: 'GF-Rede Pluvial',
    })

    expect(presented.title).toBe('Vídeo inspeção robotizada de redes de drenagem pluvial')
    expect(presented.section).toBe('TRECHO 05')
    expect(presented.summary).toBe('Deslocamento das juntas em todo trecho filmado.')
    expect(presented.rows).toEqual([
      { label: 'Local', value: 'RUA RIO DO MORRO' },
      { label: 'Metragem inspecionada', value: '38,5 m' },
      { label: 'Diâmetro da rede', value: '600 mm' },
    ])
    expect(presented.occurrences).toBe('6')
    expect(presented.severe).toBe('2 graves')
    expect(presented.report).toBe('GF-RL-02-EP01-02-530.26-008')
  })

  it('falls back to the most repeated anomaly and to the layer name for the network kind', () => {
    const presented = presentInspection(
      { ...inspection, summary: null, investigatedMetres: null, severeOccurrences: 1 },
      { networkType: 'other', networkName: 'Rede 01', sourceLayer: 'GF-REDE-ESGOTO' },
    )

    expect(presented.title).toBe('Vídeo inspeção robotizada de redes de esgoto')
    expect(presented.summary).toBe('Anomalia mais frequente: Fissura (3 ocorrências).')
    expect(presented.rows.map((row) => row.label)).toEqual(['Local', 'Diâmetro da rede'])
    expect(presented.severe).toBe('1 grave')
  })

  it('hides the severe count when there is none', () => {
    const presented = presentInspection(
      { ...inspection, severeOccurrences: 0 },
      { networkType: 'water', networkName: 'Rede' },
    )

    expect(presented.title).toBe('Vídeo inspeção robotizada de redes')
    expect(presented.severe).toBeNull()
  })
})
