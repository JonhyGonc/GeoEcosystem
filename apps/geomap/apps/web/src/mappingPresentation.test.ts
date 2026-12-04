import { describe, expect, it } from 'vitest'
import { presentMappingElement } from './mappingPresentation'

const pipeDetails = {
  id: '140c5afc-7712-58f7-aa06-f5705f7ead9f',
  sourceId: '3fd4ecdf-f8ee-46a2-8399-4b04ee6938fc',
  sourceLayer: 'RD_300_FERRO',
  sourceType: 'Polyline',
  createdAt: '2026-11-18T10:49:00Z',
  lengthMetres: 40.2,
  properties: {
    cadElevation: 23,
    cadEntityType: 'Polyline',
    cadHandle: '117A93',
    closed: false,
    diametroMm: 300,
    material: 'FERRO',
    profundidadeFinalM: 1.3,
    profundidadeInicialM: 1.3,
    profundidadeMediaM: 1.3,
    profundidadeOrigem: 'AUTOMATICA',
    profundidadeReferencia: 'geratriz superior',
    projectedTo2D: true,
    quantidadeMedicoesProfundidade: 2,
    quantidadePontosProfundidade: 2,
    vertexCount: 4,
  },
}

const water = { networkName: 'RD_300_FERRO', networkType: 'potable_water' }

describe('presentMappingElement', () => {
  it('turns a mapped pipe into the client panel and keeps the CAD data apart', () => {
    const presented = presentMappingElement(water, pipeDetails)

    expect(presented.element).toBe('pipe')
    expect(presented.kindLabel).toBe('Rede de água')
    expect(presented.title).toBe('Rede de água · Ø 300 mm')
    expect([presented.extension, presented.diameter, presented.averageDepth]).toEqual(['40,2', '300', '1,30'])
    expect(presented.depth.status).toBe('field')
    expect(presented.rows).toEqual([
      { label: 'Material da rede', value: 'FERRO' },
      { label: 'Profundidade no início', value: '1,30 m' },
      { label: 'Profundidade no fim', value: '1,30 m' },
      { label: 'Referência', value: 'Geratriz superior' },
      { label: 'Pontos medidos', value: '2 pontos', detail: '1,30 m no início · 1,30 m no fim' },
    ])

    const technical = Object.fromEntries(presented.technical.map((row) => [row.label, row.value]))
    expect(technical['Código CAD (handle)']).toBe('117A93')
    expect(technical['Tipo de entidade']).toBe('Polilinha')
    expect(technical['Tipo de entidade no CAD']).toBeUndefined()
    expect(technical['Número de vértices']).toBe('4')
    expect(technical['Linha fechada']).toBe('Não')
    expect(technical['Origem da profundidade']).toBe('AUTOMATICA')
    expect(technical.Identificador).toBe(pipeDetails.id)
    // Nada da parte de cima se repete embaixo, e nenhum nome do CAD aparece cru.
    expect(presented.technical.map((row) => row.label)).not.toContain('material')
    expect(presented.technical.map((row) => row.label)).not.toContain('cadHandle')
  })

  it('tells measured, provisional, adjusted and missing depths apart', () => {
    const withOrigin = (origin: string | undefined, depth = true) =>
      presentMappingElement(water, {
        ...pipeDetails,
        properties: {
          ...(depth ? { profundidadeMediaM: 1.3 } : {}),
          ...(origin ? { profundidadeOrigem: origin } : {}),
        },
      }).depth

    expect(withOrigin('levantamento _TG (associação automática; provisória até a gravação no DWG)')).toMatchObject({
      status: 'provisional',
      badge: 'Provisória',
    })
    expect(withOrigin('MANUAL').status).toBe('manual')
    expect(withOrigin(undefined).status).toBe('field')
    expect(withOrigin('SEM_MEDICAO').status).toBe('missing')
    expect(withOrigin(undefined, false)).toMatchObject({ status: 'missing', badge: 'Sem profundidade' })

    const empty = presentMappingElement(water, { ...pipeDetails, properties: {} })
    expect(empty.averageDepth).toBeNull()
    expect(empty.rows).toContainEqual({ label: 'Profundidade no início', value: 'Não informada' })
    expect(empty.rows).toContainEqual({ label: 'Pontos medidos', value: 'Nenhum' })
  })

  it('lists each measured point when the export has them', () => {
    const presented = presentMappingElement(water, {
      ...pipeDetails,
      properties: { profundidadesM: [1, 0.9, 0.68] },
    })
    expect(presented.rows).toContainEqual({
      label: 'Pontos medidos',
      value: '3 pontos',
      detail: '1,00 m · 0,90 m · 0,68 m',
    })
  })

  it('shows a block as a point element named by its type or block name', () => {
    const presented = presentMappingElement(water, {
      ...pipeDetails,
      sourceType: 'BlockReference',
      lengthMetres: null,
      properties: { bloco: 'REGISTRO_GAVETA_DN300', diametroMm: 300, rotacao: 1.5708, observacao: 'Em operação' },
    })

    expect(presented.element).toBe('point')
    expect(presented.title).toBe('REGISTRO GAVETA DN300')
    expect(presented.eyebrow).toBe('Rede de água')
    expect(presented.pointKind).toBe('Peça')
    expect(presented.rows).toEqual([
      { label: 'Diâmetro nominal', value: '300 mm' },
      { label: 'observacao', value: 'Em operação' },
    ])
    const technical = Object.fromEntries(presented.technical.map((row) => [row.label, row.value]))
    expect(technical['Nome do bloco']).toBe('REGISTRO_GAVETA_DN300')
    expect(technical['Tipo de entidade']).toBe('Referência de bloco')
    expect(technical['Rotação']).toBe('1,571')
  })

  it('keeps the network name as title when the pipe has no diameter', () => {
    const presented = presentMappingElement(
      { networkName: 'Adutora 110', networkType: 'water' },
      { ...pipeDetails, properties: {} },
    )
    expect(presented.title).toBe('Adutora 110')
    expect(presented.diameter).toBeNull()
  })
})
