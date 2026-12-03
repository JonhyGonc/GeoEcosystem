import { useState } from 'react'
import type { SelectedNetworkFeature } from './map/networkLayer'
import { photoFileName } from './api/inspectionImages'
import type { FeatureDetailsState } from './api/featureDetails'
import type { FeatureInspectionState } from './api/featureInspection'
import { presentInspection } from './inspectionPresentation'
import { presentAnomaly } from './anomalyPresentation'
import { summarizeDepthMeasurements } from './depthSummary'
import {
  ANOMALY_COLOR,
  ANOMALY_SEVERE_COLOR,
  isInspectionAnomalyNetwork,
} from './map/networkLayer'
import { presentFeature } from './presentation'

interface SelectionSummaryProps {
  readonly selection: SelectedNetworkFeature
  readonly detailsState: FeatureDetailsState
  readonly onClear: () => void
  readonly onRetry: () => void
  /** Modo apresentação: só os dados que o cliente entende, sem IDs nem campos do CAD. */
  readonly presentation?: boolean
  /** Vídeo-inspeção mais recente do tubo (DEC-038); só para elementos que não são anomalias. */
  readonly inspectionState?: FeatureInspectionState
  /** Endereço da foto de uma anomalia pelo nome do arquivo (M5.5, DEC-040). */
  readonly photoUrl?: (fileName: string) => string
}

export function SelectionSummary({
  selection,
  detailsState,
  onClear,
  onRetry,
  presentation = false,
  inspectionState = { kind: 'idle' },
  photoUrl,
}: SelectionSummaryProps) {
  if (isInspectionAnomalyNetwork({ type: selection.networkType })) {
    return (
      <AnomalySummary
        fallbackTitle={selection.networkName}
        photoUrl={photoUrl}
        detailsState={detailsState}
        onClear={onClear}
        onRetry={onRetry}
        presentation={presentation}
      />
    )
  }

  const inspection =
    inspectionState.kind === 'ready' && inspectionState.inspection
      ? presentInspection(inspectionState.inspection, {
          networkType: selection.networkType,
          networkName: selection.networkName,
          sourceLayer: detailsState.kind === 'ready' ? detailsState.details.sourceLayer : null,
        })
      : null
  const inspectionBlock = inspection && (
    <>
      <InspectionBlock inspection={inspection} />
      <h3 className="selection-summary__pipe-heading">Dados do tubo</h3>
    </>
  )
  const withInspection = inspection ? ' selection-summary--with-inspection' : ''

  if (presentation) {
    const presented = presentFeature(
      selection,
      detailsState.kind === 'ready' ? detailsState.details : null,
    )
    return (
      <aside
        className={`selection-summary selection-summary--presentation${withInspection}`}
        aria-label="Elemento selecionado"
        aria-live="polite"
      >
        {inspectionBlock}
        <div className="selection-summary__heading">
          <span
            className="selection-summary__swatch"
            style={{ backgroundColor: selection.color }}
            aria-hidden="true"
          />
          <div>
            <span className="selection-summary__eyebrow">{presented.kindLabel}</span>
            <strong>{presented.title}</strong>
          </div>
        </div>
        <section className="selection-summary__attributes" aria-label="Informações">
          <h3>Informações</h3>
          <PresentedAttributes
            state={detailsState}
            attributes={presented.attributes}
            onRetry={onRetry}
          />
        </section>
        <button
          className="selection-summary__clear"
          type="button"
          onClick={onClear}
        >
          Fechar
        </button>
      </aside>
    )
  }

  return (
    <aside
      className={`selection-summary${withInspection}`}
      aria-label="Elemento selecionado"
      aria-live="polite"
    >
      {inspectionBlock}
      <div className="selection-summary__heading">
        <span
          className="selection-summary__swatch"
          style={{ backgroundColor: selection.color }}
          aria-hidden="true"
        />
        <div>
          <span className="selection-summary__eyebrow">Elemento selecionado</span>
          <strong>{selection.networkName}</strong>
        </div>
      </div>
      <dl>
        <div>
          <dt>Tipo</dt>
          <dd>{selection.networkType}</dd>
        </div>
        <div>
          <dt>ID</dt>
          <dd title={selection.featureId}>{selection.featureId}</dd>
        </div>
      </dl>
      <section className="selection-summary__attributes" aria-label="Atributos">
        <h3>Atributos</h3>
        <FeatureAttributes state={detailsState} onRetry={onRetry} />
      </section>
      <button
        className="selection-summary__clear"
        type="button"
        onClick={onClear}
      >
        Limpar seleção
      </button>
    </aside>
  )
}

// Vídeo-inspeção do tubo (DEC-038): na ordem pedida pelo usuário — título, trecho, resumo entre traços e os dados.
function InspectionBlock({
  inspection,
}: {
  readonly inspection: ReturnType<typeof presentInspection>
}) {
  return (
    <section className="selection-summary__inspection" aria-label="Vídeo inspeção">
      <span className="selection-summary__eyebrow">{inspection.title}</span>
      {inspection.section && <strong className="selection-summary__section">{inspection.section}</strong>}
      {inspection.summary && (
        <p className="selection-summary__inspection-summary">{inspection.summary}</p>
      )}
      <dl className="selection-summary__properties selection-summary__inspection-data">
        {inspection.rows.map((row) => (
          <Detail key={row.label} label={row.label} value={row.value} />
        ))}
        <div>
          <dt>Quantidade de anomalias</dt>
          <dd>
            {inspection.occurrences}
            {inspection.severe && (
              <span className="selection-summary__severe-count">{inspection.severe}</span>
            )}
          </dd>
        </div>
        {inspection.report && <Detail label="Relatório" value={inspection.report} />}
      </dl>
    </section>
  )
}

function PresentedAttributes({
  state,
  attributes,
  onRetry,
}: {
  readonly state: FeatureDetailsState
  readonly attributes: readonly { readonly label: string; readonly value: string }[]
  readonly onRetry: () => void
}) {
  if (state.kind !== 'ready') return <FeatureAttributes state={state} onRetry={onRetry} />

  if (attributes.length === 0) {
    return (
      <p className="selection-summary__message">
        Sem informações cadastradas para este elemento.
      </p>
    )
  }
  return (
    <dl className="selection-summary__properties">
      {attributes.map((attribute) => (
        <Detail key={attribute.label} label={attribute.label} value={attribute.value} />
      ))}
    </dl>
  )
}

// Anomalia da vídeo-inspeção (M5.5): o mesmo painel nos dois modos, só com o que importa para quem lê.
function AnomalySummary({
  fallbackTitle,
  detailsState,
  onClear,
  onRetry,
  presentation,
  photoUrl,
}: {
  readonly photoUrl?: (fileName: string) => string
  readonly fallbackTitle: string
  readonly detailsState: FeatureDetailsState
  readonly onClear: () => void
  readonly onRetry: () => void
  readonly presentation: boolean
}) {
  const anomaly =
    detailsState.kind === 'ready' ? presentAnomaly(detailsState.details.properties) : null
  const severe = anomaly?.severe === true
  const photo =
    detailsState.kind === 'ready' && photoUrl ? photoFileName(detailsState.details.properties.foto) : null
  return (
    <aside
      className={
        severe
          ? 'selection-summary selection-summary--anomaly selection-summary--severe'
          : 'selection-summary selection-summary--anomaly'
      }
      aria-label="Elemento selecionado"
      aria-live="polite"
    >
      <div className="selection-summary__heading">
        <span
          className="selection-summary__swatch"
          style={{ backgroundColor: severe ? ANOMALY_SEVERE_COLOR : ANOMALY_COLOR }}
          aria-hidden="true"
        />
        <div>
          <span className="selection-summary__eyebrow">
            Anomalia da inspeção
            {severe && <span className="selection-summary__badge">Grave</span>}
          </span>
          <strong>{anomaly?.title ?? fallbackTitle}</strong>
        </div>
      </div>
      {anomaly ? (
        <section className="selection-summary__attributes" aria-label="Informações">
          {photo && photoUrl && <AnomalyPhoto key={photo} src={photoUrl(photo)} />}
          {anomaly.description && (
            <p className="selection-summary__description">{anomaly.description}</p>
          )}
          <dl className="selection-summary__properties">
            {anomaly.rows.map((row) => (
              <Detail key={row.label} label={row.label} value={row.value} />
            ))}
          </dl>
        </section>
      ) : (
        <FeatureAttributes state={detailsState} onRetry={onRetry} />
      )}
      <button className="selection-summary__clear" type="button" onClick={onClear}>
        {presentation ? 'Fechar' : 'Limpar seleção'}
      </button>
    </aside>
  )
}

// Foto principal da ocorrência (M5.5, DEC-040). Clique abre a foto inteira numa aba nova. Sem a foto na API
// (pacote importado antes do M5.5, ou só o .geomap.json), avisa em vez de mostrar uma imagem quebrada.
function AnomalyPhoto({ src }: { readonly src: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <p className="selection-summary__photo-missing">
        Foto não encontrada. Importe o pacote .zip de novo para trazer as fotos.
      </p>
    )
  }

  return (
    <a className="selection-summary__photo" href={src} target="_blank" rel="noreferrer" title="Abrir a foto inteira">
      <img src={src} alt="Foto da anomalia" loading="lazy" onError={() => setFailed(true)} />
    </a>
  )
}

function FeatureAttributes({
  state,
  onRetry,
}: {
  readonly state: FeatureDetailsState
  readonly onRetry: () => void
}) {
  if (state.kind === 'idle' || state.kind === 'loading') {
    return <p className="selection-summary__message">Carregando atributos…</p>
  }
  if (state.kind === 'not-found') {
    return (
      <p className="selection-summary__message">
        A feição não foi encontrada.
      </p>
    )
  }
  if (state.kind === 'error') {
    return (
      <div className="selection-summary__feedback" role="alert">
        <p>{state.message}</p>
        <button type="button" onClick={onRetry}>
          Tentar novamente
        </button>
      </div>
    )
  }

  const properties = Object.entries(summarizeDepthMeasurements(state.details.properties)).sort(([left], [right]) =>
    left.localeCompare(right, 'pt-BR'),
  )
  return (
    <>
      <dl className="selection-summary__metadata">
        <Detail label="Origem" value={state.details.sourceType} />
        <Detail label="ID de origem" value={state.details.sourceId} />
        <Detail label="Camada de origem" value={state.details.sourceLayer} />
        <Detail
          label="Registrado em"
          value={new Intl.DateTimeFormat('pt-BR', {
            dateStyle: 'short',
            timeStyle: 'short',
          }).format(new Date(state.details.createdAt))}
        />
      </dl>
      {properties.length === 0 ? (
        <p className="selection-summary__message">
          Nenhum atributo adicional.
        </p>
      ) : (
        <dl className="selection-summary__properties">
          {properties.map(([name, value]) => (
            <Detail key={name} label={name} value={formatValue(value)} />
          ))}
        </dl>
      )}
    </>
  )
}

function Detail({
  label,
  value,
}: {
  readonly label: string
  readonly value: string | null
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd title={value ?? undefined}>{value || '—'}</dd>
    </div>
  )
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  // Listas simples (ex.: profundidades ao longo da linha) aparecem como texto separado por ";".
  if (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string' || typeof item === 'number')
  ) {
    return value.length === 0 ? '—' : value.join('; ')
  }
  return JSON.stringify(value)
}
