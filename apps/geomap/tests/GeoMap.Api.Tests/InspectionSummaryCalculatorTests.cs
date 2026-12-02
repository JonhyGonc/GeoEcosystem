using System.Text.Json;
using GeoMap.Api.FeatureInspection;
using Xunit;

namespace GeoMap.Api.Tests;

public sealed class InspectionSummaryCalculatorTests
{
    private static readonly Guid NetworkId = Guid.Parse("71000000-0000-4000-8000-000000000001");
    private static readonly DateTime ImportedAt = new(2026, 12, 2, 10, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Summary_uses_the_whole_section_description_and_counts_occurrences_and_severe_ones()
    {
        var summary = Summarize(
            """{"relatorio":"RL-1","local":"RUA RIO DO MORRO","trecho":"TRECHO 05","diametroMm":600,"metragemInspecionadaM":38,"descricao":"Acumulo de sedimentos na geratriz inferior em todo trecho filmado (grave).","anomalias":["Acumulo de sedimentos"],"localizacao":"Trecho inteiro","grave":true}""",
            """{"descricao":"Deslocamento das juntas em todo trecho filmado.","anomalias":["Deslocamento das juntas"],"localizacao":"Trecho inteiro","grave":false}""",
            """{"descricao":"Fissura a 26 metros.","anomalias":["Fissura"],"localizacao":"Ponto","grave":true}""",
            """{"descricao":"Contribuicao a 38 metros.","anomalias":["Contribuicao"],"localizacao":"Ponto","grave":false}""");

        Assert.Equal("RL-1", summary.Report);
        Assert.Equal("TRECHO 05", summary.Section);
        Assert.Equal("RUA RIO DO MORRO", summary.Location);
        Assert.Equal(38m, summary.InvestigatedMetres);
        Assert.Equal(600m, summary.DiameterMm);
        Assert.Equal(4, summary.Occurrences);
        Assert.Equal(2, summary.SevereOccurrences);
        Assert.Equal(
            "Acumulo de sedimentos na geratriz inferior em todo trecho filmado (grave). " +
            "Deslocamento das juntas em todo trecho filmado.",
            summary.Summary);
    }

    [Fact]
    public void Without_a_whole_section_occurrence_the_most_repeated_anomaly_is_reported()
    {
        var summary = Summarize(
            """{"anomalias":["Fissura"],"localizacao":"Ponto"}""",
            """{"anomalias":["Contribuicao","Infiltracao"],"localizacao":"Ponto"}""",
            """{"anomalias":["Contribuicao","contribuicao"],"localizacao":"Ponto"}""",
            """{"anomalias":["Fissura"],"localizacao":"Intervalo"}""",
            """{"anomalias":["Contribuicao"],"localizacao":"Ponto"}""");

        Assert.Null(summary.Summary);
        Assert.Equal("Contribuicao", summary.MostFrequentAnomaly);
        Assert.Equal(3, summary.MostFrequentAnomalyCount);
        Assert.Equal(0, summary.SevereOccurrences);
        Assert.Null(summary.InvestigatedMetres);
    }

    [Fact]
    public void A_tie_goes_to_the_anomaly_seen_first()
    {
        var summary = Summarize(
            """{"anomalias":["Fissura"]}""",
            """{"anomalias":["Trinca"]}""");

        Assert.Equal("Fissura", summary.MostFrequentAnomaly);
        Assert.Equal(1, summary.MostFrequentAnomalyCount);
    }

    private static FeatureInspectionSummary Summarize(params string[] occurrences) =>
        InspectionSummaryCalculator.Summarize(
            NetworkId,
            "RL-1 (anomalias)",
            ImportedAt,
            occurrences.Select(json => JsonDocument.Parse(json).RootElement.Clone()).ToArray());
}
