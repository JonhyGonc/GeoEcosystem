import { isInspectionAnomalyNetwork, type NetworkLayerView } from './map/networkLayer'

interface LayerControlProps {
  readonly layers: readonly NetworkLayerView[]
  readonly onHideAll: () => void
  readonly onShowAll: () => void
  readonly onVisibilityChange: (networkId: string, visible: boolean) => void
}

export function LayerControl({
  layers,
  onHideAll,
  onShowAll,
  onVisibilityChange,
}: LayerControlProps) {
  const visibleCount = layers.filter(({ visible }) => visible).length
  // M5.5: as anomalias da vídeo-inspeção ficam num grupo próprio, separadas das redes.
  const networks = layers.filter((layer) => !isInspectionAnomalyNetwork(layer))
  const anomalies = layers.filter((layer) => isInspectionAnomalyNetwork(layer))

  return (
    <aside className="layer-control" aria-label="Camadas de rede">
      <div className="layer-control__heading">
        <div>
          <span className="layer-control__eyebrow">Projeto atual</span>
          <h2>Camadas</h2>
        </div>
        <span className="layer-control__count">
          {visibleCount}/{layers.length}
        </span>
      </div>

      <div className="layer-control__actions" aria-label="Ações das camadas">
        <button
          type="button"
          onClick={onShowAll}
          disabled={visibleCount === layers.length}
        >
          Mostrar todas
        </button>
        <button type="button" onClick={onHideAll} disabled={visibleCount === 0}>
          Ocultar todas
        </button>
      </div>

      <LayerList layers={networks} onVisibilityChange={onVisibilityChange} />
      {anomalies.length > 0 && (
        <>
          <h3 className="layer-control__group">Anomalias da inspeção</h3>
          <LayerList layers={anomalies} onVisibilityChange={onVisibilityChange} />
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
    <ul className="layer-control__list">
      {layers.map((layer) => {
        const anomaly = isInspectionAnomalyNetwork(layer)
        return (
          <li key={layer.id} className="layer-control__item">
            <label>
              <input
                type="checkbox"
                checked={layer.visible}
                onChange={(event) => onVisibilityChange(layer.id, event.target.checked)}
              />
              <span
                className={
                  anomaly
                    ? 'layer-control__swatch layer-control__swatch--anomaly'
                    : 'layer-control__swatch'
                }
                style={anomaly ? undefined : { backgroundColor: layer.color }}
                aria-hidden="true"
              />
              <span className="layer-control__details">
                <strong>{layer.name}</strong>
                <span>{anomaly ? 'vermelho: grave · laranja: demais' : layer.type}</span>
              </span>
              <span
                className={`layer-control__state layer-control__state--${layer.status.kind}`}
              >
                {layer.status.message}
              </span>
            </label>
          </li>
        )
      })}
    </ul>
  )
}
