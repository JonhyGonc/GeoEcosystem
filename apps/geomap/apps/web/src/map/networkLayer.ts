import type {
  FilterSpecification,
  LayerSpecification,
  MapGeoJSONFeature,
  SourceSpecification,
} from 'maplibre-gl'
import {
  CLICK_TOLERANCE_PX,
  interpolateByZoom,
  pickClosest,
  screenPaths,
  type ClickCandidate,
  type ClickGeometry,
  type ZoomStops,
} from './clickPicking'

export const NETWORK_SOURCE_LAYER = 'network_features'
export const NETWORK_MIN_ZOOM = 14
export const NETWORK_MAX_ZOOM = 22

const NETWORK_SOURCE_PREFIX = 'geomap-network-source-'
const NETWORK_LAYER_PREFIX = 'geomap-network-lines-'
const NETWORK_SELECTION_LAYER_PREFIX = 'geomap-network-selection-'
const NETWORK_POINT_LAYER_PREFIX = 'geomap-network-points-'
const NETWORK_POINT_SELECTION_LAYER_PREFIX = 'geomap-network-point-selection-'
const SELECTION_COLOR = '#ffd84d'

// Anomalias da vídeo-inspeção (M5.5, DEC-ECO-0004 item 5): rede gerada pelo GeoAutoEngine, desenhada
// diferente das redes de tubulação, por cima delas, em vermelho quando grave e laranja nas demais.
// O campo `severe` vem do tile (propriedade `grave` da feição).
export const INSPECTION_ANOMALY_NETWORK_TYPE = 'inspection-anomalies'
export const ANOMALY_SEVERE_COLOR = '#d62828'
export const ANOMALY_COLOR = '#f08c00'

export function isInspectionAnomalyNetwork(network: { readonly type: string }): boolean {
  return network.type.trim().toLowerCase() === INSPECTION_ANOMALY_NETWORK_TYPE
}

// Camadas de círculo desenham um círculo em cada vértice de qualquer geometria;
// por isso elas só recebem os blocos (Point/MultiPoint). Camadas de linha já
// ignoram pontos naturalmente.
const POINT_GEOMETRY_FILTER: FilterSpecification = [
  'match',
  ['geometry-type'],
  ['Point', 'MultiPoint'],
  true,
  false,
]
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const NETWORK_COLORS = [
  '#d94a32',
  '#167c80',
  '#7257a6',
  '#bd7423',
  '#3976ad',
  '#a33f68',
  '#4d7d38',
  '#8c5a3c',
] as const

export interface NetworkEnvironment {
  readonly VITE_GEOMAP_API_BASE_URL?: string
  readonly VITE_GEOMAP_NETWORK_ID?: string
  readonly VITE_GEOMAP_PROJECT_ID?: string
}

export interface GeoMapConfig {
  readonly apiBaseUrl: string
  readonly initialNetworkId?: string
  readonly initialProjectId?: string
}

export interface NetworkCatalogConfig {
  readonly apiBaseUrl: string
  readonly initialNetworkId?: string
  readonly projectId: string
}

export interface NetworkDefinition {
  readonly id: string
  readonly name: string
  readonly type: string
  /** Cor da layer no CAD (`#RRGGBB`), quando o contrato de origem a informa. */
  readonly color?: string
}

export interface NetworkCatalogResponse {
  readonly projectId: string
  readonly networks: readonly NetworkDefinition[]
}

export type NetworkConfiguration =
  | { readonly kind: 'ready'; readonly value: GeoMapConfig }
  | { readonly kind: 'invalid'; readonly message: string }

export type NetworkLayerStatus =
  | { readonly kind: 'loading'; readonly message: string }
  | { readonly kind: 'ready'; readonly message: string }
  | { readonly kind: 'empty'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'zoom-required'; readonly message: string }
  | { readonly kind: 'hidden'; readonly message: string }

export interface NetworkLayerView extends NetworkDefinition {
  readonly color: string
  readonly status: NetworkLayerStatus
  readonly visible: boolean
}

export type NetworkStatus =
  | { readonly kind: 'loading'; readonly message: string }
  | { readonly kind: 'ready'; readonly message: string }
  | { readonly kind: 'empty'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'zoom-required'; readonly message: string }
  | { readonly kind: 'unconfigured'; readonly message: string }

interface NetworkMapEvent {
  readonly isSourceLoaded?: boolean
  readonly point?: { readonly x: number; readonly y: number }
  readonly sourceId?: string
}

interface NetworkMapSubscription {
  unsubscribe(): void
}

export interface NetworkMapTarget {
  addLayer(layer: LayerSpecification): unknown
  addSource(id: string, source: SourceSpecification): unknown
  getLayer(id: string): unknown
  getSource(id: string): unknown
  getZoom(): number
  on(
    event:
      | 'click'
      | 'error'
      | 'idle'
      | 'movestart'
      | 'sourcedata'
      | 'sourcedataloading',
    listener: (event: NetworkMapEvent) => void,
  ): NetworkMapSubscription
  /** Coordenada (lng, lat) em pixels de tela; usado para medir o clique. */
  project?(lngLat: [number, number]): { readonly x: number; readonly y: number }
  queryRenderedFeatures(
    geometryOrOptions:
      | { readonly x: number; readonly y: number }
      | [[number, number], [number, number]]
      | { layers: string[] },
    options?: { layers: string[] },
  ): MapGeoJSONFeature[]
  removeLayer(id: string): unknown
  removeSource(id: string): unknown
  setLayoutProperty(
    layerId: string,
    name: 'visibility',
    value: 'none' | 'visible',
  ): unknown
  setFilter(layerId: string, filter: FilterSpecification): unknown
}

export interface SelectedNetworkFeature {
  readonly color: string
  readonly featureId: string
  readonly networkId: string
  readonly networkName: string
  readonly networkType: string
}

export interface NetworkLayerController {
  clearSelection(): void
  cleanup(): void
  setVisibility(networkId: string, visible: boolean): void
}

export function loadNetworkConfiguration(
  environment: NetworkEnvironment,
): NetworkConfiguration {
  const initialProjectId = environment.VITE_GEOMAP_PROJECT_ID?.trim() || undefined
  const initialNetworkId = environment.VITE_GEOMAP_NETWORK_ID?.trim() || undefined

  if (
    (initialProjectId && !UUID_PATTERN.test(initialProjectId)) ||
    (initialNetworkId && !UUID_PATTERN.test(initialNetworkId))
  ) {
    return {
      kind: 'invalid',
      message: 'Projeto ou rede inicial possui identificador inválido',
    }
  }

  try {
    return {
      kind: 'ready',
      value: {
        apiBaseUrl: normalizeApiBaseUrl(environment.VITE_GEOMAP_API_BASE_URL),
        initialProjectId,
        initialNetworkId,
      },
    }
  } catch (error) {
    return {
      kind: 'invalid',
      message: error instanceof Error ? error.message : 'Configuração inválida',
    }
  }
}

export const networkConfiguration = loadNetworkConfiguration(import.meta.env)

export function buildNetworkCatalogConfig(
  config: GeoMapConfig,
  projectId: string,
  applyInitialNetwork: boolean,
): NetworkCatalogConfig {
  return {
    apiBaseUrl: config.apiBaseUrl,
    projectId,
    initialNetworkId: applyInitialNetwork ? config.initialNetworkId : undefined,
  }
}

export function buildNetworkCatalogUrl(config: NetworkCatalogConfig): string {
  return `${config.apiBaseUrl}/projects/${encodeURIComponent(config.projectId)}/networks`
}

export async function fetchProjectNetworks(
  config: NetworkCatalogConfig,
  signal?: AbortSignal,
): Promise<readonly NetworkDefinition[]> {
  const response = await fetch(buildNetworkCatalogUrl(config), {
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) {
    throw new Error(`Catálogo de redes indisponível (${response.status})`)
  }

  const payload: unknown = await response.json()
  return validateNetworkCatalog(payload, config.projectId).networks
}

export function createNetworkLayerViews(
  networks: readonly NetworkDefinition[],
  initialNetworkId?: string,
): NetworkLayerView[] {
  const selectOne =
    initialNetworkId && networks.some(({ id }) => id === initialNetworkId)
  return networks.map((network) => {
    const visible = !selectOne || network.id === initialNetworkId
    return {
      ...network,
      color: isInspectionAnomalyNetwork(network) ? ANOMALY_SEVERE_COLOR : colorForNetwork(network),
      visible,
      status: visible
        ? { kind: 'loading', message: 'Carregando…' }
        : { kind: 'hidden', message: 'Oculta' },
    }
  })
}

export function buildNetworkSourceId(networkId: string): string {
  return `${NETWORK_SOURCE_PREFIX}${networkId}`
}

export function buildNetworkLayerId(networkId: string): string {
  return `${NETWORK_LAYER_PREFIX}${networkId}`
}

export function buildNetworkPointLayerId(networkId: string): string {
  return `${NETWORK_POINT_LAYER_PREFIX}${networkId}`
}

export function buildNetworkPointSelectionLayerId(networkId: string): string {
  return `${NETWORK_POINT_SELECTION_LAYER_PREFIX}${networkId}`
}

/** Camadas de uma rede na ordem em que são adicionadas ao mapa. */
export function networkLayerIds(networkId: string): string[] {
  return [
    buildNetworkLayerId(networkId),
    buildNetworkPointLayerId(networkId),
    buildNetworkSelectionLayerId(networkId),
    buildNetworkPointSelectionLayerId(networkId),
  ]
}

export function buildNetworkSelectionLayerId(networkId: string): string {
  return `${NETWORK_SELECTION_LAYER_PREFIX}${networkId}`
}

export function buildNetworkTileUrl(
  config: NetworkCatalogConfig,
  networkId: string,
): string {
  return `${config.apiBaseUrl}/projects/${encodeURIComponent(config.projectId)}/networks/${encodeURIComponent(networkId)}/tiles/{z}/{x}/{y}.mvt`
}

export function buildNetworkSource(
  config: NetworkCatalogConfig,
  networkId: string,
): SourceSpecification {
  return {
    type: 'vector',
    tiles: [buildNetworkTileUrl(config, networkId)],
    minzoom: NETWORK_MIN_ZOOM,
    maxzoom: NETWORK_MAX_ZOOM,
  }
}

// Larguras do desenho, as mesmas do estilo abaixo, para medir o clique até a borda (DEC-038).
const ANOMALY_BAND_WIDTH: ZoomStops = [[NETWORK_MIN_ZOOM, 6], [18, 11], [NETWORK_MAX_ZOOM, 18]]
const NETWORK_LINE_WIDTH: ZoomStops = [[NETWORK_MIN_ZOOM, 2], [18, 4], [NETWORK_MAX_ZOOM, 7]]
const ANOMALY_CIRCLE_RADIUS: ZoomStops = [[NETWORK_MIN_ZOOM, 5], [18, 8], [NETWORK_MAX_ZOOM, 12]]
const NETWORK_CIRCLE_RADIUS: ZoomStops = [[NETWORK_MIN_ZOOM, 3], [18, 6], [NETWORK_MAX_ZOOM, 10]]

/**
 * Meia largura em pixels e ordem na tela (0 = por cima) de uma camada, para escolher o elemento clicado
 * (DEC-038): círculo de anomalia, faixa de anomalia, peça e, por baixo, o tubo.
 */
export function clickShape(
  network: Pick<NetworkLayerView, 'id' | 'type'>,
  layerId: string,
  zoom: number,
): { readonly halfWidthPx: number; readonly stackOrder: number } {
  const anomaly = isInspectionAnomalyNetwork(network)
  const isLine = layerId === buildNetworkLayerId(network.id)
  if (anomaly) {
    return isLine
      ? { halfWidthPx: interpolateByZoom(zoom, ANOMALY_BAND_WIDTH) / 2, stackOrder: 1 }
      : { halfWidthPx: interpolateByZoom(zoom, ANOMALY_CIRCLE_RADIUS) + 2, stackOrder: 0 }
  }
  return isLine
    ? { halfWidthPx: interpolateByZoom(zoom, NETWORK_LINE_WIDTH) / 2, stackOrder: 3 }
    : { halfWidthPx: interpolateByZoom(zoom, NETWORK_CIRCLE_RADIUS) + 1, stackOrder: 2 }
}

export function buildNetworkLayer(
  network: NetworkLayerView,
): LayerSpecification {
  return {
    id: buildNetworkLayerId(network.id),
    type: 'line',
    source: buildNetworkSourceId(network.id),
    'source-layer': NETWORK_SOURCE_LAYER,
    minzoom: NETWORK_MIN_ZOOM,
    layout: {
      'line-cap': 'round',
      'line-join': 'round',
      visibility: network.visible ? 'visible' : 'none',
    },
    paint: isInspectionAnomalyNetwork(network)
      ? {
          // Trecho destacado: faixa larga e semitransparente por cima do tubo, que continua visível.
          'line-color': ['case', ['==', ['get', 'severe'], true], ANOMALY_SEVERE_COLOR, ANOMALY_COLOR],
          'line-opacity': 0.55,
          'line-width': ['interpolate', ['linear'], ['zoom'], NETWORK_MIN_ZOOM, 6, 18, 11, NETWORK_MAX_ZOOM, 18],
        }
      : {
          'line-color': network.color,
          'line-opacity': 0.94,
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            NETWORK_MIN_ZOOM,
            2,
            18,
            4,
            NETWORK_MAX_ZOOM,
            7,
          ],
        },
  }
}

export function buildNetworkPointLayer(
  network: NetworkLayerView,
): LayerSpecification {
  return {
    id: buildNetworkPointLayerId(network.id),
    type: 'circle',
    source: buildNetworkSourceId(network.id),
    'source-layer': NETWORK_SOURCE_LAYER,
    minzoom: NETWORK_MIN_ZOOM,
    filter: POINT_GEOMETRY_FILTER,
    layout: {
      visibility: network.visible ? 'visible' : 'none',
    },
    paint: isInspectionAnomalyNetwork(network)
      ? {
          'circle-color': ['case', ['==', ['get', 'severe'], true], ANOMALY_SEVERE_COLOR, ANOMALY_COLOR],
          'circle-radius': ['interpolate', ['linear'], ['zoom'], NETWORK_MIN_ZOOM, 5, 18, 8, NETWORK_MAX_ZOOM, 12],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-opacity': 1,
        }
      : {
          'circle-color': network.color,
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            NETWORK_MIN_ZOOM,
            3,
            18,
            6,
            NETWORK_MAX_ZOOM,
            10,
          ],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1,
          'circle-opacity': 0.95,
        },
  }
}

export function buildNetworkPointSelectionLayer(
  network: NetworkLayerView,
): LayerSpecification {
  return {
    id: buildNetworkPointSelectionLayerId(network.id),
    type: 'circle',
    source: buildNetworkSourceId(network.id),
    'source-layer': NETWORK_SOURCE_LAYER,
    minzoom: NETWORK_MIN_ZOOM,
    filter: pointSelectionFilter(emptySelectionFilter()),
    layout: {
      visibility: network.visible ? 'visible' : 'none',
    },
    paint: {
      'circle-color': SELECTION_COLOR,
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        NETWORK_MIN_ZOOM,
        6,
        18,
        9,
        NETWORK_MAX_ZOOM,
        14,
      ],
      'circle-stroke-color': '#12364a',
      'circle-stroke-width': 2,
    },
  }
}

export function buildNetworkSelectionLayer(
  network: NetworkLayerView,
): LayerSpecification {
  return {
    id: buildNetworkSelectionLayerId(network.id),
    type: 'line',
    source: buildNetworkSourceId(network.id),
    'source-layer': NETWORK_SOURCE_LAYER,
    minzoom: NETWORK_MIN_ZOOM,
    filter: emptySelectionFilter(),
    layout: {
      'line-cap': 'round',
      'line-join': 'round',
      visibility: network.visible ? 'visible' : 'none',
    },
    paint: {
      'line-color': SELECTION_COLOR,
      'line-opacity': 1,
      'line-width': [
        'interpolate',
        ['linear'],
        ['zoom'],
        NETWORK_MIN_ZOOM,
        6,
        18,
        9,
        NETWORK_MAX_ZOOM,
        13,
      ],
    },
  }
}

export function installNetworkLayers(
  map: NetworkMapTarget,
  config: NetworkCatalogConfig,
  networks: readonly NetworkLayerView[],
  updateStatus: (networkId: string, status: NetworkLayerStatus) => void,
  updateSelection: (selection: SelectedNetworkFeature | null) => void = () => {},
): NetworkLayerController {
  const visibility = new Map(
    networks.map((network) => [network.id, network.visible]),
  )
  const sourceToNetwork = new Map(
    networks.map((network) => [buildNetworkSourceId(network.id), network.id]),
  )
  const networkErrors = new Set<string>()
  const layerToNetwork = new Map(
    networks.flatMap((network) => [
      [buildNetworkLayerId(network.id), network] as const,
      [buildNetworkPointLayerId(network.id), network] as const,
    ]),
  )
  let selectedFeature: SelectedNetworkFeature | null = null

  // As anomalias vão por último, para ficarem por cima das redes de tubulação.
  const drawingOrder = [...networks].sort(
    (left, right) => Number(isInspectionAnomalyNetwork(left)) - Number(isInspectionAnomalyNetwork(right)),
  )
  for (const network of drawingOrder) {
    map.addSource(
      buildNetworkSourceId(network.id),
      buildNetworkSource(config, network.id),
    )
    map.addLayer(buildNetworkLayer(network))
    map.addLayer(buildNetworkPointLayer(network))
    map.addLayer(buildNetworkSelectionLayer(network))
    map.addLayer(buildNetworkPointSelectionLayer(network))
  }

  const applySelection = (selection: SelectedNetworkFeature | null) => {
    selectedFeature = selection
    for (const network of networks) {
      const filter =
        selection?.networkId === network.id
          ? selectedFeatureFilter(selection.featureId)
          : emptySelectionFilter()
      map.setFilter(buildNetworkSelectionLayerId(network.id), filter)
      map.setFilter(
        buildNetworkPointSelectionLayerId(network.id),
        pointSelectionFilter(filter),
      )
    }
    updateSelection(selection)
  }

  const updateVisibleState = (network: NetworkLayerView) => {
    if (!visibility.get(network.id) || networkErrors.has(network.id)) return
    if (map.getZoom() < NETWORK_MIN_ZOOM) {
      updateStatus(network.id, {
        kind: 'zoom-required',
        message: `Zoom ${NETWORK_MIN_ZOOM}+`,
      })
      return
    }

    const features = map.queryRenderedFeatures({
      layers: [buildNetworkLayerId(network.id), buildNetworkPointLayerId(network.id)],
    })
    updateStatus(
      network.id,
      features.length > 0
        ? { kind: 'ready', message: 'Visível' }
        : { kind: 'empty', message: 'Sem feições nesta área' },
    )
  }
  const updateVisibleStates = () => {
    for (const network of networks) updateVisibleState(network)
  }

  const loadingSubscription = map.on('sourcedataloading', (event) => {
    const networkId = event.sourceId && sourceToNetwork.get(event.sourceId)
    if (networkId && visibility.get(networkId)) {
      networkErrors.delete(networkId)
      updateStatus(networkId, { kind: 'loading', message: 'Carregando…' })
    }
  })
  const dataSubscription = map.on('sourcedata', (event) => {
    const networkId = event.sourceId && sourceToNetwork.get(event.sourceId)
    if (networkId && visibility.get(networkId) && event.isSourceLoaded) {
      const network = networks.find(({ id }) => id === networkId)
      if (network) updateVisibleState(network)
    }
  })
  const idleSubscription = map.on('idle', updateVisibleStates)
  const moveSubscription = map.on('movestart', () => {
    for (const network of networks) {
      if (!visibility.get(network.id)) continue
      networkErrors.delete(network.id)
      updateStatus(
        network.id,
        map.getZoom() < NETWORK_MIN_ZOOM
          ? { kind: 'zoom-required', message: `Zoom ${NETWORK_MIN_ZOOM}+` }
          : { kind: 'loading', message: 'Carregando…' },
      )
    }
  })
  const errorSubscription = map.on('error', (event) => {
    const networkId = event.sourceId && sourceToNetwork.get(event.sourceId)
    if (networkId && visibility.get(networkId)) {
      networkErrors.add(networkId)
      updateStatus(networkId, { kind: 'error', message: 'Falha ao carregar' })
    }
  })
  const clickSubscription = map.on('click', (event) => {
    if (!event.point) {
      applySelection(null)
      return
    }
    const visibleLayerIds = networks
      .filter((network) => visibility.get(network.id))
      .flatMap((network) => [
        buildNetworkLayerId(network.id),
        buildNetworkPointLayerId(network.id),
      ])
    if (visibleLayerIds.length === 0) {
      applySelection(null)
      return
    }

    // O elemento desenhado mais perto do ponteiro (DEC-038), procurado com uma folga em volta do clique.
    const { x, y } = event.point
    const zoom = map.getZoom()
    const project = map.project?.bind(map)
    const candidates: ClickCandidate<MapGeoJSONFeature>[] = []
    for (const feature of map.queryRenderedFeatures(
      [
        [x - CLICK_TOLERANCE_PX, y - CLICK_TOLERANCE_PX],
        [x + CLICK_TOLERANCE_PX, y + CLICK_TOLERANCE_PX],
      ],
      { layers: visibleLayerIds },
    )) {
      const featureId = feature.properties?.id
      const owner = layerToNetwork.get(feature.layer.id)
      if (!owner || typeof featureId !== 'string' || !UUID_PATTERN.test(featureId)) continue
      candidates.push({
        item: feature,
        // Sem projeção (testes antigos), todos contam como sob o ponteiro e vale a ordem na tela.
        paths: project ? screenPaths(feature.geometry as unknown as ClickGeometry, project) : [[{ x, y }]],
        ...clickShape(owner, feature.layer.id, zoom),
      })
    }
    const match = pickClosest({ x, y }, candidates)
    if (!match) {
      applySelection(null)
      return
    }

    const network = layerToNetwork.get(match.layer.id)
    const featureId = match.properties?.id
    if (!network || typeof featureId !== 'string') {
      applySelection(null)
      return
    }
    applySelection({
      color: network.color,
      featureId,
      networkId: network.id,
      networkName: network.name,
      networkType: network.type,
    })
  })

  if (map.getZoom() < NETWORK_MIN_ZOOM) updateVisibleStates()

  return {
    clearSelection() {
      applySelection(null)
    },
    setVisibility(networkId, visible) {
      if (!visibility.has(networkId)) return
      visibility.set(networkId, visible)
      networkErrors.delete(networkId)
      for (const layerId of networkLayerIds(networkId)) {
        map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none')
      }
      if (!visible && selectedFeature?.networkId === networkId) {
        applySelection(null)
      }
      updateStatus(
        networkId,
        visible
          ? map.getZoom() < NETWORK_MIN_ZOOM
            ? { kind: 'zoom-required', message: `Zoom ${NETWORK_MIN_ZOOM}+` }
            : { kind: 'loading', message: 'Carregando…' }
          : { kind: 'hidden', message: 'Oculta' },
      )
    },
    cleanup() {
      loadingSubscription.unsubscribe()
      dataSubscription.unsubscribe()
      idleSubscription.unsubscribe()
      moveSubscription.unsubscribe()
      errorSubscription.unsubscribe()
      clickSubscription.unsubscribe()
      for (const network of [...networks].reverse()) {
        const sourceId = buildNetworkSourceId(network.id)
        for (const layerId of networkLayerIds(network.id).reverse()) {
          if (map.getLayer(layerId)) map.removeLayer(layerId)
        }
        if (map.getSource(sourceId)) map.removeSource(sourceId)
      }
    },
  }
}

function emptySelectionFilter(): FilterSpecification {
  return ['==', ['get', 'id'], '']
}

function selectedFeatureFilter(featureId: string): FilterSpecification {
  return ['==', ['get', 'id'], featureId]
}

function pointSelectionFilter(filter: FilterSpecification): FilterSpecification {
  return ['all', POINT_GEOMETRY_FILTER, filter] as FilterSpecification
}

export function summarizeNetworkLayers(
  networks: readonly NetworkLayerView[],
): NetworkStatus {
  if (networks.length === 0) {
    return { kind: 'empty', message: 'Este projeto não possui redes' }
  }
  const visible = networks.filter((network) => network.visible)
  if (visible.length === 0) {
    return { kind: 'empty', message: 'Todas as redes estão ocultas' }
  }
  if (visible.some((network) => network.status.kind === 'error')) {
    return { kind: 'error', message: 'Uma ou mais redes falharam' }
  }
  if (visible.some((network) => network.status.kind === 'loading')) {
    return { kind: 'loading', message: 'Carregando redes…' }
  }
  if (visible.every((network) => network.status.kind === 'zoom-required')) {
    return {
      kind: 'zoom-required',
      message: `Aproxime até o zoom ${NETWORK_MIN_ZOOM}`,
    }
  }
  if (visible.every((network) => network.status.kind === 'empty')) {
    return { kind: 'empty', message: 'Nenhuma feição visível nesta área' }
  }
  return {
    kind: 'ready',
    message: `${visible.length} de ${networks.length} redes visíveis`,
  }
}

function validateNetworkCatalog(
  payload: unknown,
  projectId: string,
): NetworkCatalogResponse {
  if (
    !isRecord(payload) ||
    payload.projectId !== projectId ||
    !Array.isArray(payload.networks)
  ) {
    throw new Error('Resposta inválida do catálogo de redes')
  }

  const ids = new Set<string>()
  const networks = payload.networks.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !UUID_PATTERN.test(item.id) ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      typeof item.type !== 'string' ||
      !item.type.trim() ||
      ids.has(item.id)
    ) {
      throw new Error('Resposta inválida do catálogo de redes')
    }
    const color = item.color
    if (
      color !== undefined &&
      color !== null &&
      (typeof color !== 'string' || !HEX_COLOR_PATTERN.test(color))
    ) {
      throw new Error('Resposta inválida do catálogo de redes')
    }
    ids.add(item.id)
    return {
      id: item.id,
      name: item.name.trim(),
      type: item.type.trim(),
      ...(typeof color === 'string' ? { color: color.toUpperCase() } : {}),
    }
  })

  return { projectId, networks }
}

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i

function colorForNetwork(network: NetworkDefinition): string {
  if (network.color) return network.color

  let hash = 0
  for (const character of `${network.type}:${network.id}`) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  }
  return NETWORK_COLORS[hash % NETWORK_COLORS.length]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function normalizeApiBaseUrl(value: string | undefined): string {
  const normalized = value?.trim() || '/api'
  if (normalized.startsWith('/')) {
    if (normalized.includes('?') || normalized.includes('#')) {
      throw new Error('A URL da API não pode conter consulta ou fragmento')
    }
    return normalized.replace(/\/+$/, '') || '/api'
  }

  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    throw new Error('A URL da API é inválida')
  }

  const localHttp =
    parsed.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
  if (parsed.protocol !== 'https:' && !localHttp) {
    throw new Error('A URL da API deve usar HTTPS ou HTTP local')
  }
  if (parsed.search || parsed.hash) {
    throw new Error('A URL da API não pode conter consulta ou fragmento')
  }

  return normalized.replace(/\/+$/, '')
}
