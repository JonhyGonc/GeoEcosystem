import { describe, expect, it } from 'vitest'
import { presentAnomaly } from './anomalyPresentation'

describe('presentAnomaly', () => {
  it('shows a point anomaly in plain Portuguese, without internal codes', () => {
    const anomaly = presentAnomaly({
      relatorio: 'GF-RL-02-EP01-02-530.26-008',
      local: 'RUA RIO DO MORRO',
      trecho: 'TRECHO 01',
      diametroMm: 600,
      descricao: 'Colapso e deslocamento das juntas a 1 metro do início da filmagem.',
      anomalias: ['Colapso', 'Deslocamento das juntas'],
      localizacao: 'Ponto',
      metragemM: 1,
      grave: false,
      gravacaoInterrompida: false,
      tempoVideo: '00:00:53',
      featureId: 'e32a4e4e-6547-499a-8fd7-ff4807b35bcb',
      foto: 'imagens/c19503a8d50b42aeb08feb38155cf4f4.png',
    })

    expect(anomaly.title).toBe('Colapso, Deslocamento das juntas')
    expect(anomaly.severe).toBe(false)
    expect(anomaly.description).toContain('Colapso e deslocamento')
    expect(anomaly.rows).toEqual([
      { label: 'Local', value: 'RUA RIO DO MORRO' },
      { label: 'Trecho', value: 'TRECHO 01' },
      { label: 'Posição', value: 'A 1 m do início da filmagem' },
      { label: 'Diâmetro do tubo', value: '600 mm' },
      { label: 'Instante do vídeo', value: '00:00:53' },
      { label: 'Relatório', value: 'GF-RL-02-EP01-02-530.26-008' },
    ])
  })

  it('describes ranges, the whole section, several points and an adjusted end', () => {
    const position = (properties: Record<string, unknown>) =>
      presentAnomaly(properties).rows.find((row) => row.label === 'Posição')?.value

    expect(position({ localizacao: 'Intervalo', metragemM: 4, metragemFinalM: 6.5 })).toBe(
      'De 4 m a 6,5 m do início da filmagem',
    )
    expect(position({ localizacao: 'Trecho inteiro', metragemM: 0, metragemFinalM: 38 })).toBe(
      'Todo o trecho filmado (0 a 38 m)',
    )
    expect(position({ localizacao: 'Vários pontos', metragensM: [3, 6.25] })).toBe(
      '3 m; 6,25 m do início da filmagem',
    )
    expect(position({ localizacao: 'A partir de', metragemM: 12 })).toBe(
      'A partir de 12 m do início da filmagem',
    )
    expect(position({ localizacao: 'Ponto', metragemM: 40, ajustadoNaPonta: true })).toBe(
      'A 40 m do início da filmagem (ajustado à ponta do tubo)',
    )
  })

  it('marks severe anomalies and interrupted recordings', () => {
    const anomaly = presentAnomaly({ anomalias: [], grave: true, gravacaoInterrompida: true })

    expect(anomaly.title).toBe('Ocorrência da inspeção')
    expect(anomaly.severe).toBe(true)
    expect(anomaly.rows).toEqual([{ label: 'Gravação', value: 'Interrompida neste ponto' }])
  })
})
