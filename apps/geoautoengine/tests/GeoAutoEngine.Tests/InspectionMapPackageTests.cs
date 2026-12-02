using System.IO.Compression;
using System.Text;
using System.Text.Json;
using GeoAutoEngine.Application.GeoMapExport;
using GeoAutoEngine.Application.VideoInspection;

namespace GeoAutoEngine.Tests;

// M5.4 (DEC-ECO-0004, item 2): pacote de anomalias para o GeoMap (.geomap.zip).
public sealed class InspectionMapPackageTests
{
    private const string PhotoPath = @"C:\GeoAutoDocs\capturas\c1.png";
    private const string MissingPhotoPath = @"C:\GeoAutoDocs\capturas\apagada.png";
    // O tubo de exemplo que a CI do GeoMap importa (contracts/geomap/0.1/examples/valid-geoautoengine-polyline).
    private const string FeatureId = "7c1e4b2a-3d5f-4a6b-9c8d-0e1f2a3b4c5d";

    private static readonly Guid ReportId = Guid.Parse("0e0c0000-0000-4000-8000-0000000000a1");
    private static readonly Guid SectionWithPipe = Guid.Parse("0e0c0000-0000-4000-8000-0000000000b1");
    private static readonly Guid SectionWithoutPipe = Guid.Parse("0e0c0000-0000-4000-8000-0000000000b2");
    private static readonly Guid CaptureWithFile = Guid.Parse("0e0c0000-0000-4000-8000-0000000000c1");

    [Fact]
    [Trait("Category", "FAST")]
    public void Build_SampleInspection_ProducesTheVersionedSample()
    {
        // samples/geomap/inspection-anomalies.geomap.json é igual à fixture que o GeoMap valida
        // (apps/geomap/contracts/geomap/0.3/examples/valid-geoautoengine-anomalies.geomap.json).
        var package = Build();

        using var actual = JsonDocument.Parse(package.Json);
        using var expected = JsonDocument.Parse(File.ReadAllText(Path.Combine(
            RepositoryRoot(), "samples", "geomap", "inspection-anomalies.geomap.json")));
        Assert.Equal(
            JsonSerializer.Serialize(expected.RootElement),
            JsonSerializer.Serialize(actual.RootElement));
        Assert.Equal(5, package.OccurrenceCount);
        Assert.Equal(4, package.ExportedCount);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void Build_ProblemsBecomeWarningsAndDoNotCancelThePackage()
    {
        var package = Build();

        var image = Assert.Single(package.Images);
        Assert.Equal(PhotoPath, image.SourcePath);
        Assert.Equal("imagens/0e0c00000000400080000000000000c1.png", image.EntryName);
        Assert.Collection(
            package.Warnings,
            warning => Assert.Contains("a foto não existe mais", warning, StringComparison.Ordinal),
            warning => Assert.Contains("GeoAutoDocs anterior à 1.2.0", warning, StringComparison.Ordinal),
            warning => Assert.Contains("passa do tubo", warning, StringComparison.Ordinal),
            warning => Assert.Contains("sem tubo associado", warning, StringComparison.Ordinal));
        Assert.StartsWith("Rua Exemplo / Trecho 01, ocorrência 2", package.Warnings[0], StringComparison.Ordinal);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void Build_UsesTheCorrectedDescriptionOfTheSession()
    {
        var document = Document();
        var session = VideoInspectionSessionMapper.Map(document);
        document.Sections[0].Occurrences[0].EffectiveDescription = "Texto antigo do GeoAutoDocs";

        var package = InspectionMapPackageBuilder.Build(Request(document, session), Exists);

        Assert.DoesNotContain("Texto antigo", package.Json, StringComparison.Ordinal);
        Assert.Contains("Fissura a 12,5 metros", package.Json, StringComparison.Ordinal);
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void Writer_PutsTheJsonAndEachPhotoOnceInTheZip()
    {
        var document = Document();
        // A mesma captura em duas ocorrências: o arquivo entra uma vez só.
        document.Sections[0].Occurrences[1].Evidence[0].CaptureId = CaptureWithFile;
        document.Sections[0].Occurrences[1].Evidence[0].CaptureFile = PhotoPath;
        var package = InspectionMapPackageBuilder.Build(Request(document), Exists);
        var photoBytes = new byte[] { 0x89, 0x50, 0x4E, 0x47, 1, 2, 3 };
        using var output = new MemoryStream();

        InspectionMapPackageWriter.Write(output, package, path => new MemoryStream(photoBytes));

        output.Position = 0;
        using var archive = new ZipArchive(output, ZipArchiveMode.Read);
        Assert.Equal(
            new[] { "anomalias.geomap.json", "imagens/0e0c00000000400080000000000000c1.png" },
            archive.Entries.Select(entry => entry.FullName).ToArray());
        using (var reader = new StreamReader(archive.Entries[0].Open(), Encoding.UTF8))
        {
            Assert.Equal(package.Json, reader.ReadToEnd());
        }

        using var photo = new MemoryStream();
        using (var stream = archive.Entries[1].Open())
        {
            stream.CopyTo(photo);
        }

        Assert.Equal(photoBytes, photo.ToArray());
        Assert.Equal(2, CountOccurrences(package.Json, "\"foto\""));
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void SinglePackage_PutsTheNetworksFirstThenTheAnomaliesAndPhotos()
    {
        var package = InspectionMapPackageBuilder.Build(Request(Document()), Exists);
        var lines = new GeoMapLayerNetwork("GF/REDE PLUVIAL", false, Array.Empty<GeoMapExportFeature>());
        var blocks = new GeoMapLayerNetwork("GF/REDE PLUVIAL", true, Array.Empty<GeoMapExportFeature>());
        var networks = new[]
        {
            new GeoMapPackageDocument(GeoMapPackageWriter.NetworkEntryName(lines), "{\"rede\":1}"),
            new GeoMapPackageDocument(GeoMapPackageWriter.NetworkEntryName(blocks), "{\"rede\":2}"),
        };
        using var output = new MemoryStream();

        GeoMapPackageWriter.Write(output, networks, package, path => new MemoryStream(new byte[] { 1, 2 }), package.ExportedAt);

        output.Position = 0;
        using var archive = new ZipArchive(output, ZipArchiveMode.Read);
        Assert.Equal(
            new[]
            {
                "redes/rede-GF-REDE PLUVIAL.geomap.json",
                "redes/rede-GF-REDE PLUVIAL-blocos.geomap.json",
                "anomalias.geomap.json",
                "imagens/0e0c00000000400080000000000000c1.png",
            },
            archive.Entries.Select(entry => entry.FullName).ToArray());
        using var reader = new StreamReader(archive.Entries[0].Open(), Encoding.UTF8);
        Assert.Equal("{\"rede\":1}", reader.ReadToEnd());
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void SinglePackage_WithoutInspectionCarriesOnlyTheNetworksAndRefusesDuplicateNames()
    {
        var lines = new GeoMapLayerNetwork("REDE", false, Array.Empty<GeoMapExportFeature>());
        var document = new GeoMapPackageDocument(GeoMapPackageWriter.NetworkEntryName(lines), "{}");
        using var output = new MemoryStream();

        GeoMapPackageWriter.Write(output, new[] { document }, null, _ => Stream.Null, DateTimeOffset.UnixEpoch.AddYears(40));

        output.Position = 0;
        using (var archive = new ZipArchive(output, ZipArchiveMode.Read, leaveOpen: true))
        {
            Assert.Equal(new[] { "redes/rede-REDE.geomap.json" }, archive.Entries.Select(entry => entry.FullName).ToArray());
        }

        Assert.Throws<ArgumentException>(() => GeoMapPackageWriter.Write(
            new MemoryStream(), new[] { document, document }, null, _ => Stream.Null, DateTimeOffset.UnixEpoch.AddYears(40)));
    }

    [Theory]
    [Trait("Category", "FAST")]
    [InlineData("31982", "metre")]
    [InlineData("EPSG:", "metre")]
    [InlineData("EPSG:031982", "metre")]
    [InlineData("EPSG:31982", "degree")]
    public void Build_RejectsWhatTheGeoMapWouldNotPlace(string crs, string units)
    {
        var request = Request(Document()) with { SourceCrs = crs, Units = units };

        Assert.Throws<InvalidOperationException>(() => InspectionMapPackageBuilder.Build(request, Exists));
    }

    [Fact]
    [Trait("Category", "FAST")]
    public void SuggestedFileName_UsesTheReportCodeWithoutForbiddenCharacters()
    {
        var document = Document();
        document.Report.ReportCode = "GF-RL/02:EP01";

        Assert.Equal(
            "GF-RL_02_EP01-anomalias.geomap.zip",
            InspectionMapPackageBuilder.SuggestedFileName(VideoInspectionSessionMapper.Map(document)));
    }

    private static InspectionMapPackage Build() => InspectionMapPackageBuilder.Build(Request(Document()), Exists);

    private static bool Exists(string path) => path == PhotoPath;

    private static int CountOccurrences(string text, string value)
    {
        var count = 0;
        for (var index = text.IndexOf(value, StringComparison.Ordinal);
             index >= 0;
             index = text.IndexOf(value, index + value.Length, StringComparison.Ordinal))
        {
            count++;
        }

        return count;
    }

    private static InspectionMapPackageRequest Request(
        InspectionExchangeDocument document,
        VideoInspectionSession? session = null) => new(
        "EPSG:31982",
        "metre",
        "project-001",
        "Projeto exemplo",
        new DateTimeOffset(2026, 12, 1, 12, 0, 0, TimeSpan.Zero),
        session ?? VideoInspectionSessionMapper.Map(document),
        document,
        new Dictionary<Guid, InspectionMapPipe>
        {
            // Tubo em L de 40 m: 20 m para leste e 20 m para norte.
            [SectionWithPipe] = new(
                [new(688100, 7086400), new(688120, 7086400), new(688120, 7086420)],
                InspectionDirection.Forward,
                FeatureId,
                "GF-Rede Esgoto"),
        });

    private static InspectionExchangeDocument Document()
    {
        var location = Guid.Parse("0e0c0000-0000-4000-8000-0000000000d1");
        return new InspectionExchangeDocument
        {
            GeneratedAtUtc = new DateTime(2026, 12, 1, 11, 0, 0, DateTimeKind.Utc),
            Project = new() { ProjectId = Guid.Parse("0e0c0000-0000-4000-8000-0000000000e1"), Name = "Projeto ficticio" },
            Report = new() { ReportId = ReportId, ReportCode = "RL-EXEMPLO-001", Name = "Relatorio exemplo" },
            Locations = [new() { LocationId = location, Type = "Other", Name = "Rua Exemplo", Order = 0 }],
            Sections =
            [
                new()
                {
                    SectionId = SectionWithPipe,
                    LocationId = location,
                    Name = "Trecho 01",
                    Diameter = 600m,
                    InvestigatedMeters = 40m,
                    Order = 0,
                    Occurrences =
                    [
                        Occurrence(
                            0x11, 0, "Point", 12.5m, null, [],
                            "Fissura a 12,5 metros do inicio da filmagem (grave).",
                            severe: true, interrupted: false, TimeSpan.FromSeconds(70),
                            Anomaly("Fissura", null), Evidence(CaptureWithFile, PhotoPath)),
                        Occurrence(
                            0x12, 1, "Range", 20m, 30m, [],
                            "Deslocamento das juntas entre 20 e 30 metros do inicio da filmagem.",
                            severe: false, interrupted: false, null,
                            Anomaly("Deslocamento das juntas", null),
                            Evidence(Guid.Parse("0e0c0000-0000-4000-8000-0000000000c2"), MissingPhotoPath)),
                        Occurrence(
                            0x13, 2, "EntireSection", null, null, [],
                            "Acumulo de sedimentos em todo trecho filmado.",
                            severe: false, interrupted: false, null,
                            Anomaly("Outro", "Acumulo de sedimentos"),
                            Evidence(Guid.Parse("0e0c0000-0000-4000-8000-0000000000c3"), null)),
                        Occurrence(
                            0x14, 3, "MultiPoint", null, null, [5m, 45m],
                            "Contribuicao a 5 e a 45 metros do inicio da filmagem, interrompendo a gravacao.",
                            severe: false, interrupted: true, null,
                            Anomaly("Contribuicao", null), null),
                    ],
                },
                new()
                {
                    SectionId = SectionWithoutPipe,
                    LocationId = location,
                    Name = "Trecho 02",
                    Order = 1,
                    Occurrences =
                    [
                        Occurrence(
                            0x21, 0, "Point", 3m, null, [], "Quebra a 3 metros.",
                            severe: true, interrupted: false, null, Anomaly("Quebra", null), null),
                    ],
                },
            ],
        };
    }

    private static InspectionExchangeOccurrence Occurrence(
        int id,
        int order,
        string mode,
        decimal? meterage,
        decimal? endMeterage,
        decimal[] points,
        string description,
        bool severe,
        bool interrupted,
        TimeSpan? timestamp,
        InspectionExchangeAnomaly anomaly,
        InspectionExchangeEvidence? evidence) => new()
    {
        OccurrenceId = Guid.Parse($"0e0c0000-0000-4000-8000-0000000000{id:x2}"),
        Order = order,
        LocationMode = mode,
        Meterage = meterage,
        EndMeterage = endMeterage,
        MeteragePoints = [.. points],
        GeneratedDescription = description,
        EffectiveDescription = description,
        IsSevere = severe,
        InterruptedRecording = interrupted,
        VideoTimestamp = timestamp,
        Anomalies = [anomaly],
        Evidence = evidence is null ? [] : [evidence],
    };

    private static InspectionExchangeAnomaly Anomaly(string name, string? customText) => new()
    {
        AnomalyTypeId = Guid.Parse("9f2f34e7-07c1-4c29-a25c-4d62cf433001"),
        Name = name,
        CustomText = customText,
    };

    private static InspectionExchangeEvidence Evidence(Guid captureId, string? captureFile) => new()
    {
        EvidenceId = Guid.NewGuid(),
        Type = "VideoCapture",
        CaptureId = captureId,
        IsPrimary = true,
        CaptureFile = captureFile,
    };

    private static string RepositoryRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "GeoAutoEngine.sln")))
        {
            directory = directory.Parent;
        }

        return directory?.FullName ?? throw new DirectoryNotFoundException("GeoAutoEngine.sln não encontrado.");
    }
}
