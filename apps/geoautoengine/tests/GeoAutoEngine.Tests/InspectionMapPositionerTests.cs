using GeoAutoEngine.Application.GeoMapExport;
using GeoAutoEngine.Application.VideoInspection;

namespace GeoAutoEngine.Tests;

// M5.3 (DEC-ECO-0004, item 1): posição de cada ocorrência sobre o tubo, para o mapa do GeoMap.
public sealed class InspectionMapPositionerTests
{
    private const double Precision = 1e-9;

    private static readonly GeoMapCoordinate[] Straight = [new(0, 0), new(100, 0)];

    // Tubo em L: 30 m para a direita e 40 m para cima (70 m no total).
    private static readonly GeoMapCoordinate[] LShaped = [new(0, 0), new(30, 0), new(30, 40)];

    [Fact]
    [Trait("Category", "FAST")]
    public void Point_CountsFromTheStartOfTheFilming()
    {
        var forward = Place(Occurrence(InspectionLocationMode.Point, 12.5m), Straight, InspectionDirection.Forward);
        var reverse = Place(Occurrence(InspectionLocationMode.Point, 12.5m), Straight, InspectionDirection.Reverse);

        Assert.Equal(InspectionMapGeometryKind.Point, forward.Kind);
        AssertCoordinates([new(12.5, 0)], forward.Coordinates);
        AssertCoordinates([new(87.5, 0)], reverse.Coordinates);
        Assert.Equal(new[] { 12.5 }, forward.MeteragesMetres);
        Assert.False(forward.AdjustedToPipeEnd);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void From_IsAPointAtItsStart()
    {
        var position = Place(Occurrence(InspectionLocationMode.From, 40m), LShaped, InspectionDirection.Forward);

        Assert.Equal(InspectionMapGeometryKind.Point, position.Kind);
        AssertCoordinates([new(30, 10)], position.Coordinates);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void Range_IsThePieceOfThePipeAndKeepsTheBendVertex()
    {
        var position = Place(
            Occurrence(InspectionLocationMode.Range, 25m, 35m),
            LShaped,
            InspectionDirection.Forward);

        Assert.Equal(InspectionMapGeometryKind.LineString, position.Kind);
        AssertCoordinates([new(25, 0), new(30, 0), new(30, 5)], position.Coordinates);
        Assert.Equal(new[] { 25.0, 35.0 }, position.MeteragesMetres);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void Range_InReverseFollowsTheFilmingDirection()
    {
        // Filmagem do topo do L para a origem: 35 m e 50 m da câmera ficam a 35 m e 20 m do início da linha.
        var position = Place(
            Occurrence(InspectionLocationMode.Range, 35m, 50m),
            LShaped,
            InspectionDirection.Reverse);

        AssertCoordinates([new(30, 5), new(30, 0), new(20, 0)], position.Coordinates);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void MultiPoint_PlacesEveryMeterageAndBringsTheLastOneToThePipeEnd()
    {
        var result = InspectionMapPositioner.Position(
            Occurrence(InspectionLocationMode.MultiPoint, points: [3m, 6m, 120m]),
            Straight,
            InspectionDirection.Forward);

        var position = Assert.IsType<InspectionMapPosition>(result.Position);
        Assert.Equal(InspectionMapGeometryKind.MultiPoint, position.Kind);
        AssertCoordinates([new(3, 0), new(6, 0), new(100, 0)], position.Coordinates);
        Assert.Equal(new[] { 3.0, 6.0, 100.0 }, position.MeteragesMetres);
        Assert.True(position.AdjustedToPipeEnd);
        Assert.Contains(result.Warnings, warning => warning.Contains("passa do tubo", StringComparison.Ordinal));
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void EntireSection_IsTheWholePipeInTheFilmingDirection()
    {
        var position = Place(Occurrence(InspectionLocationMode.EntireSection), LShaped, InspectionDirection.Reverse);

        Assert.Equal(InspectionMapGeometryKind.LineString, position.Kind);
        AssertCoordinates([new(30, 40), new(30, 0), new(0, 0)], position.Coordinates);
        Assert.Equal(new[] { 0.0, 70.0 }, position.MeteragesMetres);
        Assert.False(position.AdjustedToPipeEnd);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void Point_AFewMillimetresPastTheEnd_IsNotMarked()
    {
        var result = InspectionMapPositioner.Position(
            Occurrence(InspectionLocationMode.Point, 100.005m),
            Straight,
            InspectionDirection.Forward);

        var position = Assert.IsType<InspectionMapPosition>(result.Position);
        AssertCoordinates([new(100, 0)], position.Coordinates);
        Assert.False(position.AdjustedToPipeEnd);
        Assert.Empty(result.Warnings);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void Range_EntirelyPastTheEnd_BecomesAMarkedPointAtTheEnd()
    {
        var result = InspectionMapPositioner.Position(
            Occurrence(InspectionLocationMode.Range, 120m, 130m),
            Straight,
            InspectionDirection.Forward);

        var position = Assert.IsType<InspectionMapPosition>(result.Position);
        Assert.Equal(InspectionMapGeometryKind.Point, position.Kind);
        AssertCoordinates([new(100, 0)], position.Coordinates);
        Assert.True(position.AdjustedToPipeEnd);
        Assert.Contains(result.Warnings, warning => warning.Contains("aparece como ponto", StringComparison.Ordinal));
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void DrawingInFeet_ConvertsTheMetresOfTheInspection()
    {
        var feetLine = new GeoMapCoordinate[] { new(0, 0), new(100, 0) };

        var position = Place(
            Occurrence(InspectionLocationMode.Point, 3.048m),
            feetLine,
            InspectionDirection.Forward,
            drawingUnitsPerMetre: 1 / 0.3048);

        AssertCoordinates([new(10, 0)], position.Coordinates);
        Assert.Equal(3.048, position.MeteragesMetres[0], 9);
    }

    [Theory]
    [Trait("Category", "FAST")]
    [InlineData(InspectionLocationMode.NotApplicable, "não tem posição")]
    [InlineData(InspectionLocationMode.Unknown, "não suportado")]
    public void ModesWithoutPosition_StayOutOfTheMap(InspectionLocationMode mode, string expectedWarning)
    {
        var result = InspectionMapPositioner.Position(Occurrence(mode), Straight, InspectionDirection.Forward);

        Assert.Null(result.Position);
        Assert.Contains(result.Warnings, warning => warning.Contains(expectedWarning, StringComparison.Ordinal));
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void InvalidMeterages_StayOutOfTheMapWithAWarning()
    {
        var reversed = InspectionMapPositioner.Position(
            Occurrence(InspectionLocationMode.Range, 30m, 20m), Straight, InspectionDirection.Forward);
        var negative = InspectionMapPositioner.Position(
            Occurrence(InspectionLocationMode.Point, -1m), Straight, InspectionDirection.Forward);
        var missing = InspectionMapPositioner.Position(
            Occurrence(InspectionLocationMode.Point), Straight, InspectionDirection.Forward);

        Assert.Null(reversed.Position);
        Assert.Null(negative.Position);
        Assert.Null(missing.Position);
        Assert.Single(reversed.Warnings);
        Assert.Single(negative.Warnings);
        Assert.Single(missing.Warnings);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void PipeWithoutLength_StaysOutOfTheMap()
    {
        var result = InspectionMapPositioner.Position(
            Occurrence(InspectionLocationMode.Point, 1m),
            [new(5, 5), new(5, 5)],
            InspectionDirection.Forward);

        Assert.Null(result.Position);
        Assert.Contains(result.Warnings, warning => warning.Contains("não tem comprimento", StringComparison.Ordinal));
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void ArcFromTheExport_KeepsTheAnomalyOnTheExportedLine()
    {
        // Meia-volta de raio 10 (bulge 1), trocada por trechos retos como na exportação para o GeoMap.
        var line = GeoMapArcTessellation.Positions(
            [new(0, 0), new(20, 0)],
            [1.0, 0.0],
            closed: false,
            tolerance: 0.005);

        var position = Place(Occurrence(InspectionLocationMode.Point, 15m), line, InspectionDirection.Forward);

        var point = Assert.Single(position.Coordinates);
        Assert.InRange(Math.Sqrt(Math.Pow(point.X - 10, 2) + Math.Pow(point.Y, 2)), 9.99, 10.0 + Precision);
    }

    private static InspectionMapPosition Place(
        InspectionOccurrenceSession occurrence,
        IReadOnlyList<GeoMapCoordinate> line,
        InspectionDirection direction,
        double drawingUnitsPerMetre = 1.0)
    {
        var result = InspectionMapPositioner.Position(occurrence, line, direction, drawingUnitsPerMetre);
        Assert.Empty(result.Warnings);
        return Assert.IsType<InspectionMapPosition>(result.Position);
    }

    private static InspectionOccurrenceSession Occurrence(
        InspectionLocationMode mode,
        decimal? meterage = null,
        decimal? endMeterage = null,
        decimal[]? points = null) => new(
        Guid.NewGuid(),
        0,
        mode,
        mode.ToString(),
        meterage,
        endMeterage,
        points ?? [],
        null,
        null,
        null,
        "OCORRENCIA",
        false,
        false,
        null,
        null);

    private static void AssertCoordinates(GeoMapCoordinate[] expected, IReadOnlyList<GeoMapCoordinate> actual)
    {
        Assert.Equal(expected.Length, actual.Count);
        for (var index = 0; index < expected.Length; index++)
        {
            Assert.Equal(expected[index].X, actual[index].X, Precision);
            Assert.Equal(expected[index].Y, actual[index].Y, Precision);
        }
    }
}
