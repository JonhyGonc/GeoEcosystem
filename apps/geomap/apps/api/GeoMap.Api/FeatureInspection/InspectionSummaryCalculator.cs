using System.Text.Json;

namespace GeoMap.Api.FeatureInspection;

/// <summary>
/// Monta o resumo do trecho a partir das propriedades das ocorrências (pacote do GeoAutoEngine, M5.4). Quantidade
/// conta ocorrências, não anomalias (decisão do usuário, 02/12/2026).
/// </summary>
public static class InspectionSummaryCalculator
{
    public const string EntireSection = "Trecho inteiro";

    public static FeatureInspectionSummary Summarize(
        Guid anomalyNetworkId,
        string anomalyNetworkName,
        DateTime importedAt,
        IReadOnlyList<JsonElement> occurrences)
    {
        ArgumentNullException.ThrowIfNull(occurrences);

        var severe = 0;
        var wholeSection = new List<string>();
        var counts = new Dictionary<string, (int Count, int FirstSeen)>(StringComparer.OrdinalIgnoreCase);
        string? report = null, section = null, location = null;
        decimal? investigated = null, diameter = null;
        for (var index = 0; index < occurrences.Count; index++)
        {
            var properties = occurrences[index];
            if (properties.ValueKind != JsonValueKind.Object)
            {
                continue;
            }

            report ??= Text(properties, "relatorio");
            section ??= Text(properties, "trecho");
            location ??= Text(properties, "local");
            investigated ??= Number(properties, "metragemInspecionadaM");
            diameter ??= Number(properties, "diametroMm");
            if (properties.TryGetProperty("grave", out var grave) && grave.ValueKind == JsonValueKind.True)
            {
                severe++;
            }

            if (string.Equals(Text(properties, "localizacao"), EntireSection, StringComparison.Ordinal) &&
                Text(properties, "descricao") is { } description &&
                !wholeSection.Contains(description, StringComparer.Ordinal))
            {
                wholeSection.Add(description);
            }

            if (properties.TryGetProperty("anomalias", out var anomalies) &&
                anomalies.ValueKind == JsonValueKind.Array)
            {
                // Cada anomalia conta uma vez por ocorrência.
                foreach (var name in anomalies.EnumerateArray()
                             .Where(item => item.ValueKind == JsonValueKind.String)
                             .Select(item => item.GetString()!.Trim())
                             .Where(name => name.Length > 0)
                             .Distinct(StringComparer.OrdinalIgnoreCase))
                {
                    counts[name] = counts.TryGetValue(name, out var current)
                        ? (current.Count + 1, current.FirstSeen)
                        : (1, index);
                }
            }
        }

        var mostFrequent = counts
            .OrderByDescending(item => item.Value.Count)
            .ThenBy(item => item.Value.FirstSeen)
            .Select(item => (Name: item.Key, item.Value.Count))
            .FirstOrDefault();

        return new FeatureInspectionSummary(
            anomalyNetworkId,
            anomalyNetworkName,
            importedAt,
            report,
            section,
            location,
            investigated,
            diameter,
            occurrences.Count,
            severe,
            wholeSection.Count == 0 ? null : string.Join(" ", wholeSection),
            mostFrequent.Name,
            mostFrequent.Count);
    }

    private static string? Text(JsonElement properties, string name) =>
        properties.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String &&
        !string.IsNullOrWhiteSpace(value.GetString())
            ? value.GetString()!.Trim()
            : null;

    private static decimal? Number(JsonElement properties, string name) =>
        properties.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number &&
        value.TryGetDecimal(out var number)
            ? number
            : null;
}
