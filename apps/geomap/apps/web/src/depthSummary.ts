// Exportações antigas do GeoAutoEngine (antes de 25/11/2026) mandavam a lista inteira das medições
// em "medicoesProfundidade". O plugin atual manda só o resumo (DEC-ECO-0005): média de todos os
// pontos e a primeira e a última medição ao longo da linha. Aqui a lista antiga vira o mesmo resumo,
// para o painel não mostrar o JSON. Campos de resumo que já vieram prontos nunca são trocados.

const LEGACY_MEASUREMENTS = 'medicoesProfundidade'

interface Measurement {
  readonly value: number
  readonly station: number | null
  readonly order: number
}

export function summarizeDepthMeasurements(
  properties: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const raw = properties[LEGACY_MEASUREMENTS]
  if (!Array.isArray(raw)) return properties

  const measurements = raw
    .map((item, order): Measurement | null => {
      if (typeof item !== 'object' || item === null) return null
      const record = item as Record<string, unknown>
      const value = record.valorM
      if (typeof value !== 'number' || !Number.isFinite(value)) return null
      const station = record.distanciaInicioM
      return {
        value,
        station: typeof station === 'number' && Number.isFinite(station) ? station : null,
        order,
      }
    })
    .filter((measurement): measurement is Measurement => measurement !== null)

  const result: Record<string, unknown> = { ...properties }
  delete result[LEGACY_MEASUREMENTS]
  if (measurements.length === 0) return result

  const ordered = [...measurements].sort(
    (left, right) =>
      (left.station ?? Number.POSITIVE_INFINITY) - (right.station ?? Number.POSITIVE_INFINITY) ||
      left.order - right.order,
  )
  const average = measurements.reduce((sum, item) => sum + item.value, 0) / measurements.length

  fill(result, 'profundidadeMediaM', Math.round(average * 100) / 100)
  fill(result, 'profundidadeInicialM', ordered[0].value)
  fill(result, 'profundidadeFinalM', ordered[ordered.length - 1].value)
  fill(result, 'quantidadePontosProfundidade', measurements.length)
  return result
}

function fill(target: Record<string, unknown>, name: string, value: number) {
  if (typeof target[name] !== 'number') target[name] = value
}
