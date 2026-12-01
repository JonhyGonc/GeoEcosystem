using GeoAutoEngine.Application.GeoMapExport;

namespace GeoAutoEngine.Application.VideoInspection;

/// <summary>Geometria de uma ocorrência da inspeção no mapa do GeoMap (M5.3, DEC-ECO-0004).</summary>
public enum InspectionMapGeometryKind
{
    Point,
    LineString,
    MultiPoint,
}

/// <summary>Onde uma ocorrência fica sobre o tubo, nas coordenadas do desenho.</summary>
/// <param name="Coordinates">Posições na ordem da filmagem (do início da filmagem para o fim).</param>
/// <param name="MeteragesMetres">
/// Metragens usadas, em metros a partir do início da filmagem, já ajustadas à ponta do tubo; uma por ponto
/// (<see cref="InspectionMapGeometryKind.Point"/> e <see cref="InspectionMapGeometryKind.MultiPoint"/>) ou início e
/// fim (<see cref="InspectionMapGeometryKind.LineString"/>).
/// </param>
/// <param name="AdjustedToPipeEnd">Alguma metragem passava do comprimento do tubo e foi trazida para a ponta.</param>
public sealed record InspectionMapPosition(
    Guid OccurrenceId,
    InspectionMapGeometryKind Kind,
    IReadOnlyList<GeoMapCoordinate> Coordinates,
    IReadOnlyList<double> MeteragesMetres,
    bool AdjustedToPipeEnd);

/// <param name="Position"><c>null</c> quando a ocorrência não tem como aparecer no mapa (veja os avisos).</param>
public sealed record InspectionMapPositionResult(
    InspectionMapPosition? Position,
    IReadOnlyList<string> Warnings);

/// <summary>
/// Calcula a posição de cada ocorrência sobre a linha do tubo (M5.3, DEC-ECO-0004, item 1).
/// <list type="bullet">
/// <item>A linha é a mesma que a exportação manda ao GeoMap: arcos já trocados por trechos retos
/// (<see cref="GeoMapArcTessellation.Positions"/>). Assim a anomalia cai em cima do tubo no mapa.</item>
/// <item>A metragem conta do início da filmagem e respeita o sentido da associação (<see cref="InspectionDirection"/>).</item>
/// <item>Ponto e "a partir de" viram ponto; intervalo vira o pedaço do tubo; vários pontos viram vários pontos;
/// trecho inteiro vira o tubo inteiro (decisão do usuário, 30/11/2026).</item>
/// <item>Metragem além do tubo vai para a ponta e fica marcada, sem cancelar a ocorrência.</item>
/// </list>
/// </summary>
public static class InspectionMapPositioner
{
    /// <summary>
    /// Folga, em metros, antes de marcar uma metragem como além do tubo. Cobre a diferença entre o arco
    /// verdadeiro e os trechos retos (até 5 mm por arco) e arredondamentos de campo.
    /// </summary>
    public const double PipeEndToleranceMetres = 0.01;

    private const double Epsilon = 1e-9;

    public static InspectionMapPositionResult Position(
        InspectionOccurrenceSession occurrence,
        IReadOnlyList<GeoMapCoordinate> line,
        InspectionDirection direction,
        double drawingUnitsPerMetre = 1.0)
    {
        ArgumentNullException.ThrowIfNull(occurrence);
        ArgumentNullException.ThrowIfNull(line);
        if (!(drawingUnitsPerMetre > 0) || double.IsInfinity(drawingUnitsPerMetre))
        {
            throw new ArgumentOutOfRangeException(nameof(drawingUnitsPerMetre), "A escala do desenho é inválida.");
        }

        var warnings = new List<string>();
        var chain = Chain.Create(line);
        if (chain is null)
        {
            warnings.Add("O tubo associado não tem comprimento; a ocorrência fica fora do mapa.");
            return Result(null, warnings);
        }

        var context = new Context(chain, direction, drawingUnitsPerMetre, warnings);
        var position = occurrence.LocationMode switch
        {
            InspectionLocationMode.Point or InspectionLocationMode.From =>
                SinglePoint(occurrence, context),
            InspectionLocationMode.MultiPoint => MultiplePoints(occurrence, context),
            InspectionLocationMode.Range => Range(occurrence, context),
            InspectionLocationMode.EntireSection => context.Stretch(occurrence.OccurrenceId, 0, chain.Length, false),
            InspectionLocationMode.NotApplicable => NotPlaced("A ocorrência não tem posição no tubo.", warnings),
            _ => NotPlaced($"Modo de localização não suportado: '{occurrence.WireLocationMode}'.", warnings),
        };
        return Result(position, warnings);
    }

    private static InspectionMapPosition? SinglePoint(InspectionOccurrenceSession occurrence, Context context)
    {
        if (!context.TryDistance(occurrence.Meterage, out var distance, out var adjusted))
        {
            return null;
        }

        return new InspectionMapPosition(
            occurrence.OccurrenceId,
            InspectionMapGeometryKind.Point,
            [context.PointAt(distance)],
            [context.ToMetres(distance)],
            adjusted);
    }

    private static InspectionMapPosition? MultiplePoints(InspectionOccurrenceSession occurrence, Context context)
    {
        if (occurrence.MeteragePoints.Count == 0)
        {
            return NotPlaced("A ocorrência de vários pontos não tem metragens.", context.Warnings);
        }

        var coordinates = new List<GeoMapCoordinate>();
        var meterages = new List<double>();
        var adjusted = false;
        foreach (var meterage in occurrence.MeteragePoints)
        {
            if (!context.TryDistance(meterage, out var distance, out var pointAdjusted))
            {
                continue;
            }

            coordinates.Add(context.PointAt(distance));
            meterages.Add(context.ToMetres(distance));
            adjusted |= pointAdjusted;
        }

        return coordinates.Count == 0
            ? null
            : new InspectionMapPosition(
                occurrence.OccurrenceId,
                InspectionMapGeometryKind.MultiPoint,
                coordinates,
                meterages,
                adjusted);
    }

    private static InspectionMapPosition? Range(InspectionOccurrenceSession occurrence, Context context)
    {
        if (!occurrence.Meterage.HasValue || !occurrence.EndMeterage.HasValue)
        {
            return NotPlaced("O intervalo não tem metragem inicial e final.", context.Warnings);
        }

        if (occurrence.EndMeterage.Value < occurrence.Meterage.Value)
        {
            return NotPlaced("A metragem final do intervalo é menor que a inicial.", context.Warnings);
        }

        if (!context.TryDistance(occurrence.Meterage, out var start, out var startAdjusted) ||
            !context.TryDistance(occurrence.EndMeterage, out var end, out var endAdjusted))
        {
            return null;
        }

        if (end - start <= Epsilon)
        {
            // O intervalo inteiro passou da ponta (ou tem comprimento zero): fica como ponto, para não sumir.
            context.Warnings.Add("O intervalo ficou sem comprimento sobre o tubo; aparece como ponto.");
            return new InspectionMapPosition(
                occurrence.OccurrenceId,
                InspectionMapGeometryKind.Point,
                [context.PointAt(start)],
                [context.ToMetres(start)],
                startAdjusted || endAdjusted);
        }

        return context.Stretch(occurrence.OccurrenceId, start, end, startAdjusted || endAdjusted);
    }

    private static InspectionMapPosition? NotPlaced(string warning, List<string> warnings)
    {
        warnings.Add(warning);
        return null;
    }

    private static InspectionMapPositionResult Result(InspectionMapPosition? position, List<string> warnings) =>
        new(position, Array.AsReadOnly(warnings.ToArray()));

    /// <summary>Distâncias são contadas do início da filmagem, em unidades do desenho.</summary>
    private sealed class Context(
        Chain chain,
        InspectionDirection direction,
        double drawingUnitsPerMetre,
        List<string> warnings)
    {
        public List<string> Warnings => warnings;

        public bool TryDistance(decimal? meterage, out double distance, out bool adjusted)
        {
            distance = 0;
            adjusted = false;
            if (!meterage.HasValue)
            {
                warnings.Add("A metragem da ocorrência não foi informada.");
                return false;
            }

            var metres = (double)meterage.Value;
            if (metres < 0)
            {
                warnings.Add($"Metragem inválida: {meterage.Value} m.");
                return false;
            }

            distance = metres * drawingUnitsPerMetre;
            if (distance > chain.Length)
            {
                if (distance - chain.Length > PipeEndToleranceMetres * drawingUnitsPerMetre)
                {
                    adjusted = true;
                    warnings.Add(
                        $"A metragem {meterage.Value} m passa do tubo ({ToMetres(chain.Length):F2} m); " +
                        "a ocorrência foi colocada na ponta.");
                }

                distance = chain.Length;
            }

            return true;
        }

        public double ToMetres(double distance) => distance / drawingUnitsPerMetre;

        public GeoMapCoordinate PointAt(double inspectionDistance) => chain.PointAt(ToCad(inspectionDistance));

        public InspectionMapPosition Stretch(Guid occurrenceId, double start, double end, bool adjusted) => new(
            occurrenceId,
            InspectionMapGeometryKind.LineString,
            chain.Between(ToCad(start), ToCad(end)),
            [ToMetres(start), ToMetres(end)],
            adjusted);

        private double ToCad(double inspectionDistance) =>
            DirectionResolver.ToCadDistance(inspectionDistance, chain.Length, direction);
    }

    /// <summary>Linha de trechos retos com o comprimento acumulado em cada vértice.</summary>
    private sealed class Chain
    {
        private readonly GeoMapCoordinate[] _points;
        private readonly double[] _stations;

        private Chain(GeoMapCoordinate[] points, double[] stations)
        {
            _points = points;
            _stations = stations;
        }

        public double Length => _stations[^1];

        public static Chain? Create(IReadOnlyList<GeoMapCoordinate> line)
        {
            var points = new List<GeoMapCoordinate>(line.Count);
            var stations = new List<double>(line.Count);
            foreach (var point in line)
            {
                if (!double.IsFinite(point.X) || !double.IsFinite(point.Y))
                {
                    return null;
                }

                if (points.Count == 0)
                {
                    points.Add(point);
                    stations.Add(0);
                    continue;
                }

                var step = Distance(points[^1], point);
                if (step <= Epsilon)
                {
                    continue;
                }

                points.Add(point);
                stations.Add(stations[^1] + step);
            }

            return points.Count < 2 ? null : new Chain([.. points], [.. stations]);
        }

        public GeoMapCoordinate PointAt(double station)
        {
            station = Math.Clamp(station, 0, Length);
            var index = SegmentIndex(station);
            var segmentLength = _stations[index + 1] - _stations[index];
            var fraction = (station - _stations[index]) / segmentLength;
            var from = _points[index];
            var to = _points[index + 1];
            return new GeoMapCoordinate(from.X + ((to.X - from.X) * fraction), from.Y + ((to.Y - from.Y) * fraction));
        }

        /// <summary>Pedaço da linha de <paramref name="from"/> até <paramref name="to"/>, na ordem pedida.</summary>
        public List<GeoMapCoordinate> Between(double from, double to)
        {
            var low = Math.Min(from, to);
            var high = Math.Max(from, to);
            var result = new List<GeoMapCoordinate> { PointAt(low) };
            for (var index = 0; index < _points.Length; index++)
            {
                if (_stations[index] > low + Epsilon && _stations[index] < high - Epsilon)
                {
                    result.Add(_points[index]);
                }
            }

            result.Add(PointAt(high));
            if (from > to)
            {
                result.Reverse();
            }

            return result;
        }

        private int SegmentIndex(double station)
        {
            var index = Array.BinarySearch(_stations, station);
            if (index < 0)
            {
                index = ~index - 1;
            }

            return Math.Clamp(index, 0, _points.Length - 2);
        }

        private static double Distance(GeoMapCoordinate a, GeoMapCoordinate b)
        {
            var dx = b.X - a.X;
            var dy = b.Y - a.Y;
            return Math.Sqrt((dx * dx) + (dy * dy));
        }
    }
}
