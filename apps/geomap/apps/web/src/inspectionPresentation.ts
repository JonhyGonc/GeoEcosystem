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
  /** Para o painel novo (Figma, 04/12/2026): números separados das unidades. */
  readonly location: string | null
  readonly investigatedMetres: string | null
  readonly diameterMm: string | null
  readonly occurrenceCount: number
  /** "5 outras": as ocorrências que não são graves (a inspeção só diz grave ou não). */
  readonly others: string | null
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
    location: inspection.location,
    investigatedMetres: inspection.investigatedMetres === null ? null : formatNumber(inspection.investigatedMetres),
    diameterMm: inspection.diameterMm === null ? null : formatNumber(inspection.diameterMm),
    occurrenceCount: inspection.occurrences,
    others: othersLabel(inspection.occurrences - inspection.severeOccurrences),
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

function othersLabel(count: number): string | null {
  if (count <= 0) return null
  return `${count} ${count === 1 ? 'outra' : 'outras'}`
}

function mostFrequent(inspection: FeatureInspection): string | null {
  if (!inspection.mostFrequentAnomaly) return null
  const count = inspection.mostFrequentAnomalyCount
  return `Anomalia mais frequente: ${inspection.mostFrequentAnomaly} (${count} ${count === 1 ? 'ocorrência' : 'ocorrências'}).`
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value)
}
