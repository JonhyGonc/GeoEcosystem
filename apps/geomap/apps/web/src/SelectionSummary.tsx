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
  const closeLabel = presentation ? 'Fechar' : 'Limpar seleção'
  if (isInspectionAnomalyNetwork({ type: selection.networkType })) {
    return (
      <AnomalySummary
        fallbackTitle={selection.networkName}
        photoUrl={photoUrl}
        detailsState={detailsState}
        onClear={onClear}
        onRetry={onRetry}
        closeLabel={closeLabel}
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
  const presented = presentation
    ? presentFeature(selection, detailsState.kind === 'ready' ? detailsState.details : null)
    : null
  const pipeData = presented ? (
    <PresentedAttributes state={detailsState} attributes={presented.attributes} onRetry={onRetry} />
  ) : (
    <TechnicalData selection={selection} state={detailsState} onRetry={onRetry} />
  )

  return (
    <aside
      className={`panel detail-panel${presentation ? ' detail-panel--presentation' : ''}`}
      aria-label="Elemento selecionado"
      aria-live="polite"
    >
      <PanelTop
        label={inspection ? 'Trecho inspecionado' : presented ? presented.kindLabel : 'Elemento selecionado'}
        color={selection.color}
        closeLabel={closeLabel}
        onClose={onClear}
      />
      {inspection ? (
        <>
          <InspectionBlock inspection={inspection} />
          <details className="technical">
            <summary>
              Dados do tubo <Chevron />
            </summary>
            {pipeData}
          </details>
        </>
      ) : (
        <>
          <div className="detail-title">
            <div>
              <span className="eyebrow">{presented ? presented.kindLabel : 'Rede'}</span>
              <h2>{presented ? presented.title : selection.networkName}</h2>
            </div>
          </div>
          <section className="detail-section" aria-label={presented ? 'Informações' : 'Atributos'}>
            {pipeData}
          </section>
        </>
      )}
    </aside>
  )
}

function PanelTop({
  label,
  color,
  closeLabel,
  onClose,
  anomaly = false,
}: {
  readonly label: string
  readonly color: string
  readonly closeLabel: string
  readonly onClose: () => void
  readonly anomaly?: boolean
}) {
  return (
    <div className="detail-top">
      <span className={anomaly ? 'selection-type selection-type--anomaly' : 'selection-type'}>
        <i
          className={anomaly ? 'pin' : 'line-symbol'}
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />
        {label}
      </span>
      <button className="icon-button" type="button" onClick={onClose} aria-label={closeLabel} title={closeLabel}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  )
}

function Chevron() {
  return (
    <svg className="chevron" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// Vídeo-inspeção do tubo (DEC-038), no visual do Figma (04/12/2026): título, trecho, resumo, números e dados.
function InspectionBlock({
  inspection,
}: {
  readonly inspection: ReturnType<typeof presentInspection>
}) {
  return (
    <section className="inspection-block" aria-label="Vídeo inspeção">
      <div className="detail-title">
        <div>
          <span className="eyebrow">{inspection.title}</span>
          <h2>{inspection.section ?? 'Trecho'}</h2>
        </div>
        <span className="status-pill">
          <i aria-hidden="true" /> Inspecionado
        </span>
      </div>
      {inspection.summary && <p className="summary">{inspection.summary}</p>}
      <div className="metric-grid">
        <Metric label="Extensão filmada" value={inspection.investigatedMetres} unit="m" />
        <Metric label="Diâmetro" value={inspection.diameterMm} unit="mm" />
        <Metric label="Anomalias" value={String(inspection.occurrenceCount)} unit="registros" />
      </div>
      <dl className="data-list">
        {inspection.location && <DataRow label="Local" value={inspection.location} />}
        <div className="data-row data-row--accent">
          <dt>Criticidade</dt>
          <dd className="critical">
            {inspection.severe ? (
              <b className="selection-summary__severe-count">{inspection.severe}</b>
            ) : (
              'Nenhuma grave'
            )}
            {inspection.others ? ' · ' : ''}
            {inspection.others}
          </dd>
        </div>
        {inspection.report && <DataRow label="Relatório" value={inspection.report} />}
      </dl>
    </section>
  )
}

function Metric({
  label,
  value,
  unit,
}: {
  readonly label: string
  readonly value: string | null
  readonly unit: string
}) {
  return (
    <div>
      <span>{label}</span>
      <strong>
        {value ?? '—'} {value !== null && <small>{unit}</small>}
      </strong>
    </div>
  )
}

function DataRow({ label, value }: { readonly label: string; readonly value: string | null }) {
  return (
    <div className="data-row">
      <dt>{label}</dt>
      <dd title={value ?? undefined}>{value || '—'}</dd>
    </div>
  )
}

// Dados do CAD fora do modo apresentação: tipo, código e todos os atributos.
function TechnicalData({
  selection,
  state,
  onRetry,
}: {
  readonly selection: SelectedNetworkFeature
  readonly state: FeatureDetailsState
  readonly onRetry: () => void
}) {
  return (
    <>
      <dl className="data-list">
        <DataRow label="Tipo" value={selection.networkType} />
        <DataRow label="ID" value={selection.featureId} />
      </dl>
      <FeatureAttributes state={state} onRetry={onRetry} />
    </>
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
      <p className="panel-message">
        Sem informações cadastradas para este elemento.
      </p>
    )
  }
  return (
    <dl className="data-list">
      {attributes.map((attribute) => (
        <DataRow key={attribute.label} label={attribute.label} value={attribute.value} />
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
  closeLabel,
  photoUrl,
}: {
  readonly photoUrl?: (fileName: string) => string
  readonly fallbackTitle: string
  readonly detailsState: FeatureDetailsState
  readonly onClear: () => void
  readonly onRetry: () => void
  readonly closeLabel: string
}) {
  const anomaly =
    detailsState.kind === 'ready' ? presentAnomaly(detailsState.details.properties) : null
  const severe = anomaly?.severe === true
  const photo =
    detailsState.kind === 'ready' && photoUrl ? photoFileName(detailsState.details.properties.foto) : null
  const videoTime = anomaly?.rows.find((row) => row.label === 'Instante do vídeo')?.value ?? null
  return (
    <aside
      className={`panel detail-panel anomaly-panel${severe ? ' anomaly-panel--severe' : ''}`}
      aria-label="Elemento selecionado"
      aria-live="polite"
    >
      <PanelTop
        label="Anomalia da inspeção"
        color={severe ? ANOMALY_SEVERE_COLOR : ANOMALY_COLOR}
        closeLabel={closeLabel}
        onClose={onClear}
        anomaly
      />
      <div className="detail-title">
        <div>
          <span className="eyebrow">Ocorrência</span>
          <h2>{anomaly?.title ?? fallbackTitle}</h2>
        </div>
        {severe && <span className="severity">Grave</span>}
      </div>
      {anomaly ? (
        <section className="detail-section" aria-label="Informações">
          {photo && photoUrl && <AnomalyPhoto key={photo} src={photoUrl(photo)} timestamp={videoTime} />}
          {anomaly.description && <p className="description">{anomaly.description}</p>}
          <dl className="data-list">
            {anomaly.rows.map((row) => (
              <DataRow key={row.label} label={row.label} value={row.value} />
            ))}
          </dl>
        </section>
      ) : (
        <FeatureAttributes state={detailsState} onRetry={onRetry} />
      )}
    </aside>
  )
}

// Foto principal da ocorrência (M5.5, DEC-040). Clique abre a foto inteira numa aba nova. Sem a foto na API
// (pacote importado antes do M5.5, ou só o .geomap.json), avisa em vez de mostrar uma imagem quebrada.
function AnomalyPhoto({ src, timestamp }: { readonly src: string; readonly timestamp: string | null }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <p className="photo-missing">
        Foto não encontrada. Importe o pacote .zip de novo para trazer as fotos.
      </p>
    )
  }

  return (
    <a className="inspection-image" href={src} target="_blank" rel="noreferrer" title="Abrir a foto inteira">
      <img src={src} alt="Foto da anomalia" loading="lazy" onError={() => setFailed(true)} />
      <span className="image-action">Ampliar imagem</span>
      {timestamp && <span className="timestamp">{timestamp}</span>}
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
    return <p className="panel-message">Carregando atributos…</p>
  }
  if (state.kind === 'not-found') {
    return (
      <p className="panel-message">
        A feição não foi encontrada.
      </p>
    )
  }
  if (state.kind === 'error') {
    return (
      <div className="panel-feedback" role="alert">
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
      <dl className="data-list data-list--meta">
        <DataRow label="Origem" value={state.details.sourceType} />
        <DataRow label="ID de origem" value={state.details.sourceId} />
        <DataRow label="Camada de origem" value={state.details.sourceLayer} />
        <DataRow
          label="Registrado em"
          value={new Intl.DateTimeFormat('pt-BR', {
            dateStyle: 'short',
            timeStyle: 'short',
          }).format(new Date(state.details.createdAt))}
        />
      </dl>
      {properties.length === 0 ? (
        <p className="panel-message">
          Nenhum atributo adicional.
        </p>
      ) : (
        <dl className="data-list">
          {properties.map(([name, value]) => (
            <DataRow key={name} label={name} value={formatValue(value)} />
          ))}
        </dl>
      )}
    </>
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
