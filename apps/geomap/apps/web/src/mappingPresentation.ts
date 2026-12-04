import { summarizeDepthMeasurements } from './depthSummary'
import { presentFeature } from './presentation'

// Painel dos projetos de mapeamento (sem vídeo inspeção), no visual do Figma de 04/12/2026 (DEC-041):
// em cima o que o cliente entende (números, situação da profundidade, lista curta) e, fora do modo
// apresentação, um bloco "Dados técnicos" com tudo o que veio do CAD, com nomes em português.

export type DepthStatus = 'field' | 'manual' | 'provisional' | 'missing'

export interface MappingRow {
  readonly label: string
  readonly value: string
  /** Linha menor embaixo do valor, por exemplo os valores de cada ponto medido. */
  readonly detail?: string | null
}

export interface PresentedMappingElement {
  readonly element: 'pipe' | 'point'
  /** "Rede de água", "Drenagem pluvial"… */
  readonly kindLabel: string
  readonly eyebrow: string
  readonly title: string
  /** Peças: o tipo da peça para a faixa "Elemento pontual". */
  readonly pointKind: string | null
  readonly extension: string | null
  readonly diameter: string | null
  readonly averageDepth: string | null
  readonly depth: { readonly status: DepthStatus; readonly badge: string; readonly note: string }
  readonly rows: readonly MappingRow[]
  readonly technical: readonly MappingRow[]
}

interface MappingSelection {
  readonly networkName: string
  readonly networkType: string
}

interface MappingDetails {
  readonly id: string
  readonly sourceId: string | null
  readonly sourceLayer: string | null
  readonly sourceType: string
  readonly createdAt: string
  readonly lengthMetres?: number | null
  readonly properties: Readonly<Record<string, unknown>>
}

// Campos que viram a parte de cima do painel (não se repetem nos dados técnicos).
const CLIENT_FIELDS = new Set([
  'tipoPeca',
  'diametroMm',
  'material',
  'profundidadeMediaM',
  'profundidadeInicialM',
  'profundidadeFinalM',
  'profundidadeReferencia',
  'quantidadePontosProfundidade',
  'profundidadesM',
])

// Campos do CAD e do GeoAutoEngine, com o nome em português para os dados técnicos.
const TECHNICAL_LABELS: Readonly<Record<string, string>> = {
  cadHandle: 'Código CAD (handle)',
  cadEntityType: 'Tipo de entidade no CAD',
  cadElevation: 'Cota no CAD',
  vertexCount: 'Número de vértices',
  closed: 'Linha fechada',
  projectedTo2D: 'Projetada em 2D',
  bloco: 'Nome do bloco',
  rotacao: 'Rotação',
  escalaX: 'Escala X',
  escalaY: 'Escala Y',
  posicaoPeloSimbolo: 'Posição pelo símbolo',
  profundidadeOrigem: 'Origem da profundidade',
  quantidadeMedicoesProfundidade: 'Medições de profundidade',
}

const ENTITY_TYPES: readonly [RegExp, string][] = [
  [/POLYLINE/i, 'Polilinha'],
  [/BLOCK/i, 'Referência de bloco'],
  [/^LINE$/i, 'Linha'],
  [/ARC/i, 'Arco'],
  [/POINT/i, 'Ponto'],
]

export function presentMappingElement(
  selection: MappingSelection,
  details: MappingDetails,
): PresentedMappingElement {
  const properties = summarizeDepthMeasurements(details.properties)
  const feature = presentFeature(selection, details)
  const isPipe =
    typeof details.lengthMetres === 'number' || /LINE|POLYLINE/i.test(details.sourceType)

  const diameterValue = finiteNumber(properties.diametroMm)
  const diameter = diameterValue === null ? null : formatNumber(diameterValue, 0, 0)
  const average = finiteNumber(properties.profundidadeMediaM)
  const start = finiteNumber(properties.profundidadeInicialM)
  const end = finiteNumber(properties.profundidadeFinalM)
  const depth = depthSituation(average ?? start ?? end, text(properties.profundidadeOrigem))

  const rows: MappingRow[] = []
  let pointKind: string | null = null
  let title: string
  if (isPipe) {
    title = diameter ? `${feature.kindLabel} · Ø ${diameter} mm` : feature.title
    pushRow(rows, 'Material da rede', text(properties.material))
    rows.push({ label: 'Profundidade no início', value: start === null ? 'Não informada' : metres(start) })
    rows.push({ label: 'Profundidade no fim', value: end === null ? 'Não informada' : metres(end) })
    pushRow(rows, 'Referência', sentence(text(properties.profundidadeReferencia)))
    rows.push(measuredPoints(properties, start, end))
  } else {
    pointKind = readable(text(properties.tipoPeca)) ?? 'Peça'
    title = readable(text(properties.tipoPeca) ?? text(properties.bloco)) ?? feature.title
    pushRow(rows, 'Diâmetro nominal', diameter ? `${diameter} mm` : null)
    pushRow(rows, 'Material', text(properties.material))
    pushRow(rows, 'Profundidade', average === null ? null : metres(average))
  }

  // Atributos próprios do desenho (ex.: observações) aparecem como estão, depois dos campos conhecidos.
  const extras = Object.entries(properties)
    .filter(([name]) => !CLIENT_FIELDS.has(name) && !(name in TECHNICAL_LABELS))
    .sort(([left], [right]) => left.localeCompare(right, 'pt-BR'))
  const technicalExtras: MappingRow[] = []
  for (const [name, value] of extras) {
    if (typeof value === 'string' || typeof value === 'number') pushRow(rows, name, plainValue(value))
    else pushRow(technicalExtras, name, plainValue(value))
  }

  return {
    element: isPipe ? 'pipe' : 'point',
    kindLabel: feature.kindLabel,
    eyebrow: isPipe ? 'Trecho de tubulação' : feature.kindLabel,
    title,
    pointKind,
    extension:
      typeof details.lengthMetres === 'number' && Number.isFinite(details.lengthMetres)
        ? formatNumber(details.lengthMetres, 0, 2)
        : null,
    diameter,
    averageDepth: average === null ? null : formatNumber(average, 2, 2),
    depth,
    rows,
    technical: [...technicalRows(selection, details, properties), ...technicalExtras],
  }
}

function depthSituation(anyDepth: number | null, origin: string | null): PresentedMappingElement['depth'] {
  const normalized = origin?.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase() ?? ''
  if (anyDepth === null || normalized === 'SEM_MEDICAO') {
    return { status: 'missing', badge: 'Sem profundidade', note: 'Não há medições vinculadas a este trecho' }
  }
  if (normalized.includes('PROVIS')) {
    return { status: 'provisional', badge: 'Provisória', note: 'Associação automática ainda não confirmada' }
  }
  if (normalized === 'MANUAL') {
    return { status: 'manual', badge: 'Ajustada no projeto', note: 'Valor corrigido pela equipe no desenho' }
  }
  return { status: 'field', badge: 'Medida em campo', note: 'Profundidades confirmadas no levantamento' }
}

function measuredPoints(
  properties: Readonly<Record<string, unknown>>,
  start: number | null,
  end: number | null,
): MappingRow {
  const values = Array.isArray(properties.profundidadesM)
    ? properties.profundidadesM.map(finiteNumber).filter((value): value is number => value !== null)
    : []
  const count = finiteNumber(properties.quantidadePontosProfundidade) ?? (values.length > 0 ? values.length : null)
  if (count === null || count <= 0) return { label: 'Pontos medidos', value: 'Nenhum' }

  let detail: string | null = null
  if (values.length > 0) detail = values.map(metres).join(' · ')
  else if (start !== null && end !== null) detail = `${metres(start)} no início · ${metres(end)} no fim`
  return {
    label: 'Pontos medidos',
    value: `${formatNumber(count, 0, 0)} ${count === 1 ? 'ponto' : 'pontos'}`,
    detail,
  }
}

function technicalRows(
  selection: MappingSelection,
  details: MappingDetails,
  properties: Readonly<Record<string, unknown>>,
): MappingRow[] {
  const rows: MappingRow[] = []
  const sourceEntity = entityType(details.sourceType)
  pushRow(rows, 'Rede', selection.networkName)
  pushRow(rows, 'Tipo da rede', selection.networkType)
  pushRow(rows, 'Identificador', details.id)
  pushRow(rows, 'Identificador de origem', details.sourceId)
  pushRow(rows, 'Tipo de entidade', sourceEntity)
  pushRow(rows, 'Camada de origem', details.sourceLayer)
  for (const [name, label] of Object.entries(TECHNICAL_LABELS)) {
    const value = name === 'cadEntityType' ? entityType(text(properties[name])) : plainValue(properties[name])
    // O tipo de entidade do CAD quase sempre repete o da origem.
    if (name === 'cadEntityType' && value === sourceEntity) continue
    pushRow(rows, label, value)
  }
  const created = new Date(details.createdAt)
  if (!Number.isNaN(created.getTime())) {
    pushRow(
      rows,
      'Registrado em',
      new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(created),
    )
  }
  return rows
}

function entityType(value: string | null): string | null {
  if (!value) return null
  return ENTITY_TYPES.find(([pattern]) => pattern.test(value))?.[1] ?? value
}

function pushRow(rows: MappingRow[], label: string, value: string | null) {
  if (value) rows.push({ label, value })
}

function plainValue(value: unknown): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? formatNumber(value, 0, 3) : null
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  if (typeof value === 'string') return text(value)
  if (Array.isArray(value)) {
    const items = value.map(plainValue).filter((item): item is string => item !== null)
    return items.length > 0 ? items.join('; ') : null
  }
  if (value !== null && typeof value === 'object') return JSON.stringify(value)
  return null
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

// "REGISTRO_GAVETA_DN300" → "REGISTRO GAVETA DN300".
function readable(value: string | null): string | null {
  return value ? value.replace(/_/g, ' ').replace(/\s+/g, ' ').trim() : null
}

// Só a primeira letra maiúscula quando o texto veio todo em maiúsculas ou minúsculas.
function sentence(value: string | null): string | null {
  if (!value) return null
  const allSameCase = value === value.toUpperCase() || value === value.toLowerCase()
  if (!allSameCase) return value
  const lower = value.toLocaleLowerCase('pt-BR')
  return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1)
}

function metres(value: number): string {
  return `${formatNumber(value, 2, 2)} m`
}

function formatNumber(value: number, minimumDecimals: number, maximumDecimals: number): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: minimumDecimals,
    maximumFractionDigits: maximumDecimals,
  }).format(value)
}
