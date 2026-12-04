import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import { ImportPanel } from './ImportPanel'
import { LayerControl } from './LayerControl'
import { OrthophotoControl, type OrthophotoState } from './OrthophotoControl'
import { readPresentationConfig, type PresentationConfig } from './presentation'
import { ProjectSelector } from './ProjectSelector'
import { SelectionSummary } from './SelectionSummary'
import {
  fetchFeatureDetails,
  type FeatureDetailsState,
} from './api/featureDetails'
import { buildInspectionImageUrl } from './api/inspectionImages'
import {
  fetchFeatureInspection,
  type FeatureInspectionState,
} from './api/featureInspection'
import { fetchOrthophoto } from './api/orthophoto'
import {
  fetchProjectLocation,
  type ProjectLocation,
} from './api/projectExtent'
import {
  chooseInitialProjectId,
  fetchProjects,
  type ProjectCatalogState,
} from './api/projectCatalog'
import { baseMapConfig, buildBaseMapStyle } from './map/baseMap'
import { installDragCursor } from './map/dragCursor'
import {
  buildNetworkCatalogConfig,
  createNetworkLayerViews,
  fetchProjectNetworks,
  installNetworkLayers,
  isInspectionAnomalyNetwork,
  networkConfiguration,
  summarizeNetworkLayers,
  type NetworkConfiguration,
  type NetworkLayerController,
  type NetworkLayerStatus,
  type NetworkLayerView,
  type NetworkMapTarget,
  type NetworkStatus,
  type SelectedNetworkFeature,
} from './map/networkLayer'
import {
  installOrthophoto,
  removeOrthophoto,
  updateOrthophoto,
  type OrthophotoDisplay,
  type OrthophotoMapTarget,
} from './map/orthophotoLayer'
import {
  locateProject,
  type ProjectLocatorTarget,
} from './map/projectLocator'
import './App.css'

interface AppProps {
  readonly configuration?: NetworkConfiguration
  readonly presentation?: PresentationConfig
}

const defaultPresentation = readPresentationConfig(
  import.meta.env,
  typeof window === 'undefined' ? '' : window.location.search,
)

type ProjectLocationState = { readonly projectId: string } & (
  | { readonly kind: 'ready'; readonly location: ProjectLocation }
  | { readonly kind: 'empty' }
  | { readonly kind: 'error'; readonly message: string }
)

const LOADING_LAYERS_STATUS: NetworkStatus = {
  kind: 'loading',
  message: 'Carregando camadas…',
}

function App({
  configuration = networkConfiguration,
  presentation = defaultPresentation,
}: AppProps) {
  const mapContainer = useRef<HTMLDivElement>(null)
  const mapInstance = useRef<NetworkMapTarget>(null)
  const locatorTarget = useRef<ProjectLocatorTarget>(null)
  const layerController = useRef<NetworkLayerController>(null)
  const [styleRevision, setStyleRevision] = useState(0)
  const [projectCatalog, setProjectCatalog] = useState<ProjectCatalogState>({
    kind: 'loading',
  })
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null,
  )
  const [startupProjectId, setStartupProjectId] = useState<string | null>(null)
  const [projectLocation, setProjectLocation] =
    useState<ProjectLocationState | null>(null)
  const [layers, setLayers] = useState<NetworkLayerView[]>([])
  const [networkStatus, setNetworkStatus] =
    useState<NetworkStatus>(LOADING_LAYERS_STATUS)
  const [selectedFeature, setSelectedFeature] =
    useState<SelectedNetworkFeature | null>(null)
  const [featureDetails, setFeatureDetails] = useState<FeatureDetailsState>({
    kind: 'idle',
  })
  const [detailsRevision, setDetailsRevision] = useState(0)
  const [featureInspection, setFeatureInspection] = useState<FeatureInspectionState>({
    kind: 'idle',
  })
  // Importação pelo site (M4.5): cada importação recarrega o catálogo e as redes, e abre o projeto importado.
  const [dataRevision, setDataRevision] = useState(0)
  const importedProjectId = useRef<string | null>(null)
  // Ortofoto do projeto (DEC-035): o arquivo é procurado a cada troca de projeto ou importação.
  const orthophotoTarget = useRef<OrthophotoMapTarget>(null)
  const [orthophoto, setOrthophoto] = useState<
    ({ readonly projectId: string } & { readonly state: OrthophotoState }) | null
  >(null)
  const [orthophotoDisplay, setOrthophotoDisplay] = useState<OrthophotoDisplay>({
    visible: true,
    opacity: 1,
  })
  const orthophotoDisplayRef = useRef(orthophotoDisplay)

  useEffect(() => {
    if (!presentation.enabled) return
    const previousTitle = document.title
    document.title = presentation.clientName
      ? `${presentation.clientName} — ${presentation.companyName}`
      : presentation.companyName
    return () => {
      document.title = previousTitle
    }
  }, [presentation])

  useEffect(() => {
    if (!mapContainer.current) return

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: buildBaseMapStyle(baseMapConfig),
      center: [-48.845, -26.304],
      zoom: 15,
      minZoom: 1,
      maxZoom: 22,
      attributionControl: { compact: false },
    })
    mapInstance.current = map as unknown as NetworkMapTarget
    locatorTarget.current = map as unknown as ProjectLocatorTarget
    orthophotoTarget.current = map as unknown as OrthophotoMapTarget
    const styleSubscription = map.on('style.load', () => {
      setStyleRevision((revision) => revision + 1)
    })
    const removeDragCursor = installDragCursor(map)

    map.addControl(
      new maplibregl.NavigationControl({
        showCompass: true,
        showZoom: true,
        visualizePitch: false,
      }),
      'bottom-right',
    )
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }),
      'bottom-right',
    )

    return () => {
      styleSubscription.unsubscribe()
      removeDragCursor()
      layerController.current?.cleanup()
      layerController.current = null
      mapInstance.current = null
      locatorTarget.current = null
      orthophotoTarget.current = null
      map.remove()
    }
  }, [])

  useEffect(() => {
    if (configuration.kind !== 'ready') return

    const abortController = new AbortController()
    void fetchProjects(configuration.value.apiBaseUrl, abortController.signal)
      .then((projects) => {
        if (abortController.signal.aborted) return
        const imported = importedProjectId.current
        const initialProjectId = chooseInitialProjectId(
          projects,
          imported ?? configuration.value.initialProjectId,
        )
        setProjectCatalog({ kind: 'ready', projects })
        setSelectedProjectId(initialProjectId)
        setStartupProjectId(imported ? null : initialProjectId)
      })
      .catch((error: unknown) => {
        if (abortController.signal.aborted) return
        setProjectCatalog({
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Não foi possível listar os projetos',
        })
      })

    return () => abortController.abort()
  }, [configuration, dataRevision])

  useEffect(() => {
    if (configuration.kind !== 'ready' || !selectedProjectId) return

    const projectId = selectedProjectId
    const abortController = new AbortController()
    void fetchProjectLocation(
      configuration.value.apiBaseUrl,
      projectId,
      abortController.signal,
    )
      .then((location) => {
        if (abortController.signal.aborted) return
        if (!location) {
          setProjectLocation({ projectId, kind: 'empty' })
          return
        }
        setProjectLocation({ projectId, kind: 'ready', location })
        if (locatorTarget.current) locateProject(locatorTarget.current, location)
      })
      .catch((error: unknown) => {
        if (abortController.signal.aborted) return
        setProjectLocation({
          projectId,
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Não foi possível localizar o projeto',
        })
      })

    return () => abortController.abort()
  }, [configuration, selectedProjectId, dataRevision])

  useEffect(() => {
    if (configuration.kind !== 'ready' || !selectedProjectId) return

    const projectId = selectedProjectId
    const abortController = new AbortController()
    void fetchOrthophoto(configuration.value.apiBaseUrl, projectId, abortController.signal)
      .then((info) => {
        if (abortController.signal.aborted) return
        setOrthophoto({ projectId, state: { kind: 'ready', info } })
      })
      .catch((error: unknown) => {
        if (abortController.signal.aborted) return
        setOrthophoto({
          projectId,
          state: {
            kind: 'error',
            message: error instanceof Error ? error.message : 'Não foi possível procurar a ortofoto',
          },
        })
      })

    return () => abortController.abort()
  }, [configuration, selectedProjectId, dataRevision])

  // A ortofoto entra acima do mapa base e abaixo das redes; some ao trocar de projeto.
  const orthophotoInfo =
    orthophoto?.projectId === selectedProjectId && orthophoto.state.kind === 'ready'
      ? orthophoto.state.info
      : null
  const orthophotoInstalled = useRef(false)
  useEffect(() => {
    const map = orthophotoTarget.current
    if (styleRevision === 0 || !map) return
    if (orthophotoInfo?.available) {
      installOrthophoto(map, orthophotoInfo, orthophotoDisplayRef.current)
      orthophotoInstalled.current = true
    } else if (orthophotoInstalled.current) {
      removeOrthophoto(map)
      orthophotoInstalled.current = false
    }
  }, [orthophotoInfo, styleRevision])

  const changeOrthophotoDisplay = (display: OrthophotoDisplay) => {
    orthophotoDisplayRef.current = display
    setOrthophotoDisplay(display)
    if (orthophotoTarget.current && orthophotoInstalled.current) {
      updateOrthophoto(orthophotoTarget.current, display)
    }
  }

  const catalogConfig = useMemo(() => {
    if (configuration.kind !== 'ready' || !selectedProjectId) return null
    return buildNetworkCatalogConfig(
      configuration.value,
      selectedProjectId,
      selectedProjectId === startupProjectId,
    )
  }, [configuration, selectedProjectId, startupProjectId])

  useEffect(() => {
    if (styleRevision === 0 || !mapInstance.current) return

    layerController.current?.cleanup()
    layerController.current = null
    setSelectedFeature(null)
    setFeatureDetails({ kind: 'idle' })
    setFeatureInspection({ kind: 'idle' })
    setLayers([])
    setNetworkStatus(LOADING_LAYERS_STATUS)
    if (!catalogConfig) return

    const abortController = new AbortController()
    const map = mapInstance.current

    void fetchProjectNetworks(catalogConfig, abortController.signal)
      .then((networks) => {
        if (abortController.signal.aborted) return
        const nextLayers = createNetworkLayerViews(
          networks,
          catalogConfig.initialNetworkId,
        )
        setLayers(nextLayers)
        setNetworkStatus(summarizeNetworkLayers(nextLayers))
        if (nextLayers.length === 0) return

        layerController.current = installNetworkLayers(
          map,
          catalogConfig,
          nextLayers,
          (networkId, status) => {
            setLayers((current) =>
              current.map((layer) =>
                layer.id === networkId ? { ...layer, status } : layer,
              ),
            )
          },
          (selection) => {
            setSelectedFeature(selection)
            setFeatureDetails(selection ? { kind: 'loading' } : { kind: 'idle' })
            setFeatureInspection({ kind: 'idle' })
          },
        )
      })
      .catch((error: unknown) => {
        if (abortController.signal.aborted) return
        setNetworkStatus({
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Não foi possível listar as redes',
        })
      })

    return () => {
      abortController.abort()
      layerController.current?.cleanup()
      layerController.current = null
    }
  // dataRevision: depois de uma importação, as redes do mesmo projeto são buscadas de novo.
  }, [catalogConfig, styleRevision, dataRevision])

  useEffect(() => {
    if (!selectedFeature || !catalogConfig) return

    const abortController = new AbortController()
    void fetchFeatureDetails(
      catalogConfig,
      selectedFeature,
      abortController.signal,
    )
      .then((details) => {
        if (abortController.signal.aborted) return
        setFeatureDetails(
          details ? { kind: 'ready', details } : { kind: 'not-found' },
        )
      })
      .catch((error: unknown) => {
        if (abortController.signal.aborted) return
        setFeatureDetails({
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Não foi possível carregar os atributos',
        })
      })

    return () => abortController.abort()
  }, [catalogConfig, detailsRevision, selectedFeature])

  // Vídeo-inspeção do tubo (DEC-038): só para elementos que não são anomalias; falha não esconde os dados do tubo.
  // O estado volta a 'idle' na troca de seleção (callback do mapa), não aqui.
  useEffect(() => {
    if (
      !selectedFeature ||
      !catalogConfig ||
      isInspectionAnomalyNetwork({ type: selectedFeature.networkType })
    ) {
      return
    }

    const abortController = new AbortController()
    void fetchFeatureInspection(catalogConfig, selectedFeature, abortController.signal)
      .then((inspection) => {
        if (abortController.signal.aborted) return
        setFeatureInspection({ kind: 'ready', inspection })
      })
      .catch((error: unknown) => {
        if (abortController.signal.aborted) return
        setFeatureInspection({
          kind: 'error',
          message: error instanceof Error ? error.message : 'Inspeção indisponível',
        })
      })

    return () => abortController.abort()
  }, [catalogConfig, detailsRevision, selectedFeature])

  // A localização guardada só vale para o projeto em que foi obtida; enquanto
  // a do projeto atual não chega, o botão fica em estado de carregamento.
  const currentLocation =
    projectLocation?.projectId === selectedProjectId ? projectLocation : null

  const locateSelectedProject = () => {
    if (currentLocation?.kind !== 'ready' || !locatorTarget.current) return
    locateProject(locatorTarget.current, currentLocation.location)
  }

  const changeProject = (projectId: string) => {
    setStartupProjectId(null)
    setSelectedProjectId(projectId)
  }

  const showImportedProject = (projectId: string) => {
    importedProjectId.current = projectId
    setDataRevision((revision) => revision + 1)
  }

  const changeVisibility = (networkId: string, visible: boolean) => {
    layerController.current?.setVisibility(networkId, visible)
    setLayers((current) =>
      current.map((layer) =>
        layer.id === networkId
          ? { ...layer, visible, status: visibilityStatus(visible) }
          : layer,
      ),
    )
  }

  const changeAllVisibility = (visible: boolean) => {
    for (const layer of layers) {
      layerController.current?.setVisibility(layer.id, visible)
    }
    setLayers((current) =>
      current.map((layer) => ({
        ...layer,
        visible,
        status: visibilityStatus(visible),
      })),
    )
  }

  const displayedNetworkStatus =
    projectCatalogStatus(configuration, projectCatalog) ??
    (layers.length > 0 ? summarizeNetworkLayers(layers) : networkStatus)

  // Na apresentação, a barra de status só aparece quando há algo a avisar.
  const showStatus = !presentation.enabled || displayedNetworkStatus.kind !== 'ready'

  return (
    <main className={presentation.enabled ? 'map-shell map-shell--presentation' : 'map-shell'}>
      <div
        ref={mapContainer}
        className="map-canvas"
        aria-label="Mapa interativo GeoMap"
      />

      <header className="panel topbar">
        {presentation.enabled ? <PresentationHeading presentation={presentation} /> : <Brand />}
        {projectCatalog.kind === 'ready' && selectedProjectId && (
          <>
            <span className="divider" aria-hidden="true" />
            <ProjectSelector
              projects={projectCatalog.projects}
              selectedProjectId={selectedProjectId}
              onProjectChange={changeProject}
              onLocate={locateSelectedProject}
              locateDisabledReason={locateDisabledReason(currentLocation)}
            />
          </>
        )}
        {configuration.kind === 'ready' && !presentation.enabled && (
          <div className="top-actions">
            <ImportPanel
              apiBaseUrl={configuration.value.apiBaseUrl}
              onImported={showImportedProject}
            />
          </div>
        )}
      </header>

      {layers.length > 0 && (
        <LayerControl
          layers={layers}
          onVisibilityChange={changeVisibility}
          onShowAll={() => changeAllVisibility(true)}
          onHideAll={() => changeAllVisibility(false)}
        />
      )}

      {selectedFeature && (
        <SelectionSummary
          selection={selectedFeature}
          detailsState={featureDetails}
          inspectionState={featureInspection}
          photoUrl={
            catalogConfig
              ? (fileName) => buildInspectionImageUrl(catalogConfig.apiBaseUrl, catalogConfig.projectId, fileName)
              : undefined
          }
          presentation={presentation.enabled}
          onClear={() => layerController.current?.clearSelection()}
          onRetry={() => {
            setFeatureDetails({ kind: 'loading' })
            setDetailsRevision((revision) => revision + 1)
          }}
        />
      )}

      <div className="bottom-center">
        {showStatus && (
          <aside
            className={`map-status map-status--${displayedNetworkStatus.kind}`}
            aria-label="Status das redes"
            aria-live="polite"
          >
            <span className="map-status__dot" aria-hidden="true" />
            <span>{displayedNetworkStatus.message}</span>
          </aside>
        )}
        {selectedProjectId && (
          <div className="panel orthophoto-bar">
            <OrthophotoControl
              state={
                orthophoto?.projectId === selectedProjectId
                  ? orthophoto.state
                  : { kind: 'loading' }
              }
              display={orthophotoDisplay}
              onDisplayChange={changeOrthophotoDisplay}
            />
          </div>
        )}
      </div>
    </main>
  )
}

// Marca do visual novo (Figma, 04/12/2026): símbolo, GeoMap e a empresa.
function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <div>
        <h1>GeoMap</h1>
        <small>Geofran Engenharia</small>
      </div>
    </div>
  )
}

function PresentationHeading({
  presentation,
}: {
  readonly presentation: PresentationConfig
}) {
  return (
    <div className="brand brand--presentation">
      {presentation.logoUrl ? (
        <img className="brand__logo" src={presentation.logoUrl} alt={presentation.companyName} />
      ) : (
        <span className="brand-mark" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
      <div>
        <h1>{presentation.clientName ?? 'Cadastro de redes'}</h1>
        <small>
          {!presentation.logoUrl && <span className="brand__company">{presentation.companyName}</span>}
          {!presentation.logoUrl && ' · '}
          {presentation.subtitle ?? 'Cadastro técnico de redes de tubulação'}
        </small>
      </div>
    </div>
  )
}

function locateDisabledReason(
  state: ProjectLocationState | null,
): string | undefined {
  if (!state) return 'Carregando localização do projeto…'
  switch (state.kind) {
    case 'ready':
      return undefined
    case 'empty':
      return 'Projeto sem feições para localizar'
    case 'error':
      return state.message
  }
}

function projectCatalogStatus(
  configuration: NetworkConfiguration,
  projectCatalog: ProjectCatalogState,
): NetworkStatus | null {
  if (configuration.kind === 'invalid') {
    return { kind: 'error', message: configuration.message }
  }
  if (projectCatalog.kind === 'loading') {
    return { kind: 'loading', message: 'Carregando projetos…' }
  }
  if (projectCatalog.kind === 'error') {
    return { kind: 'error', message: projectCatalog.message }
  }
  if (projectCatalog.projects.length === 0) {
    return { kind: 'unconfigured', message: 'Nenhum projeto importado' }
  }
  return null
}

function visibilityStatus(visible: boolean): NetworkLayerStatus {
  return visible
    ? { kind: 'loading', message: 'Carregando…' }
    : { kind: 'hidden', message: 'Oculta' }
}

export default App
