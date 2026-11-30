// Modo apresentação (pedido do usuário em 30/11/2026, para mostrar o protótipo ao cliente):
// cabeçalho com a marca e o cliente, sem importação nem dados técnicos do CAD.
// Liga com VITE_GEOMAP_PRESENTATION=true no .env.local ou com ?apresentacao na URL.

export interface PresentationConfig {
  readonly enabled: boolean
  readonly companyName: string
  readonly logoUrl: string | null
  readonly clientName: string | null
  readonly subtitle: string | null
}

export interface PresentationEnvironment {
  readonly VITE_GEOMAP_PRESENTATION?: string
  readonly VITE_GEOMAP_COMPANY_NAME?: string
  readonly VITE_GEOMAP_COMPANY_LOGO_URL?: string
  readonly VITE_GEOMAP_CLIENT_NAME?: string
  readonly VITE_GEOMAP_PRESENTATION_SUBTITLE?: string
}

export const presentationOff: PresentationConfig = {
  enabled: false,
  companyName: 'Geofran Engenharia',
  logoUrl: null,
  clientName: null,
  subtitle: null,
}

export function readPresentationConfig(
  environment: PresentationEnvironment,
  search: string,
): PresentationConfig {
  const parameter = new URLSearchParams(search).get('apresentacao')
  const fromUrl = parameter !== null && !['0', 'false', 'nao', 'não'].includes(parameter.toLowerCase())
  const fromEnvironment = environment.VITE_GEOMAP_PRESENTATION?.trim().toLowerCase() === 'true'

  return {
    enabled: fromUrl || fromEnvironment,
    companyName: text(environment.VITE_GEOMAP_COMPANY_NAME) ?? presentationOff.companyName,
    logoUrl: text(environment.VITE_GEOMAP_COMPANY_LOGO_URL),
    clientName: text(environment.VITE_GEOMAP_CLIENT_NAME),
    subtitle: text(environment.VITE_GEOMAP_PRESENTATION_SUBTITLE),
  }
}

export interface PresentedAttribute {
  readonly label: string
  readonly value: string
}

// Campos que o cliente entende, na ordem em que aparecem; o resto que vem do CAD
// (handle, tipo de entidade, escala, rotação…) fica escondido na apresentação.
const FRIENDLY_FIELDS: readonly {
  readonly name: string
  readonly label: string
  readonly format: (value: unknown) => string | null
}[] = [
  { name: 'tipoPeca', label: 'Tipo da peça', format: plainText },
  { name: 'diametroMm', label: 'Diâmetro', format: (value) => withUnit(value, 'mm', 0) },
  { name: 'material', label: 'Material', format: plainText },
  { name: 'profundidadeMediaM', label: 'Profundidade média', format: (value) => withUnit(value, 'm', 2) },
  { name: 'profundidadeInicialM', label: 'Profundidade no início', format: (value) => withUnit(value, 'm', 2) },
  { name: 'profundidadeFinalM', label: 'Profundidade no fim', format: (value) => withUnit(value, 'm', 2) },
  {
    name: 'quantidadePontosProfundidade',
    label: 'Pontos medidos em campo',
    format: (value) => (typeof value === 'number' ? numberText(value, 0) : null),
  },
]

const HIDDEN_FIELDS = new Set([
  'cadHandle',
  'cadEntityType',
  'cadElevation',
  'vertexCount',
  'closed',
  'projectedTo2D',
  'bloco',
  'rotacao',
  'escalaX',
  'escalaY',
  'posicaoPeloSimbolo',
  'profundidadeOrigem',
  ...FRIENDLY_FIELDS.map((field) => field.name),
])

export function presentAttributes(
  properties: Readonly<Record<string, unknown>>,
): PresentedAttribute[] {
  const presented: PresentedAttribute[] = []
  for (const field of FRIENDLY_FIELDS) {
    const value = field.format(properties[field.name])
    if (value) presented.push({ label: field.label, value })
  }

  // Atributos próprios dos blocos (ex.: observações do desenhista) aparecem como estão.
  const others = Object.entries(properties)
    .filter(([name, value]) => !HIDDEN_FIELDS.has(name) && plainText(value) !== null)
    .sort(([left], [right]) => left.localeCompare(right, 'pt-BR'))
  for (const [name, value] of others) {
    presented.push({ label: name, value: plainText(value) as string })
  }
  return presented
}

function plainText(value: unknown): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? numberText(value, 2) : null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function withUnit(value: unknown, unit: string, decimals: number): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return `${numberText(value, decimals)} ${unit}`
}

function numberText(value: number, maximumDecimals: number): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: maximumDecimals === 2 && !Number.isInteger(value) ? 2 : 0,
    maximumFractionDigits: maximumDecimals,
  }).format(value)
}

function text(value: string | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

const NETWORK_TYPE_LABELS: Readonly<Record<string, string>> = {
  water: 'Rede de água',
  sewer: 'Rede de esgoto',
  stormwater: 'Drenagem pluvial',
  gas: 'Rede de gás',
}

export function networkTypeLabel(type: string): string {
  return NETWORK_TYPE_LABELS[type.trim().toLowerCase()] ?? type
}
