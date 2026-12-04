using GeoAutoEngine.Application.VideoInspection;

namespace GeoAutoEngine.Tests;

public sealed class InspectionCoveragePlannerTests
{
    [Fact]
    [Trait("Category", "FAST")]
    public void Uncovered_IsTheMiddleWhenThePipeWasFilmedFromBothEnds()
    {
        var gap = InspectionCoveragePlanner.Uncovered(
            95.0,
            new[] { (InspectionDirection.Forward, 40.0), (InspectionDirection.Reverse, 30.0) });

        Assert.NotNull(gap);
        Assert.Equal(40.0, gap!.Value.Start, 8);
        Assert.Equal(65.0, gap.Value.End, 8);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void Uncovered_FollowsASingleFilmingInEitherDirection()
    {
        var forward = InspectionCoveragePlanner.Uncovered(95.0, new[] { (InspectionDirection.Forward, 68.0) });
        var reverse = InspectionCoveragePlanner.Uncovered(95.0, new[] { (InspectionDirection.Reverse, 68.0) });
        var none = InspectionCoveragePlanner.Uncovered(95.0, new[] { (InspectionDirection.Forward, 0.0) });

        Assert.Equal((68.0, 95.0), forward);
        Assert.Equal((0.0, 27.0), reverse);
        Assert.Equal((0.0, 95.0), none);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void Uncovered_IsNullWhenTheFilmingsMeetOrOverlap()
    {
        Assert.Null(InspectionCoveragePlanner.Uncovered(
            95.0,
            new[] { (InspectionDirection.Forward, 60.0), (InspectionDirection.Reverse, 50.0) }));
        Assert.Null(InspectionCoveragePlanner.Uncovered(95.0, new[] { (InspectionDirection.Forward, 120.0) }));
        Assert.Null(InspectionCoveragePlanner.Uncovered(0.0, new[] { (InspectionDirection.Forward, 0.0) }));
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void ForwardCoverageBreaksAtInvestigatedMeterage()
    {
        var plan = InspectionCoveragePlanner.Create(
            68m,
            95.0,
            InspectionDirection.Forward);

        Assert.Equal(68.0, plan.InspectedLength, 8);
        Assert.Equal(27.0, plan.RemainingLength, 8);
        Assert.Equal(68.0, plan.SplitCadDistance, 8);
        Assert.True(plan.RequiresBreak);
        Assert.False(plan.IsFullyInspected);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void ReverseCoverageBreaksFromOppositePolylineEnd()
    {
        var plan = InspectionCoveragePlanner.Create(
            68m,
            95.0,
            InspectionDirection.Reverse);

        Assert.Equal(68.0, plan.InspectedLength, 8);
        Assert.Equal(27.0, plan.RemainingLength, 8);
        Assert.Equal(27.0, plan.SplitCadDistance, 8);
        Assert.True(plan.RequiresBreak);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void InvestigatedLengthGreaterThanGeometryIsClampedToFullInspection()
    {
        var plan = InspectionCoveragePlanner.Create(
            120m,
            95.0,
            InspectionDirection.Forward);

        Assert.Equal(95.0, plan.InspectedLength, 8);
        Assert.Equal(0.0, plan.RemainingLength, 8);
        Assert.False(plan.RequiresBreak);
        Assert.True(plan.IsFullyInspected);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void ZeroInvestigatedLengthDoesNotBreakOriginalGeometryWithoutPositionedEvidence()
    {
        var plan = InspectionCoveragePlanner.Create(
            0m,
            95.0,
            InspectionDirection.Forward);

        Assert.Equal(0.0, plan.InspectedLength, 8);
        Assert.Equal(95.0, plan.RemainingLength, 8);
        Assert.False(plan.RequiresBreak);
        Assert.False(plan.IsFullyInspected);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void ZeroInvestigatedLengthFallsBackToFarthestPositionedOccurrence()
    {
        var plan = InspectionCoveragePlanner.Create(
            0m,
            95.0,
            InspectionDirection.Forward,
            new[] { PositionedEventAt(68.0) });

        Assert.Equal(68.0, plan.InspectedLength, 8);
        Assert.Equal(27.0, plan.RemainingLength, 8);
        Assert.Equal(68.0, plan.SplitCadDistance, 8);
        Assert.True(plan.RequiresBreak);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void StaleInvestigatedLengthNeverEndsBeforeFarthestPositionedOccurrence()
    {
        var plan = InspectionCoveragePlanner.Create(
            42m,
            95.0,
            InspectionDirection.Reverse,
            new[] { PositionedEventAt(68.0) });

        Assert.Equal(68.0, plan.InspectedLength, 8);
        Assert.Equal(27.0, plan.RemainingLength, 8);
        Assert.Equal(27.0, plan.SplitCadDistance, 8);
        Assert.True(plan.RequiresBreak);
    }

    private static PositionedInspectionEvent PositionedEventAt(double inspectionDistance)
    {
        var location = new PositionedInspectionLocation(
            0,
            PositionedLocationRole.Point,
            inspectionDistance,
            inspectionDistance,
            new LinearPoint(inspectionDistance, 0, 0),
            new LinearVector(1, 0, 0));
        return new PositionedInspectionEvent(
            Guid.NewGuid(),
            InspectionLocationMode.Point,
            "ANOMALIA",
            Array.AsReadOnly(new[] { location }),
            Array.Empty<string>(),
            true);
    }
}
