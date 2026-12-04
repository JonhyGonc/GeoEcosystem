import { describe, expect, it } from 'vitest'
import {
  networkTypeLabel,
  presentAttributes,
  presentFeature,
  readPresentationConfig,
} from './presentation'

describe('readPresentationConfig', () => {
  it('stays off by default and keeps the company name', () => {
    const config = readPresentationConfig({}, '')
    expect(config.enabled).toBe(false)
    expect(config.companyName).toBe('Geofran Engenharia')
    expect(config.clientName).toBeNull()
  })

  it('turns on from the URL or from the environment', () => {
    expect(readPresentationConfig({}, '?apresentacao').enabled).toBe(true)
    expect(readPresentationConfig({}, '?apresentacao=1').enabled).toBe(true)
    expect(readPresentationConfig({}, '?apresentacao=0').enabled).toBe(false)
    expect(readPresentationConfig({ VITE_GEOMAP_PRESENTATION: 'true' }, '').enabled).toBe(true)
  })

  it('reads the client, company and logo from the environment', () => {
    const config = readPresentationConfig(
      {
        VITE_GEOMAP_CLIENT_NAME: ' Cliente Exemplo ',
        VITE_GEOMAP_COMPANY_NAME: 'Empresa Exemplo',
        VITE_GEOMAP_COMPANY_LOGO_URL: '/marca/logo.png',
        VITE_GEOMAP_PRESENTATION_SUBTITLE: '',
      },
      '',
    )
    expect(config.clientName).toBe('Cliente Exemplo')
    expect(config.companyName).toBe('Empresa Exemplo')
    expect(config.logoUrl).toBe('/marca/logo.png')
    expect(config.subtitle).toBeNull()
  })
})

describe('presentAttributes', () => {
  it('shows friendly fields with units in a fixed order and hides CAD fields', () => {
    const attributes = presentAttributes({
      cadHandle: '2A7F',
      cadEntityType: 'Polyline',
      vertexCount: 3,
      closed: false,
      profundidadeOrigem: 'AUTOMATICA',
      profundidadeFinalM: 1.7,
      profundidadeMediaM: 1.45,
      profundidadeInicialM: 1.2,
      quantidadePontosProfundidade: 3,
      diametroMm: 110,
      material: 'PEAD',
    })
    expect(attributes).toEqual([
      { label: 'Diâmetro', value: '110 mm' },
      { label: 'Material', value: 'PEAD' },
      { label: 'Profundidade média', value: '1,45 m' },
      { label: 'Profundidade no início', value: '1,20 m' },
      { label: 'Profundidade no fim', value: '1,70 m' },
      { label: 'Pontos medidos em campo', value: '3' },
    ])
  })

  it('shows the fitting type first and keeps other block attributes as they are', () => {
    const attributes = presentAttributes({
      bloco: 'TE_PVC',
      rotacao: 90,
      escalaX: 1,
      tipoPeca: 'Tê',
      OBS: 'Peça nova',
      VAZIO: '  ',
    })
    expect(attributes).toEqual([
      { label: 'Tipo da peça', value: 'Tê' },
      { label: 'OBS', value: 'Peça nova' },
    ])
  })
})

describe('networkTypeLabel', () => {
  it('translates known network types and keeps unknown ones', () => {
    expect(networkTypeLabel('water')).toBe('Rede de água')
    expect(networkTypeLabel('stormwater')).toBe('Drenagem pluvial')
    expect(networkTypeLabel('potable_water')).toBe('Rede de água')
    expect(networkTypeLabel('sanitary_sewer')).toBe('Rede de esgoto')
    expect(networkTypeLabel('telecom')).toBe('telecom')
  })
})

describe('presentFeature', () => {
  const unidentifiedSelection = { networkName: 'Não identificada', networkType: 'unidentified' }

  it('names an unidentified network by its CAD layer and shows the line length', () => {
    const presented = presentFeature(unidentifiedSelection, {
      sourceLayer: 'GF-Rede Esgoto',
      sourceType: 'Polyline',
      createdAt: '2026-11-17T11:46:00Z',
      lengthMetres: 48.37,
      properties: { cadHandle: 'E42F', cadEntityType: 'Polyline', vertexCount: 2, closed: false },
    })

    expect(presented.kindLabel).toBe('Rede de esgoto')
    expect(presented.title).toBe('Rede Esgoto')
    expect(presented.attributes).toEqual([
      { label: 'Elemento', value: 'Tubulação' },
      { label: 'Extensão', value: '48,37 m' },
      { label: 'Cadastrado em', value: '17/11/2026' },
    ])
  })

  it('keeps a named network and lists depths, fitting type and the CAD layer', () => {
    const presented = presentFeature(
      { networkName: 'Adutora 110', networkType: 'water' },
      {
        sourceLayer: 'RD_110_PEAD',
        sourceType: 'BlockReference',
        createdAt: '2026-11-17T11:46:00Z',
        lengthMetres: null,
        properties: { tipoPeca: 'Registro', bloco: 'REG_110' },
      },
    )

    expect(presented.kindLabel).toBe('Rede de água')
    expect(presented.title).toBe('Adutora 110')
    expect(presented.attributes.map((attribute) => attribute.label)).toEqual([
      'Elemento',
      'Tipo da peça',
      'Camada no projeto',
      'Cadastrado em',
    ])
    expect(presented.attributes[0].value).toBe('Peça')
    expect(presented.attributes[2].value).toBe('RD 110 PEAD')
  })

  it('shows the heading before the details arrive', () => {
    expect(presentFeature(unidentifiedSelection, null)).toEqual({
      kindLabel: 'Rede',
      title: 'Não identificada',
      attributes: [],
    })
  })
})
