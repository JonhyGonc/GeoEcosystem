import { useState } from 'react'
import type { SelectedNetworkFeature } from './map/networkLayer'
import { photoFileName } from './api/inspectionImages'
import type { FeatureDetailsState } from './api/featureDetails'
import type { FeatureInspectionState } from './api/featureInspection'
import { presentInspection } from './inspectionPresentation'
import { presentAnomaly } from './anomalyPresentation'
import {
  ANOMALY_COLOR,
  ANOMALY_SEVERE_COLOR,
  isInspectionAnomalyNetwork,
} from './map/networkLayer'
import { presentMappingElement, type MappingRow, type PresentedMappingElement } from './mappingPresentation'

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
  const mapping =
    detailsState.kind === 'ready' ? presentMappingElement(selection, detailsState.details) : null

  if (inspection) {
    return (
      <aside
        className={`panel detail-panel${presentation ? ' detail-panel--presentation' : ''}`}
        aria-label="Elemento selecionado"
        aria-live="polite"
      >
        <PanelTop label="Trecho inspecionado" color={selection.color} closeLabel={closeLabel} onClose={onClear} />
        <InspectionBlock inspection={inspection} />
        <details className="technical">
          <summary>
            Dados do tubo <Chevron />
          </summary>
          {mapping ? (
            <>
              <ClientData rows={mapping.rows} />
              {!presentation && <TechnicalList rows={mapping.technical} />}
            </>
          ) : (
            <DetailsStatus state={detailsState} onRetry={onRetry} />
          )}
        </details>
      </aside>
    )
  }

  if (!mapping) {
    return <FeedbackPanel state={detailsState} closeLabel={closeLabel} onClose={onClear} onRetry={onRetry} />
  }

  return (
    <MappingPanel
      mapping={mapping}
      color={selection.color}
      presentation={presentation}
      closeLabel={closeLabel}
      onClose={onClear}
    />
  )
}

type PanelSymbol = 'line' | 'point' | 'pin'

function PanelTop({
  label,
  color,
  closeLabel,
  onClose,
  symbol = 'line',
}: {
  readonly label: string
  readonly color: string
  readonly closeLabel: string
  readonly onClose: () => void
  readonly symbol?: PanelSymbol
}) {
  const symbolClass = symbol === 'pin' ? 'pin' : symbol === 'point' ? 'point-symbol' : 'line-symbol'
  return (
    <div className="detail-top">
      <span className={symbol === 'pin' ? 'selection-type selection-type--anomaly' : 'selection-type'}>
        <i className={symbolClass} style={{ backgroundColor: color }} aria-hidden="true" />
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

// Projetos de mapeamento, sem vídeo inspeção (Figma, 04/12/2026): números, situação da profundidade e uma
// lista curta para o cliente; fora do modo apresentação, os dados do CAD num bloco recolhível.
function MappingPanel({
  mapping,
  color,
  presentation,
  closeLabel,
  onClose,
}: {
  readonly mapping: PresentedMappingElement
  readonly color: string
  readonly presentation: boolean
  readonly closeLabel: string
  readonly onClose: () => void
}) {
  const pipe = mapping.element === 'pipe'
  return (
    <aside
      className={`panel detail-panel mapping-panel${presentation ? ' detail-panel--presentation' : ''}`}
      aria-label="Elemento selecionado"
      aria-live="polite"
    >
      <PanelTop
        label={pipe ? mapping.kindLabel : 'Elemento da rede'}
        color={color}
        closeLabel={closeLabel}
        onClose={onClose}
        symbol={pipe ? 'line' : 'point'}
      />
      <div className="detail-title mapping-title">
        <div>
          <span className="eyebrow">{mapping.eyebrow}</span>
          <h2>{mapping.title}</h2>
        </div>
      </div>
      {pipe ? (
        <>
          <div className="metric-grid mapping-metrics">
            <Metric label="Extensão" value={mapping.extension} unit="m" />
            <Metric label="Diâmetro" value={mapping.diameter} unit="mm" />
            <Metric label="Profundidade média" value={mapping.averageDepth} unit="m" />
          </div>
          <div className={`depth-origin depth-origin--${mapping.depth.status}`}>
            <span className="depth-badge">
              <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                <path
                  d={mapping.depth.status === 'missing' || mapping.depth.status === 'provisional' ? 'M12 3L2.5 20h19L12 3zM12 9v4m0 3h.01' : 'M5 12l4 4L19 6'}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {mapping.depth.badge}
            </span>
            <small>{mapping.depth.note}</small>
          </div>
        </>
      ) : (
        <div className="element-kind">
          <span>{mapping.pointKind}</span>
          <small>Elemento pontual</small>
        </div>
      )}
      <ClientData rows={mapping.rows} />
      {!presentation && mapping.technical.length > 0 && (
        <details className="technical technical-mapping">
          <summary>
            Dados técnicos <Chevron />
          </summary>
          <TechnicalList rows={mapping.technical} />
        </details>
      )}
    </aside>
  )
}

function ClientData({ rows }: { readonly rows: readonly MappingRow[] }) {
  if (rows.length === 0) {
    return <p className="panel-message">Sem informações cadastradas para este elemento.</p>
  }
  return (
    <dl className="data-list client-data">
      {rows.map((row) => (
        <div className="data-row" key={row.label}>
          <dt>{row.label}</dt>
          <dd>
            {row.detail ? (
              <span className="measured-points">
                <b>{row.value}</b>
                <small>{row.detail}</small>
              </span>
            ) : (
              row.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function TechnicalList({ rows }: { readonly rows: readonly MappingRow[] }) {
  return (
    <dl className="data-list technical-list">
      {rows.map((row) => (
        <DataRow key={row.label} label={row.label} value={row.value} />
      ))}
    </dl>
  )
}

// Enquanto os dados não chegam, ou quando não chegam: o mesmo painel, com um aviso no meio.
function FeedbackPanel({
  state,
  closeLabel,
  onClose,
  onRetry,
}: {
  readonly state: FeatureDetailsState
  readonly closeLabel: string
  readonly onClose: () => void
  readonly onRetry: () => void
}) {
  const loading = state.kind === 'idle' || state.kind === 'loading'
  const title = loading
    ? 'Carregando dados do elemento'
    : state.kind === 'not-found'
      ? 'Elemento não encontrado'
      : 'Não foi possível carregar'
  const message = loading
    ? 'Consultando as informações desta rede.'
    : state.kind === 'not-found'
      ? 'A feição não foi encontrada.'
      : state.kind === 'error'
        ? state.message
        : ''
  return (
    <aside className="panel detail-panel feedback-panel" aria-label="Elemento selecionado" aria-live="polite">
      <div className="detail-top">
        <span className="selection-type">Elemento selecionado</span>
        <button className="icon-button" type="button" onClick={onClose} aria-label={closeLabel} title={closeLabel}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className={loading ? 'feedback-symbol feedback-symbol--loading' : 'feedback-symbol'} aria-hidden="true">
        {loading ? (
          <span className="spinner" />
        ) : (
          <svg viewBox="0 0 24 24" width="21" height="21">
            <path d="M12 3L2.5 20h19L12 3zM12 9v4m0 3h.01" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </div>
      <h2>{title}</h2>
      <p>{message}</p>
      {state.kind === 'error' && (
        <button type="button" className="primary retry-button" onClick={onRetry}>
          Tentar novamente
        </button>
      )}
    </aside>
  )
}

// Mensagem curta para quando os dados ainda não chegaram dentro de outro painel.
function DetailsStatus({ state, onRetry }: { readonly state: FeatureDetailsState; readonly onRetry: () => void }) {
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
  return (
    <p className="panel-message">
      {state.kind === 'not-found' ? 'A feição não foi encontrada.' : 'Carregando dados do elemento…'}
    </p>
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
        symbol="pin"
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
        <DetailsStatus state={detailsState} onRetry={onRetry} />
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
