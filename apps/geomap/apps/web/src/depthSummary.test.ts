import { describe, expect, it } from 'vitest'
import { summarizeDepthMeasurements } from './depthSummary'

const legacyMeasurements = [
  { ponto: '48', codigo: 'AF0.55', metodo: 'VERTICE', valorM: 0.55, vertice: 2, distanciaInicioM: 28.184 },
  { ponto: '43', codigo: 'AF0.56', metodo: 'VERTICE', valorM: 0.56, vertice: 1, distanciaInicioM: 19.055 },
  { ponto: '46', codigo: 'AF0.54', metodo: 'VERTICE', valorM: 0.54, vertice: 3, distanciaInicioM: 37.278 },
  { ponto: '50', codigo: 'AF0.51', metodo: 'VERTICE', valorM: 0.51, vertice: 4, distanciaInicioM: 49.817 },
  { ponto: '52', codigo: 'AF0.51', metodo: 'VERTICE', valorM: 0.51, vertice: 5, distanciaInicioM: 61.283 },
  { ponto: '55', codigo: 'AF0.51', metodo: 'VERTICE', valorM: 0.51, vertice: 6, distanciaInicioM: 79.28 },
  { ponto: '57', codigo: 'AF0.52', metodo: 'VERTICE', valorM: 0.52, vertice: 7, distanciaInicioM: 95.627 },
]

describe('summarizeDepthMeasurements', () => {
  it('turns the old measurement list into average, first and last depth along the line', () => {
    expect(
      summarizeDepthMeasurements({ cadHandle: 'AE53', medicoesProfundidade: legacyMeasurements }),
    ).toEqual({
      cadHandle: 'AE53',
      profundidadeMediaM: 0.53,
      profundidadeInicialM: 0.56,
      profundidadeFinalM: 0.52,
      quantidadePontosProfundidade: 7,
    })
  })

  it('never replaces a summary that already came with the export', () => {
    expect(
      summarizeDepthMeasurements({
        medicoesProfundidade: legacyMeasurements,
        profundidadeMediaM: 0.6,
        profundidadeFinalM: 0.7,
      }),
    ).toEqual({
      profundidadeMediaM: 0.6,
      profundidadeInicialM: 0.56,
      profundidadeFinalM: 0.7,
      quantidadePontosProfundidade: 7,
    })
  })

  it('leaves properties without the old list untouched and drops an unusable list', () => {
    const current = { profundidadeMediaM: 1.45 }
    expect(summarizeDepthMeasurements(current)).toBe(current)
    expect(summarizeDepthMeasurements({ medicoesProfundidade: [{ valorM: 'x' }] })).toEqual({})
  })
})
