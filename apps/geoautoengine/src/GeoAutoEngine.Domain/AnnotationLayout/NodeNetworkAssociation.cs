namespace GeoAutoEngine.Domain.AnnotationLayout;

/// <summary>Como o texto de profundidade escolhe o tubo (pedido do usuário, 04/12/2026).</summary>
public enum NetworkAssociationMode
{
    /// <summary>Regra antiga: o tubo mais perto do ponto, dentro de uma distância.</summary>
    Proximity,

    /// <summary>Só o tubo com vértice no NODE do ponto, como na tabela de profundidades.</summary>
    NodeVertex,
}

/// <summary>Onde o NODE está no tubo: na ponta inicial, num vértice do meio ou na ponta final.</summary>
public enum NodeRole
{
    Start,
    Middle,
    End,
}

/// <summary>Tubo escolhido pelo NODE: o vértice, a direção do tubo ali e o papel do vértice.</summary>
public sealed record NodeAssociation(
    string PathId,
    string SemanticId,
    string Layer,
    LayoutPoint2 Node,
    LayoutVector2 Tangent,
    NodeRole Role,
    double Distance);

/// <summary>
/// Escolhe o tubo do texto de profundidade pelo NODE do ponto (pedido do usuário, 04/12/2026), com a mesma regra da
/// tabela de profundidades: só vale o tubo que tem um vértice no NODE, até a tolerância (1 mm). Nada de procurar o
/// tubo "mais perto".
/// <list type="bullet">
/// <item>Só os tubos da rede do ponto (mesma rede ou layer permitida). Ponto de rede não identificada: vale a rede dos
/// tubos no NODE, se for uma só.</item>
/// <item>Encontro de tubos da mesma rede: vale o que <b>sai</b> do ponto (vértice inicial); depois um que passa pelo
/// ponto (vértice do meio); por último o que <b>chega</b> (vértice final). Empate: o de identificador menor.</item>
/// <item>Sem tubo no NODE, ou com tubos de redes diferentes num ponto sem rede: <c>null</c>, e o texto sai reto.</item>
/// </list>
/// </summary>
public sealed class NodeNetworkIndex
{
    public const double DefaultTolerance = 0.001;

    private readonly double _cellSize;
    private readonly Dictionary<(long X, long Y), List<Entry>> _cells = new();

    public NodeNetworkIndex(IEnumerable<LayoutNetworkPath> paths, double cellSize = 1.0)
    {
        ArgumentNullException.ThrowIfNull(paths);
        if (!NumberCompatibility.IsFinite(cellSize) || cellSize <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(cellSize));
        }

        _cellSize = cellSize;
        foreach (var path in paths.OrderBy(item => item.Id, StringComparer.Ordinal))
        {
            var nodes = path.NodeVertices;
            for (var index = 0; index < nodes.Count; index++)
            {
                var role = index == 0 ? NodeRole.Start : index == nodes.Count - 1 ? NodeRole.End : NodeRole.Middle;
                var key = (Cell(nodes[index].X), Cell(nodes[index].Y));
                if (!_cells.TryGetValue(key, out var list))
                {
                    list = new List<Entry>();
                    _cells[key] = list;
                }

                list.Add(new Entry(path, nodes[index], role));
            }
        }
    }

    public NodeAssociation? Find(
        LayoutPoint2 anchor,
        string networkSemanticId,
        IReadOnlyList<string> allowedNetworkLayers,
        double tolerance = DefaultTolerance)
    {
        ArgumentNullException.ThrowIfNull(networkSemanticId);
        ArgumentNullException.ThrowIfNull(allowedNetworkLayers);

        // O mais perto de cada tubo, dentro da tolerância.
        var candidates = new Dictionary<string, (Entry Entry, double Distance)>(StringComparer.Ordinal);
        for (var x = Cell(anchor.X - tolerance); x <= Cell(anchor.X + tolerance); x++)
        {
            for (var y = Cell(anchor.Y - tolerance); y <= Cell(anchor.Y + tolerance); y++)
            {
                if (!_cells.TryGetValue((x, y), out var list))
                {
                    continue;
                }

                foreach (var entry in list)
                {
                    var distance = (entry.Node - anchor).Length;
                    if (distance > tolerance + LayoutGeometryTolerance.Distance)
                    {
                        continue;
                    }

                    if (!candidates.TryGetValue(entry.Path.Id, out var current) ||
                        distance < current.Distance ||
                        (distance == current.Distance && entry.Role < current.Entry.Role))
                    {
                        candidates[entry.Path.Id] = (entry, distance);
                    }
                }
            }
        }

        if (candidates.Count == 0)
        {
            return null;
        }

        var matched = candidates.Values
            .Where(candidate => Matches(networkSemanticId, allowedNetworkLayers, candidate.Entry.Path))
            .ToArray();
        if (matched.Length == 0)
        {
            // Ponto sem rede: vale a rede dos tubos no NODE, se for uma só.
            if (!string.Equals(networkSemanticId, "nao_identificada", StringComparison.Ordinal) ||
                candidates.Values.Select(candidate => candidate.Entry.Path.SemanticId).Distinct(StringComparer.Ordinal).Count() != 1)
            {
                return null;
            }

            matched = candidates.Values.ToArray();
        }

        var chosen = matched
            .OrderBy(candidate => candidate.Entry.Role)
            .ThenBy(candidate => candidate.Entry.Path.Id, StringComparer.Ordinal)
            .First();
        var tangent = Tangent(chosen.Entry.Path, chosen.Entry.Node, tolerance);
        return new NodeAssociation(
            chosen.Entry.Path.Id,
            chosen.Entry.Path.SemanticId,
            chosen.Entry.Path.Layer,
            chosen.Entry.Node,
            tangent,
            chosen.Entry.Role,
            chosen.Distance);
    }

    private static bool Matches(string networkSemanticId, IReadOnlyList<string> allowedNetworkLayers, LayoutNetworkPath path) =>
        string.Equals(networkSemanticId, path.SemanticId, StringComparison.Ordinal) ||
        allowedNetworkLayers.Any(layer => string.Equals(layer.Trim(), path.Layer.Trim(), StringComparison.OrdinalIgnoreCase));

    // Direção do tubo no NODE: o trecho que sai do ponto; no fim do tubo, o trecho que chega. Se nenhum trecho passa
    // pelo NODE (amostragem grossa de uma curva), vale o trecho mais perto.
    private static LayoutVector2 Tangent(LayoutNetworkPath path, LayoutPoint2 node, double tolerance)
    {
        LayoutVector2? incoming = null;
        LayoutVector2? nearest = null;
        var nearestDistance = double.MaxValue;
        var vertices = path.Vertices;
        for (var index = 0; index < vertices.Count - 1; index++)
        {
            var start = vertices[index];
            var vector = vertices[index + 1] - start;
            var lengthSquared = LayoutVector2.Dot(vector, vector);
            if (lengthSquared <= LayoutGeometryTolerance.Distance)
            {
                continue;
            }

            var projection = Math.Max(0, Math.Min(1, LayoutVector2.Dot(node - start, vector) / lengthSquared));
            var closest = start + (vector * projection);
            var distance = (node - closest).Length;
            if (distance < nearestDistance)
            {
                nearestDistance = distance;
                nearest = vector.Normalized();
            }

            if (distance > tolerance + LayoutGeometryTolerance.Distance)
            {
                continue;
            }

            // O trecho continua depois do NODE: é o que sai dele.
            if (projection < 1 - LayoutGeometryTolerance.Distance &&
                (vertices[index + 1] - node).Length > tolerance)
            {
                return vector.Normalized();
            }

            incoming ??= vector.Normalized();
        }

        return incoming ?? nearest ?? new LayoutVector2(1, 0);
    }

    private long Cell(double coordinate) => checked((long)Math.Floor(coordinate / _cellSize));

    private sealed record Entry(LayoutNetworkPath Path, LayoutPoint2 Node, NodeRole Role);
}
