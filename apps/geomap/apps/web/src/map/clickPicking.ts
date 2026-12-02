type Position = readonly number[]

/** Geometria GeoJSON das feições do mapa; tipo próprio para não depender de '@types/geojson'. */
export type ClickGeometry =
  | { readonly type: 'Point'; readonly coordinates: Position }
  | { readonly type: 'MultiPoint' | 'LineString'; readonly coordinates: readonly Position[] }
  | { readonly type: 'MultiLineString' | 'Polygon'; readonly coordinates: readonly (readonly Position[])[] }
  | { readonly type: 'MultiPolygon'; readonly coordinates: readonly (readonly (readonly Position[])[])[] }
  | { readonly type: 'GeometryCollection'; readonly geometries: readonly ClickGeometry[] }

/**
 * Escolha do elemento clicado (DEC-038, 02/12/2026, depois do teste do usuário): vale o que está desenhado mais
 * perto do ponteiro, medido em pixels até a borda do desenho (raio do círculo, meia largura da linha). Empate
 * (clique dentro de mais de um desenho) fica com o que está por cima na tela; depois, com o centro mais perto.
 */
export interface ScreenPoint {
  readonly x: number
  readonly y: number
}

export interface ClickCandidate<T> {
  readonly item: T
  /** Caminhos em pixels de tela: um ponto sozinho é um caminho de um vértice. */
  readonly paths: readonly (readonly ScreenPoint[])[]
  /** Raio do círculo ou meia largura da linha, em pixels. */
  readonly halfWidthPx: number
  /** Ordem na tela: 0 é o que fica por cima. */
  readonly stackOrder: number
}

/** Folga do clique além da borda do desenho. */
export const CLICK_TOLERANCE_PX = 5

export type ZoomStops = readonly (readonly [number, number])[]

export function pickClosest<T>(
  click: ScreenPoint,
  candidates: readonly ClickCandidate<T>[],
  tolerancePx = CLICK_TOLERANCE_PX,
): T | null {
  let best: { item: T; edge: number; stackOrder: number; centre: number } | null = null
  for (const candidate of candidates) {
    const centre = distanceToPaths(click, candidate.paths)
    if (!Number.isFinite(centre)) continue
    const edge = Math.max(0, centre - candidate.halfWidthPx)
    if (edge > tolerancePx) continue
    if (
      !best ||
      edge < best.edge ||
      (edge === best.edge && candidate.stackOrder < best.stackOrder) ||
      (edge === best.edge && candidate.stackOrder === best.stackOrder && centre < best.centre)
    ) {
      best = { item: candidate.item, edge, stackOrder: candidate.stackOrder, centre }
    }
  }
  return best?.item ?? null
}

/** Coordenadas da geometria GeoJSON em caminhos de tela. */
export function screenPaths(
  geometry: ClickGeometry | null | undefined,
  project: (coordinate: [number, number]) => ScreenPoint,
): ScreenPoint[][] {
  if (!geometry) return []
  const toScreen = (positions: readonly Position[]): ScreenPoint[] =>
    positions.map((position: Position) => project([position[0], position[1]]))
  switch (geometry.type) {
    case 'Point':
      return [toScreen([geometry.coordinates])]
    case 'MultiPoint':
      return geometry.coordinates.map((position: Position) => toScreen([position]))
    case 'LineString':
      return [toScreen(geometry.coordinates)]
    case 'MultiLineString':
    case 'Polygon':
      return geometry.coordinates.map((path: readonly Position[]) => toScreen(path))
    case 'MultiPolygon':
      return geometry.coordinates.flatMap((polygon: readonly (readonly Position[])[]) =>
        polygon.map((path: readonly Position[]) => toScreen(path)),
      )
    case 'GeometryCollection':
      return geometry.geometries.flatMap((part: ClickGeometry) => screenPaths(part, project))
    default:
      return []
  }
}

/** Valor de um "interpolate linear" do MapLibre por zoom, com os mesmos pontos do estilo. */
export function interpolateByZoom(zoom: number, stops: ZoomStops): number {
  if (stops.length === 0) return 0
  if (zoom <= stops[0][0]) return stops[0][1]
  for (let index = 1; index < stops.length; index++) {
    const [zoomAfter, valueAfter] = stops[index]
    if (zoom <= zoomAfter) {
      const [zoomBefore, valueBefore] = stops[index - 1]
      return valueBefore + ((valueAfter - valueBefore) * (zoom - zoomBefore)) / (zoomAfter - zoomBefore)
    }
  }
  return stops[stops.length - 1][1]
}

function distanceToPaths(click: ScreenPoint, paths: readonly (readonly ScreenPoint[])[]): number {
  let best = Number.POSITIVE_INFINITY
  for (const path of paths) {
    if (path.length === 1) {
      best = Math.min(best, Math.hypot(click.x - path[0].x, click.y - path[0].y))
      continue
    }
    for (let index = 1; index < path.length; index++) {
      best = Math.min(best, distanceToSegment(click, path[index - 1], path[index]))
    }
  }
  return best
}

function distanceToSegment(point: ScreenPoint, start: ScreenPoint, end: ScreenPoint): number {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared))
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy))
}
