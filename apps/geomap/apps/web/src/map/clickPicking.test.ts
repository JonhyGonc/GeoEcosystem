import { describe, expect, it } from 'vitest'
import { interpolateByZoom, pickClosest, screenPaths } from './clickPicking'

describe('click picking', () => {
  it('measures to the edge of what is drawn and breaks ties by what is on top', () => {
    const line = { item: 'tubo', paths: [[{ x: 0, y: 0 }, { x: 100, y: 0 }]], halfWidthPx: 2, stackOrder: 3 }
    const band = { item: 'faixa', paths: [[{ x: 0, y: 0 }, { x: 100, y: 0 }]], halfWidthPx: 6, stackOrder: 1 }
    const circle = { item: 'bolinha', paths: [[{ x: 50, y: 0 }]], halfWidthPx: 8, stackOrder: 0 }

    expect(pickClosest({ x: 20, y: 6 }, [line])).toBe('tubo')
    expect(pickClosest({ x: 20, y: 8 }, [line])).toBe(null)
    expect(pickClosest({ x: 20, y: 1 }, [line, band])).toBe('faixa')
    expect(pickClosest({ x: 54, y: 3 }, [line, band, circle])).toBe('bolinha')
    expect(pickClosest({ x: 20, y: 9 }, [line, band])).toBe('faixa')
  })

  it('prefers the nearer centre when two circles both contain the click', () => {
    const left = { item: 'esquerda', paths: [[{ x: 0, y: 0 }]], halfWidthPx: 10, stackOrder: 0 }
    const right = { item: 'direita', paths: [[{ x: 12, y: 0 }]], halfWidthPx: 10, stackOrder: 0 }

    expect(pickClosest({ x: 9, y: 0 }, [left, right])).toBe('direita')
    expect(pickClosest({ x: 3, y: 0 }, [right, left])).toBe('esquerda')
  })

  it('turns geometries into screen paths', () => {
    const project = ([lng, lat]: [number, number]) => ({ x: lng * 2, y: lat * 2 })

    expect(screenPaths({ type: 'Point', coordinates: [1, 2] }, project)).toEqual([[{ x: 2, y: 4 }]])
    expect(screenPaths({ type: 'MultiPoint', coordinates: [[1, 1], [2, 2]] }, project)).toEqual([
      [{ x: 2, y: 2 }],
      [{ x: 4, y: 4 }],
    ])
    expect(screenPaths({ type: 'LineString', coordinates: [[0, 0], [1, 0]] }, project)).toEqual([
      [{ x: 0, y: 0 }, { x: 2, y: 0 }],
    ])
    expect(screenPaths(null, project)).toEqual([])
  })

  it('interpolates widths by zoom like the map style', () => {
    const stops = [[14, 6], [18, 11], [22, 18]] as const

    expect(interpolateByZoom(12, stops)).toBe(6)
    expect(interpolateByZoom(16, stops)).toBe(8.5)
    expect(interpolateByZoom(18, stops)).toBe(11)
    expect(interpolateByZoom(24, stops)).toBe(18)
  })
})
