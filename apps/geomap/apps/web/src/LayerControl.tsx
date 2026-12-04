import { useState } from 'react'
import { isInspectionAnomalyNetwork, type NetworkLayerView } from './map/networkLayer'
import { networkTypeLabel } from './presentation'

interface LayerControlProps {
  readonly layers: readonly NetworkLayerView[]
  readonly onHideAll: () => void
  readonly onShowAll: () => void
  readonly onVisibilityChange: (networkId: string, visible: boolean) => void
}

/** Painel de camadas no visual do Figma (04/12/2026): redes de tubulação e inspeção robotizada em grupos. */
export function LayerControl({
  layers,
  onHideAll,
  onShowAll,
  onVisibilityChange,
}: LayerControlProps) {
  const [collapsed, setCollapsed] = useState(false)
  const visibleCount = layers.filter(({ visible }) => visible).length
  // M5.5: as anomalias da vídeo-inspeção ficam num grupo próprio, separadas das redes.
  const networks = layers.filter((layer) => !isInspectionAnomalyNetwork(layer))
  const anomalies = layers.filter((layer) => isInspectionAnomalyNetwork(layer))

  return (
    <aside
      className={collapsed ? 'panel layers-panel layers-panel--collapsed' : 'panel layers-panel'}
      aria-label="Camadas de rede"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">Visualização</span>
          <h2>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
            Camadas
          </h2>
        </div>
        <div className="heading-actions">
          <span className="count">
            {visibleCount}/{layers.length}
          </span>
          <button
            type="button"
            className="icon-button icon-button--toggle"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Abrir lista de camadas' : 'Recolher lista de camadas'}
            onClick={() => setCollapsed((value) => !value)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="layer-actions" aria-label="Ações das camadas">
            <button type="button" onClick={onShowAll} disabled={visibleCount === layers.length}>
              Mostrar todas
            </button>
            <button type="button" onClick={onHideAll} disabled={visibleCount === 0}>
              Ocultar todas
            </button>
          </div>

          <section className="layer-group">
            <h3>Redes de tubulação</h3>
            <LayerList layers={networks} onVisibilityChange={onVisibilityChange} />
          </section>
          {anomalies.length > 0 && (
            <section className="layer-group">
              <h3>Inspeção robotizada</h3>
              <LayerList layers={anomalies} onVisibilityChange={onVisibilityChange} />
              <div className="anomaly-key" aria-hidden="true">
                <span>
                  <i className="dot dot--orange" /> Anomalia
                </span>
                <span>
                  <i className="dot dot--red" /> Grave
                </span>
                <span>
                  <i className="range" /> Intervalo
                </span>
              </div>
            </section>
          )}
        </>
      )}
    </aside>
  )
}

function LayerList({
  layers,
  onVisibilityChange,
}: {
  readonly layers: readonly NetworkLayerView[]
  readonly onVisibilityChange: (networkId: string, visible: boolean) => void
}) {
  return (
    <ul className="layer-list">
      {layers.map((layer) => {
        const anomaly = isInspectionAnomalyNetwork(layer)
        const detail = anomaly ? 'vermelho: grave · laranja: demais' : networkTypeLabel(layer.type)
        return (
          <li key={layer.id} className={layer.visible ? 'layer-item' : 'layer-item layer-item--hidden'}>
            <label>
              <input
                type="checkbox"
                checked={layer.visible}
                onChange={(event) => onVisibilityChange(layer.id, event.target.checked)}
              />
              <span className="checkbox" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="12" height="12">
                  <path d="M5 12l5 5 9-10" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span
                className={anomaly ? 'swatch swatch--anomaly' : 'swatch'}
                style={anomaly ? undefined : { backgroundColor: layer.color }}
                aria-hidden="true"
              />
              <span className="layer-copy">
                <strong>{layer.name}</strong>
                <small>{detail}</small>
              </span>
              <span className={`layer-state layer-state--${layer.status.kind}`}>{layer.status.message}</span>
            </label>
          </li>
        )
      })}
    </ul>
  )
}
