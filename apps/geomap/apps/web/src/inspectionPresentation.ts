import type { FeatureInspection } from './api/featureInspection'

/** O que o painel do tubo mostra da vídeo-inspeção (pedido do usuário, 02/12/2026; DEC-038). */
export interface PresentedInspection {
  readonly title: string
  readonly section: string | null
  readonly summary: string | null
  readonly rows: readonly { readonly label: string; readonly value: string }[]
  readonly occurrences: string
  readonly severe: string | null
  readonly report: string | null
}

interface PipeContext {
  readonly networkType: string
  readonly networkName: string
  readonly sourceLayer?: string | null
}

export function presentInspection(
  inspection: FeatureInspection,
  pipe: PipeContext,
): PresentedInspection {
  const rows: { label: string; value: string }[] = []
  if (inspection.location) rows.push({ label: 'Local', value: inspection.location })
  if (inspection.investigatedMetres !== null) {
    rows.push({ label: 'Metragem inspecionada', value: `${formatNumber(inspection.investigatedMetres)} m` })
  }
  if (inspection.diameterMm !== null) {
    rows.push({ label: 'Diâmetro da rede', value: `${formatNumber(inspection.diameterMm)} mm` })
  }

  return {
    title: `Vídeo inspeção robotizada de ${networkKind(pipe)}`,
    section: inspection.section,
    summary: inspection.summary ?? mostFrequent(inspection),
    rows,
    occurrences: String(inspection.occurrences),
    severe:
      inspection.severeOccurrences === 0
        ? null
        : `${inspection.severeOccurrences} ${inspection.severeOccurrences === 1 ? 'grave' : 'graves'}`,
    report: inspection.report,
  }
}

function networkKind(pipe: PipeContext): string {
  const type = pipe.networkType.trim().toLowerCase()
  if (type === 'stormwater') return 'redes de drenagem pluvial'
  if (type === 'sewer') return 'redes de esgoto'
  const text = `${pipe.networkName} ${pipe.sourceLayer ?? ''}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
  if (/PLUV|DRENAG/.test(text)) return 'redes de drenagem pluvial'
  if (/ESGOT/.test(text)) return 'redes de esgoto'
  return 'redes'
}

function mostFrequent(inspection: FeatureInspection): string | null {
  if (!inspection.mostFrequentAnomaly) return null
  const count = inspection.mostFrequentAnomalyCount
  return `Anomalia mais frequente: ${inspection.mostFrequentAnomaly} (${count} ${count === 1 ? 'ocorrência' : 'ocorrências'}).`
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value)
}
