using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using GeoAutoEngine.Application.GeoMapExport;

namespace GeoAutoEngine.Application.VideoInspection;

/// <summary>Tubo associado a um trecho, já com os arcos trocados por trechos retos (a linha que vai ao GeoMap).</summary>
/// <param name="FeatureId">Código próprio do tubo (<c>FEATURE_ID</c>, DEC-ECO-0003), a ponte para o tubo no mapa.</param>
public sealed record InspectionMapPipe(
    IReadOnlyList<GeoMapCoordinate> Line,
    InspectionDirection Direction,
    string? FeatureId,
    string? SourceLayer);

/// <param name="Session">Sessão atual do GAE: já tem as correções feitas no desenho.</param>
/// <param name="Document">Documento recebido do GAD: nomes das anomalias e evidências (<c>captureFile</c>, GADX 1.2).</param>
/// <param name="Pipes">Tubo de cada trecho associado, pelo <c>sectionId</c>.</param>
public sealed record InspectionMapPackageRequest(
    string SourceCrs,
    string Units,
    string ProjectExternalId,
    string ProjectName,
    DateTimeOffset ExportedAt,
    VideoInspectionSession Session,
    InspectionExchangeDocument Document,
    IReadOnlyDictionary<Guid, InspectionMapPipe> Pipes,
    double DrawingUnitsPerMetre = 1.0);

/// <summary>Foto a copiar para o pacote: arquivo no PC e nome dentro do <c>.zip</c>.</summary>
public sealed record InspectionMapPackageImage(string SourcePath, string EntryName);

public sealed record InspectionMapPackage(
    string Json,
    IReadOnlyList<InspectionMapPackageImage> Images,
    IReadOnlyList<string> Warnings,
    int OccurrenceCount,
    int ExportedCount,
    DateTimeOffset ExportedAt);

/// <summary>
/// Monta o pacote de anomalias para o GeoMap (M5.4, DEC-ECO-0004, item 2): uma rede
/// "<c>&lt;relatório&gt; (anomalias)</c>" no contrato 0.3, uma feição por ocorrência, e as fotos em <c>imagens/</c>.
/// Ocorrência sem tubo, sem posição ou sem foto não cancela o pacote: vira aviso.
/// </summary>
public static class InspectionMapPackageBuilder
{
    public const string ContractVersion = "0.3";
    public const string JsonEntryName = "anomalias.geomap.json";
    public const string ImagesFolder = "imagens/";
    public const string NetworkType = "inspection-anomalies";
    public const string SourceType = "InspectionOccurrence";

    private const int MaximumNameLength = 200;
    private const int MaximumStringLength = 4096;

    private static readonly HashSet<string> SupportedUnits = new(StringComparer.Ordinal)
    {
        "metre",
        "foot",
        "us-survey-foot",
    };

    private static readonly HashSet<string> SupportedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".png",
        ".jpg",
        ".jpeg",
    };

    /// <param name="fileExists">Confere se a foto ainda existe no PC (no CAD, <c>File.Exists</c>).</param>
    public static InspectionMapPackage Build(InspectionMapPackageRequest request, Func<string, bool> fileExists)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(fileExists);
        Validate(request);

        var warnings = new List<string>();
        var images = new List<InspectionMapPackageImage>();
        var usedEntries = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var occurrences = request.Document.Sections
            .SelectMany(section => section.Occurrences)
            .GroupBy(occurrence => occurrence.OccurrenceId)
            .ToDictionary(group => group.Key, group => group.First());

        using var buffer = new MemoryStream();
        var exported = 0;
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Indented = true }))
        {
            writer.WriteStartObject();
            writer.WriteString("contractVersion", ContractVersion);
            writer.WriteString("sourceSystem", GeoMapExportSerializer.SourceSystem);
            writer.WriteString("sourceCrs", request.SourceCrs);
            writer.WriteString("units", request.Units);
            writer.WriteStartObject("project");
            writer.WriteString("externalId", request.ProjectExternalId);
            writer.WriteString("name", request.ProjectName);
            writer.WriteEndObject();
            writer.WriteStartObject("network");
            writer.WriteString("externalId", NetworkExternalId(request.Session.ReportId));
            writer.WriteString("name", NetworkName(request.Session));
            writer.WriteString("type", NetworkType);
            writer.WriteEndObject();
            writer.WriteString(
                "exportedAt",
                request.ExportedAt.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture));
            writer.WriteStartArray("features");
            foreach (var section in request.Session.Sections.OrderBy(section => section.Order))
            {
                if (section.Occurrences.Count == 0)
                {
                    continue;
                }

                if (!request.Pipes.TryGetValue(section.SectionId, out var pipe))
                {
                    warnings.Add(
                        $"{SectionLabel(section)}: sem tubo associado no desenho; " +
                        $"{section.Occurrences.Count} ocorrência(s) fora do pacote.");
                    continue;
                }

                foreach (var occurrence in section.Occurrences.OrderBy(occurrence => occurrence.Order))
                {
                    var result = InspectionMapPositioner.Position(
                        occurrence,
                        pipe.Line,
                        pipe.Direction,
                        request.DrawingUnitsPerMetre);
                    foreach (var warning in result.Warnings)
                    {
                        warnings.Add($"{SectionLabel(section)}, ocorrência {occurrence.Order + 1}: {warning}");
                    }

                    if (result.Position is not { } position)
                    {
                        continue;
                    }

                    occurrences.TryGetValue(occurrence.OccurrenceId, out var original);
                    var photo = Photo(original, section, occurrence, fileExists, usedEntries, warnings);
                    if (photo is not null)
                    {
                        images.Add(photo);
                    }

                    WriteFeature(writer, request.Session, section, occurrence, original, pipe, position, photo);
                    exported++;
                }
            }

            writer.WriteEndArray();
            writer.WriteEndObject();
        }

        return new InspectionMapPackage(
            Encoding.UTF8.GetString(buffer.ToArray()),
            Array.AsReadOnly(images.ToArray()),
            Array.AsReadOnly(warnings.ToArray()),
            request.Session.OccurrenceCount,
            exported,
            request.ExportedAt);
    }

    /// <summary>Nome sugerido para o arquivo: <c>&lt;relatório&gt;-anomalias.geomap.zip</c>, sem caracteres proibidos.</summary>
    public static string SuggestedFileName(VideoInspectionSession session)
    {
        ArgumentNullException.ThrowIfNull(session);
        var code = string.IsNullOrWhiteSpace(session.ReportCode) ? session.ReportName : session.ReportCode;
        var safe = new string(code.Trim().Select(character =>
            Path.GetInvalidFileNameChars().Contains(character) || character is '/' or '\\' or ':' ? '_' : character)
            .ToArray());
        return (string.IsNullOrWhiteSpace(safe) ? "inspecao" : safe) + "-anomalias.geomap.zip";
    }

    public static string NetworkExternalId(Guid reportId) =>
        "gae-inspecao-" + reportId.ToString("D", CultureInfo.InvariantCulture);

    private static string NetworkName(VideoInspectionSession session)
    {
        var report = FirstText(session.ReportCode, session.ReportName) ?? "Inspeção";
        return Truncate(report, MaximumNameLength - " (anomalias)".Length) + " (anomalias)";
    }

    private static void WriteFeature(
        Utf8JsonWriter writer,
        VideoInspectionSession session,
        InspectionSectionSession section,
        InspectionOccurrenceSession occurrence,
        InspectionExchangeOccurrence? original,
        InspectionMapPipe pipe,
        InspectionMapPosition position,
        InspectionMapPackageImage? photo)
    {
        writer.WriteStartObject();
        writer.WriteString("sourceId", occurrence.OccurrenceId.ToString("D", CultureInfo.InvariantCulture));
        writer.WriteString("sourceType", SourceType);
        if (!string.IsNullOrWhiteSpace(pipe.SourceLayer))
        {
            writer.WriteString("sourceLayer", Truncate(pipe.SourceLayer, 255));
        }

        writer.WriteStartObject("geometry");
        writer.WriteString("type", position.Kind switch
        {
            InspectionMapGeometryKind.Point => "Point",
            InspectionMapGeometryKind.LineString => "LineString",
            _ => "MultiPoint",
        });
        writer.WritePropertyName("coordinates");
        if (position.Kind == InspectionMapGeometryKind.Point)
        {
            WritePosition(writer, position.Coordinates[0]);
        }
        else
        {
            writer.WriteStartArray();
            foreach (var coordinate in position.Coordinates)
            {
                WritePosition(writer, coordinate);
            }

            writer.WriteEndArray();
        }

        writer.WriteEndObject();
        writer.WriteStartObject("properties");
        WriteText(writer, "relatorio", FirstText(session.ReportCode, session.ReportName));
        WriteText(writer, "local", section.LocationName);
        WriteText(writer, "trecho", section.Name);
        if (section.Diameter is { } diameter)
        {
            writer.WriteNumber("diametroMm", diameter);
        }

        if (section.InvestigatedMeters is { } investigated)
        {
            writer.WriteNumber("metragemInspecionadaM", investigated);
        }

        WriteText(writer, "descricao", occurrence.EffectiveDescription);
        var anomalies = AnomalyLabels(original);
        if (anomalies.Count > 0)
        {
            writer.WriteStartArray("anomalias");
            foreach (var anomaly in anomalies)
            {
                writer.WriteStringValue(Truncate(anomaly, MaximumStringLength));
            }

            writer.WriteEndArray();
        }

        WriteText(writer, "localizacao", LocationLabel(occurrence.LocationMode));
        var meterages = position.MeteragesMetres.Select(value => Math.Round(value, 3)).ToArray();
        switch (position.Kind)
        {
            case InspectionMapGeometryKind.MultiPoint:
                writer.WriteStartArray("metragensM");
                foreach (var meterage in meterages)
                {
                    writer.WriteNumberValue(meterage);
                }

                writer.WriteEndArray();
                break;
            case InspectionMapGeometryKind.LineString:
                writer.WriteNumber("metragemM", meterages[0]);
                writer.WriteNumber("metragemFinalM", meterages[1]);
                break;
            default:
                writer.WriteNumber("metragemM", meterages[0]);
                break;
        }

        if (position.AdjustedToPipeEnd)
        {
            writer.WriteBoolean("ajustadoNaPonta", true);
        }

        writer.WriteBoolean("grave", occurrence.IsSevere);
        writer.WriteBoolean("gravacaoInterrompida", occurrence.InterruptedRecording);
        if (occurrence.VideoTimestamp is { } timestamp)
        {
            writer.WriteString(
                "tempoVideo",
                timestamp.ToString(@"hh\:mm\:ss", CultureInfo.InvariantCulture));
        }

        WriteText(writer, "featureId", pipe.FeatureId);
        if (photo is not null)
        {
            writer.WriteString("foto", photo.EntryName);
        }

        writer.WriteEndObject();
        writer.WriteEndObject();
    }

    private static InspectionMapPackageImage? Photo(
        InspectionExchangeOccurrence? original,
        InspectionSectionSession section,
        InspectionOccurrenceSession occurrence,
        Func<string, bool> fileExists,
        HashSet<string> usedEntries,
        List<string> warnings)
    {
        var label = $"{SectionLabel(section)}, ocorrência {occurrence.Order + 1}";
        var evidence = original?.Evidence
            .OrderByDescending(item => item.IsPrimary)
            .ThenBy(item => item.Order)
            .FirstOrDefault();
        if (evidence is null)
        {
            return null;
        }

        if (string.IsNullOrWhiteSpace(evidence.CaptureFile))
        {
            warnings.Add($"{label}: sem caminho da foto (GeoAutoDocs anterior à 1.2.0); vai sem foto.");
            return null;
        }

        var extension = Path.GetExtension(evidence.CaptureFile);
        if (!SupportedImageExtensions.Contains(extension))
        {
            warnings.Add($"{label}: a foto não é PNG nem JPG ({evidence.CaptureFile}); vai sem foto.");
            return null;
        }

        if (!fileExists(evidence.CaptureFile))
        {
            warnings.Add($"{label}: a foto não existe mais no PC ({evidence.CaptureFile}); vai sem foto.");
            return null;
        }

        var name = (evidence.CaptureId ?? evidence.EvidenceId).ToString("N", CultureInfo.InvariantCulture);
        var entry = ImagesFolder + name + extension.ToLowerInvariant();
        if (!usedEntries.Add(entry))
        {
            // A mesma captura em duas ocorrências: o arquivo entra uma vez só, e as duas apontam para ele.
            return new InspectionMapPackageImage(evidence.CaptureFile, entry);
        }

        return new InspectionMapPackageImage(evidence.CaptureFile, entry);
    }

    private static List<string> AnomalyLabels(InspectionExchangeOccurrence? original) => original is null
        ? []
        : original.Anomalies
            .OrderBy(anomaly => anomaly.Order)
            .Select(anomaly => FirstText(anomaly.CustomText, anomaly.Name))
            .Where(label => label is not null)
            .Select(label => label!)
            .ToList();

    private static string LocationLabel(InspectionLocationMode mode) => mode switch
    {
        InspectionLocationMode.Point => "Ponto",
        InspectionLocationMode.Range => "Intervalo",
        InspectionLocationMode.MultiPoint => "Vários pontos",
        InspectionLocationMode.From => "A partir de",
        InspectionLocationMode.EntireSection => "Trecho inteiro",
        _ => mode.ToString(),
    };

    private static string SectionLabel(InspectionSectionSession section) =>
        string.IsNullOrWhiteSpace(section.LocationName)
            ? section.Name
            : $"{section.LocationName} / {section.Name}";

    private static void WritePosition(Utf8JsonWriter writer, GeoMapCoordinate coordinate)
    {
        writer.WriteStartArray();
        writer.WriteNumberValue(coordinate.X);
        writer.WriteNumberValue(coordinate.Y);
        writer.WriteEndArray();
    }

    private static void WriteText(Utf8JsonWriter writer, string name, string? value)
    {
        if (!string.IsNullOrWhiteSpace(value))
        {
            writer.WriteString(name, Truncate(value.Trim(), MaximumStringLength));
        }
    }

    private static string? FirstText(params string?[] values) =>
        values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value))?.Trim();

    private static string Truncate(string value, int length) =>
        value.Length <= length ? value : value[..length];

    private static bool IsEpsg(string? value)
    {
        const string prefix = "EPSG:";
        if (value is null || !value.StartsWith(prefix, StringComparison.Ordinal) || value.Length == prefix.Length)
        {
            return false;
        }

        var code = value.AsSpan(prefix.Length);
        return code[0] != '0' && code.IndexOfAnyExceptInRange('0', '9') < 0;
    }

    private static void Validate(InspectionMapPackageRequest request)
    {
        ArgumentNullException.ThrowIfNull(request.Session);
        ArgumentNullException.ThrowIfNull(request.Document);
        ArgumentNullException.ThrowIfNull(request.Pipes);
        if (!IsEpsg(request.SourceCrs))
        {
            throw new InvalidOperationException(
                $"O CRS de origem precisa ser um EPSG (ex.: EPSG:31983); recebido: \"{request.SourceCrs}\".");
        }

        if (!SupportedUnits.Contains(request.Units ?? string.Empty))
        {
            throw new InvalidOperationException(
                $"O pacote de anomalias precisa de um desenho em metros ou pés; a unidade \"{request.Units}\" não serve.");
        }

        if (string.IsNullOrWhiteSpace(request.ProjectExternalId) || request.ProjectExternalId.Length > 255 ||
            string.IsNullOrWhiteSpace(request.ProjectName) || request.ProjectName.Length > MaximumNameLength)
        {
            throw new InvalidOperationException(
                "O projeto precisa de identificador (até 255 caracteres) e nome (até 200 caracteres).");
        }
    }
}

/// <summary>Grava o pacote <c>.geomap.zip</c>: o JSON das anomalias e as fotos (M5.4).</summary>
public static class InspectionMapPackageWriter
{
    /// <param name="openImage">Abre a foto do PC para leitura (no CAD, <c>File.OpenRead</c>).</param>
    public static void Write(Stream output, InspectionMapPackage package, Func<string, Stream> openImage)
    {
        ArgumentNullException.ThrowIfNull(output);
        ArgumentNullException.ThrowIfNull(package);
        ArgumentNullException.ThrowIfNull(openImage);

        using var archive = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true);
        AddTo(archive, package, openImage);
    }

    /// <summary>Põe o <c>anomalias.geomap.json</c> e cada foto uma vez num pacote já aberto.</summary>
    public static void AddTo(ZipArchive archive, InspectionMapPackage package, Func<string, Stream> openImage)
    {
        ArgumentNullException.ThrowIfNull(archive);
        ArgumentNullException.ThrowIfNull(package);
        ArgumentNullException.ThrowIfNull(openImage);

        var timestamp = package.ExportedAt;
        GeoMapPackageWriter.AddText(archive, InspectionMapPackageBuilder.JsonEntryName, package.Json, timestamp);

        var written = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var image in package.Images)
        {
            if (!written.Add(image.EntryName))
            {
                continue;
            }

            // As fotos já são comprimidas (PNG/JPG): guardar sem recomprimir é mais rápido e não aumenta o arquivo.
            var entry = archive.CreateEntry(image.EntryName, CompressionLevel.NoCompression);
            entry.LastWriteTime = timestamp;
            using var source = openImage(image.SourcePath);
            using var target = entry.Open();
            source.CopyTo(target);
        }
    }
}
