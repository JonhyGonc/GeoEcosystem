namespace GeoAutoEngine.Application.VideoInspection;

public sealed record InspectionCoveragePlan(
    double GeometryLength,
    double InspectedLength,
    double RemainingLength,
    double SplitCadDistance,
    bool RequiresBreak,
    bool IsFullyInspected);

public static class InspectionCoveragePlanner
{
    public const double Tolerance = 1e-6;

    public static InspectionCoveragePlan Create(
        decimal? investigatedMeters,
        double geometryLength,
        InspectionDirection direction,
        IReadOnlyList<PositionedInspectionEvent>? positionedEvents = null)
    {
        if (double.IsNaN(geometryLength) || double.IsInfinity(geometryLength) || geometryLength < 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(geometryLength),
                "O comprimento da geometria deve ser finito e não negativo.");
        }

        var reportedLength = investigatedMeters.HasValue
            ? (double)investigatedMeters.Value
            : 0.0;
        if (double.IsNaN(reportedLength) || double.IsInfinity(reportedLength))
        {
            throw new InvalidOperationException("A metragem inspecionada possui valor inválido.");
        }

        var positionedLength = FarthestValidInspectionDistance(positionedEvents);
        var requestedLength = Math.Max(0.0, Math.Max(reportedLength, positionedLength));
        var inspectedLength = Math.Min(requestedLength, geometryLength);
        var remainingLength = Math.Max(0.0, geometryLength - inspectedLength);
        var splitCadDistance = direction == InspectionDirection.Forward
            ? inspectedLength
            : geometryLength - inspectedLength;
        var requiresBreak = inspectedLength > Tolerance && remainingLength > Tolerance;
        var fullyInspected = geometryLength <= Tolerance || remainingLength <= Tolerance;

        return new InspectionCoveragePlan(
            geometryLength,
            inspectedLength,
            remainingLength,
            splitCadDistance,
            requiresBreak,
            fullyInspected);
    }

    /// <summary>
    /// Parte do tubo que nenhuma filmagem cobriu, em distância desde o início da polilinha, ou <c>null</c> quando
    /// tudo foi filmado. Desde 04/12/2026 o GAE não corta mais o tubo (sem BREAK) e um tubo pode ter várias
    /// filmagens, por exemplo uma de cada ponta: a filmagem no sentido da polilinha cobre do início até a metragem
    /// filmada; a do sentido contrário, do fim para trás.
    /// </summary>
    public static (double Start, double End)? Uncovered(
        double geometryLength,
        IEnumerable<(InspectionDirection Direction, double InspectedLength)> coverages)
    {
        ArgumentNullException.ThrowIfNull(coverages);
        if (double.IsNaN(geometryLength) || double.IsInfinity(geometryLength) || geometryLength <= Tolerance)
        {
            return null;
        }

        var fromStart = 0.0;
        var fromEnd = 0.0;
        foreach (var (direction, inspected) in coverages)
        {
            var length = double.IsNaN(inspected) || double.IsInfinity(inspected)
                ? 0.0
                : Math.Min(Math.Max(0.0, inspected), geometryLength);
            if (direction == InspectionDirection.Forward)
            {
                fromStart = Math.Max(fromStart, length);
            }
            else
            {
                fromEnd = Math.Max(fromEnd, length);
            }
        }

        var start = fromStart;
        var end = geometryLength - fromEnd;
        return end - start > Tolerance ? (start, end) : null;
    }

    private static double FarthestValidInspectionDistance(
        IReadOnlyList<PositionedInspectionEvent>? positionedEvents)
    {
        if (positionedEvents is null || positionedEvents.Count == 0)
        {
            return 0.0;
        }

        return positionedEvents
            .Where(item => item.CanCommit)
            .SelectMany(item => item.Locations)
            .Select(location => location.InspectionDistance)
            .Where(distance => !double.IsNaN(distance) &&
                !double.IsInfinity(distance) &&
                distance >= 0.0)
            .DefaultIfEmpty(0.0)
            .Max();
    }
}
