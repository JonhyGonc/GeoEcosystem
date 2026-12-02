using System.Text.Json;
using Npgsql;
using NpgsqlTypes;

namespace GeoMap.Api.FeatureInspection;

/// <summary>
/// Resumo da vídeo-inspeção de um tubo (pedido do usuário, 02/12/2026; DEC-038). As anomalias do pacote do
/// GeoAutoEngine (rede <c>inspection-anomalies</c>, M5.4) guardam o código próprio do tubo em <c>featureId</c>,
/// que é o <c>source_id</c> do tubo no GeoMap (DEC-ECO-0003). Vale só a rede de anomalias importada por último.
/// </summary>
public sealed class FeatureInspectionQuery(NpgsqlDataSource dataSource)
{
    public const int CommandTimeoutSeconds = 5;
    public const string AnomalyNetworkType = "inspection-anomalies";

    /// <summary>Teto de ocorrências lidas de um tubo; um trecho real tem dezenas.</summary>
    public const int MaximumOccurrences = 5000;

    private const string PipeSql = """
        SELECT feature.source_id
        FROM network_features feature
        JOIN networks network ON network.id = feature.network_id
        WHERE network.project_id = @project_id
          AND feature.network_id = @network_id
          AND feature.id = @feature_id;
        """;

    private const string InspectionSql = """
        WITH matches AS (
            SELECT anomaly.network_id, anomaly.id, anomaly.properties, anomaly.created_at
            FROM network_features anomaly
            JOIN networks network ON network.id = anomaly.network_id
            WHERE network.project_id = @project_id
              AND lower(network.type) = @anomaly_type
              AND anomaly.properties ->> 'featureId' = @pipe_source_id
        ),
        latest AS (
            SELECT network_id, max(created_at) AS imported_at
            FROM matches
            GROUP BY network_id
            ORDER BY imported_at DESC, network_id
            LIMIT 1
        )
        SELECT latest.network_id, network.name, latest.imported_at, matches.properties::text
        FROM latest
        JOIN networks network ON network.id = latest.network_id
        JOIN matches ON matches.network_id = latest.network_id
        ORDER BY matches.created_at, matches.id
        LIMIT @limit;
        """;

    public async Task<FeatureInspectionResponse?> ExecuteAsync(
        Guid projectId,
        Guid networkId,
        Guid featureId,
        CancellationToken cancellationToken)
    {
        await using var connection = await dataSource.OpenConnectionAsync(cancellationToken);
        string? pipeSourceId;
        await using (var pipe = new NpgsqlCommand(PipeSql, connection) { CommandTimeout = CommandTimeoutSeconds })
        {
            pipe.Parameters.AddWithValue("project_id", NpgsqlDbType.Uuid, projectId);
            pipe.Parameters.AddWithValue("network_id", NpgsqlDbType.Uuid, networkId);
            pipe.Parameters.AddWithValue("feature_id", NpgsqlDbType.Uuid, featureId);
            await using var reader = await pipe.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
            {
                return null;
            }

            pipeSourceId = reader.IsDBNull(0) ? null : reader.GetString(0);
        }

        if (string.IsNullOrWhiteSpace(pipeSourceId))
        {
            return new FeatureInspectionResponse(null);
        }

        await using var command = new NpgsqlCommand(InspectionSql, connection)
        {
            CommandTimeout = CommandTimeoutSeconds
        };
        command.Parameters.AddWithValue("project_id", NpgsqlDbType.Uuid, projectId);
        command.Parameters.AddWithValue("anomaly_type", NpgsqlDbType.Text, AnomalyNetworkType);
        command.Parameters.AddWithValue("pipe_source_id", NpgsqlDbType.Text, pipeSourceId);
        command.Parameters.AddWithValue("limit", NpgsqlDbType.Integer, MaximumOccurrences);

        Guid? anomalyNetworkId = null;
        var anomalyNetworkName = string.Empty;
        var importedAt = default(DateTime);
        var occurrences = new List<JsonElement>();
        await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
        {
            while (await reader.ReadAsync(cancellationToken))
            {
                anomalyNetworkId ??= reader.GetGuid(0);
                anomalyNetworkName = reader.GetString(1);
                importedAt = reader.GetDateTime(2);
                using var properties = JsonDocument.Parse(reader.GetString(3));
                occurrences.Add(properties.RootElement.Clone());
            }
        }

        return anomalyNetworkId is { } id
            ? new FeatureInspectionResponse(
                InspectionSummaryCalculator.Summarize(id, anomalyNetworkName, importedAt, occurrences))
            : new FeatureInspectionResponse(null);
    }
}

/// <param name="Inspection"><c>null</c> quando o tubo não tem vídeo-inspeção importada.</param>
public sealed record FeatureInspectionResponse(FeatureInspectionSummary? Inspection);

/// <param name="Summary">
/// Descrição das ocorrências "em todo o trecho"; quando não há, <c>null</c> e vale
/// <paramref name="MostFrequentAnomaly"/>.
/// </param>
public sealed record FeatureInspectionSummary(
    Guid AnomalyNetworkId,
    string AnomalyNetworkName,
    DateTime ImportedAt,
    string? Report,
    string? Section,
    string? Location,
    decimal? InvestigatedMetres,
    decimal? DiameterMm,
    int Occurrences,
    int SevereOccurrences,
    string? Summary,
    string? MostFrequentAnomaly,
    int MostFrequentAnomalyCount);
