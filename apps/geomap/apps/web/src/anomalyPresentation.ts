// Painel de uma anomalia da vídeo-inspeção (M5.5, DEC-ECO-0004 item 5). As propriedades vêm do pacote do
// GeoAutoEngine (docs/GEOMAP_EXPORT.md do GAE): o painel mostra o que o cliente entende, em português,
// sem os códigos internos.

export interface AnomalyRow {
  readonly label: string
  readonly value: string
}

export interface PresentedAnomaly {
  readonly title: string
  readonly severe: boolean
  readonly description: string | null
  readonly rows: readonly AnomalyRow[]
}

export function presentAnomaly(properties: Readonly<Record<string, unknown>>): PresentedAnomaly {
  const anomalies = textList(properties.anomalias)
  const rows: AnomalyRow[] = []
  push(rows, 'Local', text(properties.local))
  push(rows, 'Trecho', text(properties.trecho))
  push(rows, 'Posição', position(properties))
  const diameter = number(properties.diametroMm)
  push(rows, 'Diâmetro do tubo', diameter === null ? null : `${formatNumber(diameter, 0)} mm`)
  push(rows, 'Instante do vídeo', text(properties.tempoVideo))
  if (properties.gravacaoInterrompida === true) push(rows, 'Gravação', 'Interrompida neste ponto')
  push(rows, 'Relatório', text(properties.relatorio))

  return {
    title: anomalies.length > 0 ? anomalies.join(', ') : 'Ocorrência da inspeção',
    severe: properties.grave === true,
    description: text(properties.descricao),
    rows,
  }
}

function position(properties: Readonly<Record<string, unknown>>): string | null {
  const start = number(properties.metragemM)
  const end = number(properties.metragemFinalM)
  const many = Array.isArray(properties.metragensM)
    ? properties.metragensM.map(number).filter((value): value is number => value !== null)
    : []
  const adjusted = properties.ajustadoNaPonta === true ? ' (ajustado à ponta do tubo)' : ''
  const mode = text(properties.localizacao)

  let value: string | null = null
  if (mode === 'Trecho inteiro') {
    value = end === null ? 'Todo o trecho filmado' : `Todo o trecho filmado (0 a ${metres(end)})`
  } else if (many.length > 0) {
    value = `${many.map(metres).join('; ')} do início da filmagem`
  } else if (start !== null && end !== null) {
    value = `De ${metres(start)} a ${metres(end)} do início da filmagem`
  } else if (start !== null) {
    value =
      mode === 'A partir de'
        ? `A partir de ${metres(start)} do início da filmagem`
        : `A ${metres(start)} do início da filmagem`
  }

  return value === null ? null : value + adjusted
}

function metres(value: number): string {
  return `${formatNumber(value, 2)} m`
}

function formatNumber(value: number, maximumDecimals: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: maximumDecimals }).format(value)
}

function push(rows: AnomalyRow[], label: string, value: string | null) {
  if (value) rows.push({ label, value })
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function textList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter((item): item is string => item !== null) : []
}

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
