using GeoAutoEngine.Domain.AnnotationLayout;

namespace GeoAutoEngine.Tests;

/// <summary>Texto de profundidade pelo NODE (pedido do usuário, 04/12/2026).</summary>
public sealed class NodeNetworkAssociationTests
{
    private static readonly string[] WaterLayers = ["WATER"];

    [Fact]
    [Trait("Category", "FAST")]
    public void OnlyAPipeWithAVertexOnTheNodeCounts_NotTheNearestPipe()
    {
        // O tubo "perto" passa a 5 cm do ponto, sem vértice nele; o tubo "certo" tem vértice no NODE.
        var index = new NodeNetworkIndex(
        [
            Path("perto", "water", "WATER", (0, 0.05), (20, 0.05)),
            Path("certo", "water", "WATER", (10, 0), (10, 20)),
        ]);

        var association = index.Find(new LayoutPoint2(10, 0), "water", WaterLayers);

        Assert.NotNull(association);
        Assert.Equal("certo", association!.PathId);
        Assert.Equal(NodeRole.Start, association.Role);
        Assert.Equal(0, association.Tangent.X, 9);
        Assert.Equal(1, association.Tangent.Y, 9);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void APointInTheMiddleOfASegmentOrFartherThanOneMillimetre_HasNoPipe()
    {
        var index = new NodeNetworkIndex([Path("tubo", "water", "WATER", (0, 0), (10, 0), (20, 0))]);

        Assert.Null(index.Find(new LayoutPoint2(5, 0), "water", WaterLayers));
        Assert.Null(index.Find(new LayoutPoint2(10, 0.002), "water", WaterLayers));
        Assert.NotNull(index.Find(new LayoutPoint2(10.0004, -0.0003), "water", WaterLayers));
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void AtAJunctionThePipeLeavingThePointWins_ThenTheOneArriving()
    {
        var index = new NodeNetworkIndex(
        [
            Path("a-chega", "water", "WATER", (0, 0), (10, 0)),
            Path("b-sai", "water", "WATER", (10, 0), (10, 10)),
        ]);
        var onlyArriving = new NodeNetworkIndex([Path("a-chega", "water", "WATER", (0, 0), (10, 0))]);

        var leaving = index.Find(new LayoutPoint2(10, 0), "water", WaterLayers)!;
        var arriving = onlyArriving.Find(new LayoutPoint2(10, 0), "water", WaterLayers)!;

        Assert.Equal("b-sai", leaving.PathId);
        Assert.Equal(NodeRole.Start, leaving.Role);
        Assert.Equal(NodeRole.End, arriving.Role);
        Assert.Equal(1, arriving.Tangent.X, 9);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void AMiddleVertexUsesTheOutgoingSegmentDirection()
    {
        var index = new NodeNetworkIndex([Path("tubo", "water", "WATER", (0, 0), (10, 0), (10, 10))]);

        var association = index.Find(new LayoutPoint2(10, 0), "water", WaterLayers)!;

        Assert.Equal(NodeRole.Middle, association.Role);
        Assert.Equal(0, association.Tangent.X, 9);
        Assert.Equal(1, association.Tangent.Y, 9);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void OtherNetworksOnTheNodeAreIgnored_AndAPointWithoutNetworkNeedsASingleNetwork()
    {
        var mixed = new NodeNetworkIndex(
        [
            Path("esgoto", "sewer", "SEWER", (10, 0), (20, 0)),
            Path("agua", "water", "WATER", (10, 0), (10, 10)),
        ]);
        var single = new NodeNetworkIndex([Path("esgoto", "sewer", "SEWER", (10, 0), (20, 0))]);

        Assert.Equal("agua", mixed.Find(new LayoutPoint2(10, 0), "water", WaterLayers)!.PathId);
        Assert.Null(mixed.Find(new LayoutPoint2(10, 0), "nao_identificada", []));
        Assert.Equal("esgoto", single.Find(new LayoutPoint2(10, 0), "nao_identificada", [])!.PathId);
        Assert.Null(single.Find(new LayoutPoint2(10, 0), "water", WaterLayers));
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void NodeVerticesComeFromTheDrawingWhenTheCurveIsSampled()
    {
        // Amostras a cada 0,25 m, mas o vértice do desenho fica só em (10, 0) e (10, 10).
        var sampled = Enumerable.Range(0, 41).Select(step => new LayoutPoint2(step * 0.25, 0))
            .Concat(Enumerable.Range(1, 40).Select(step => new LayoutPoint2(10, step * 0.25)));
        var index = new NodeNetworkIndex(
        [
            new LayoutNetworkPath(
                "curva",
                "water",
                "WATER",
                sampled,
                [new LayoutPoint2(0, 0), new LayoutPoint2(10, 0), new LayoutPoint2(10, 10)]),
        ]);

        Assert.Null(index.Find(new LayoutPoint2(5, 0), "water", WaterLayers));
        var corner = index.Find(new LayoutPoint2(10, 0), "water", WaterLayers)!;
        Assert.Equal(NodeRole.Middle, corner.Role);
        Assert.Equal(1, corner.Tangent.Y, 9);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void TheLayoutEngineInNodeModeAlignsToTheNodePipe_OrFallsBackStraight()
    {
        var scene = new LayoutScene(
        [
            Path("perto", "water", "WATER", (-20, 0.05), (20, 0.05)),
            Path("certo", "water", "WATER", (0, 0), (0, 20)),
        ],
            []);
        var engine = new AnnotationLayoutEngine(new AnnotationLayoutOptions(
            associationMode: NetworkAssociationMode.NodeVertex));

        var result = engine.Layout([Request("no-node", new LayoutPoint2(0, 0)), Request("sem-node", new LayoutPoint2(5, 5))], scene);

        var onNode = result.Decisions.Single(decision => decision.AnnotationId == "no-node");
        var withoutNode = result.Decisions.Single(decision => decision.AnnotationId == "sem-node");
        Assert.Equal("water", onNode.AssociatedNetworkId);
        Assert.Contains(onNode.Placements, placement => Math.Abs(Math.Abs(placement.RotationRadians) - (Math.PI / 2)) < 1e-6);
        Assert.Null(withoutNode.AssociatedNetworkId);
        Assert.Contains("ANNOTATION_LAYOUT_NETWORK_NOT_FOUND", withoutNode.Diagnostics);
        Assert.Throws<ArgumentOutOfRangeException>(() => new AnnotationLayoutOptions(nodeTolerance: 0));
    }

    private static LayoutNetworkPath Path(string id, string semanticId, string layer, params (double X, double Y)[] vertices) =>
        new(id, semanticId, layer, vertices.Select(vertex => new LayoutPoint2(vertex.X, vertex.Y)));

    private static AnnotationLayoutRequest Request(string id, LayoutPoint2 anchor)
    {
        var depth = new AnnotationTextElement($"{id}:depth", AnnotationTextRole.Depth, "P.1.42", 0.5, 0.1);
        return new AnnotationLayoutRequest(id, anchor, "water", WaterLayers, depth, null, null, null);
    }
}
