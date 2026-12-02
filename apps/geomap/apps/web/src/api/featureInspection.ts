import type {
  NetworkCatalogConfig,
  SelectedNetworkFeature,
} from '../map/networkLayer'
import { buildFeatureDetailsUrl } from './featureDetails'

/** Resumo da vídeo-inspeção mais recente do tubo (DEC-038). */
export interface FeatureInspection {
  readonly anomalyNetworkId: string
  readonly anomalyNetworkName: string
  readonly importedAt: string
  readonly report: string | null
  readonly section: string | null
  readonly location: string | null
  readonly investigatedMetres: number | null
  readonly diameterMm: number | null
  readonly occurrences: number
  readonly severeOccurrences: number
  /** Ocorrências "em todo o trecho"; quando não há, vale a anomalia que mais se repete. */
  readonly summary: string | null
  readonly mostFrequentAnomaly: string | null
  readonly mostFrequentAnomalyCount: number
}

export type FeatureInspectionState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly inspection: FeatureInspection | null }
  | { readonly kind: 'error'; readonly message: string }

export function buildFeatureInspectionUrl(
  config: NetworkCatalogConfig,
  selection: SelectedNetworkFeature,
): string {
  return `${buildFeatureDetailsUrl(config, selection)}/inspection`
}

/** Devolve <c>null</c> quando o tubo não tem inspeção (ou não existe mais). */
export async function fetchFeatureInspection(
  config: NetworkCatalogConfig,
  selection: SelectedNetworkFeature,
  signal?: AbortSignal,
): Promise<FeatureInspection | null> {
  const response = await fetch(buildFeatureInspectionUrl(config, selection), {
    headers: { Accept: 'application/json' },
    signal,
  })
  if (response.status === 404) return null
  if (!response.ok) {
    throw new Error(`Inspeção indisponível (${response.status})`)
  }

  const payload: unknown = await response.json()
  if (!isRecord(payload) || !('inspection' in payload)) {
    throw new Error('Resposta inválida da inspeção')
  }
  if (payload.inspection === null) return null
  return validateInspection(payload.inspection)
}

function validateInspection(value: unknown): FeatureInspection {
  if (
    !isRecord(value) ||
    typeof value.anomalyNetworkId !== 'string' ||
    typeof value.anomalyNetworkName !== 'string' ||
    typeof value.importedAt !== 'string' ||
    !isCount(value.occurrences) ||
    !isCount(value.severeOccurrences) ||
    !isCount(value.mostFrequentAnomalyCount) ||
    !isOptionalText(value.report) ||
    !isOptionalText(value.section) ||
    !isOptionalText(value.location) ||
    !isOptionalText(value.summary) ||
    !isOptionalText(value.mostFrequentAnomaly) ||
    !isOptionalNumber(value.investigatedMetres) ||
    !isOptionalNumber(value.diameterMm)
  ) {
    throw new Error('Resposta inválida da inspeção')
  }

  return {
    anomalyNetworkId: value.anomalyNetworkId,
    anomalyNetworkName: value.anomalyNetworkName,
    importedAt: value.importedAt,
    report: value.report ?? null,
    section: value.section ?? null,
    location: value.location ?? null,
    investigatedMetres: value.investigatedMetres ?? null,
    diameterMm: value.diameterMm ?? null,
    occurrences: value.occurrences,
    severeOccurrences: value.severeOccurrences,
    summary: value.summary ?? null,
    mostFrequentAnomaly: value.mostFrequentAnomaly ?? null,
    mostFrequentAnomalyCount: value.mostFrequentAnomalyCount,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isOptionalText(value: unknown): value is string | null | undefined {
  return value === null || value === undefined || typeof value === 'string'
}

function isOptionalNumber(value: unknown): value is number | null | undefined {
  return value === null || value === undefined || (typeof value === 'number' && Number.isFinite(value))
}
