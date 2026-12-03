using System.Text.RegularExpressions;
using GeoMap.Api.Orthophotos;
using Microsoft.Extensions.Options;

namespace GeoMap.Api.InspectionImages;

/// <summary>Pasta das fotos da vídeo-inspeção (M5.5, DEC-040). Vazia: as fotos não são aceitas.</summary>
public sealed class InspectionImageOptions
{
    public const string SectionName = "InspectionImages";

    public string Directory { get; init; } = string.Empty;
}

public enum InspectionImageSaveStatus
{
    Saved,
    ProjectNotFound,
    NotConfigured,
    InvalidName,
    InvalidContent,
    TooLarge,
}

/// <summary>
/// Fotos das anomalias (M5.5, DEC-040): uma pasta por projeto, <c>&lt;pasta&gt;/&lt;projectId&gt;/&lt;captureId&gt;.png</c>,
/// fora do Git e do banco. O nome é o mesmo do pacote <c>.geomap.zip</c> (<c>imagens/&lt;captureId&gt;.png</c>), que a
/// propriedade <c>foto</c> da anomalia guarda. Só PNG e JPG, conferidos pelo conteúdo; até 20 MiB.
/// </summary>
public sealed partial class InspectionImageStore(IOptions<InspectionImageOptions> options, IProjectNameLookup projects)
{
    public const long MaximumBytes = 20L * 1024 * 1024;

    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    [GeneratedRegex("^[0-9a-f]{32}\\.(png|jpg|jpeg)$", RegexOptions.CultureInvariant)]
    private static partial Regex FileNamePattern();

    public static bool IsValidFileName(string fileName) => FileNamePattern().IsMatch(fileName);

    public static string ContentType(string fileName) =>
        fileName.EndsWith(".png", StringComparison.Ordinal) ? "image/png" : "image/jpeg";

    /// <summary>Confere a assinatura do arquivo: PNG ou JPG, de acordo com a extensão.</summary>
    public static bool HasMatchingSignature(string fileName, ReadOnlySpan<byte> content) =>
        fileName.EndsWith(".png", StringComparison.Ordinal)
            ? content.Length >= PngSignature.Length && content[..PngSignature.Length].SequenceEqual(PngSignature.AsSpan())
            : content.Length >= 3 && content[0] == 0xFF && content[1] == 0xD8 && content[2] == 0xFF;

    public async Task<InspectionImageSaveStatus> SaveAsync(
        Guid projectId,
        string fileName,
        Stream content,
        CancellationToken cancellationToken)
    {
        if (!IsValidFileName(fileName))
        {
            return InspectionImageSaveStatus.InvalidName;
        }

        if (string.IsNullOrWhiteSpace(options.Value.Directory))
        {
            return InspectionImageSaveStatus.NotConfigured;
        }

        if (await projects.FindNameAsync(projectId, cancellationToken) is null)
        {
            return InspectionImageSaveStatus.ProjectNotFound;
        }

        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await content.ReadAsync(chunk, cancellationToken)) > 0)
        {
            if (buffer.Length + read > MaximumBytes)
            {
                return InspectionImageSaveStatus.TooLarge;
            }

            buffer.Write(chunk, 0, read);
        }

        if (!HasMatchingSignature(fileName, buffer.GetBuffer().AsSpan(0, (int)buffer.Length)))
        {
            return InspectionImageSaveStatus.InvalidContent;
        }

        var folder = ProjectFolder(projectId);
        Directory.CreateDirectory(folder);
        var target = Path.Combine(folder, fileName);
        var temporary = Path.Combine(folder, $".{fileName}.{Guid.NewGuid():N}.tmp");
        await using (var file = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            buffer.Position = 0;
            await buffer.CopyToAsync(file, cancellationToken);
        }

        // Troca de uma vez: quem lê a foto nunca vê um arquivo pela metade.
        File.Move(temporary, target, overwrite: true);
        return InspectionImageSaveStatus.Saved;
    }

    /// <summary>Caminho da foto gravada, ou <c>null</c> quando não existe.</summary>
    public string? Find(Guid projectId, string fileName)
    {
        if (!IsValidFileName(fileName) || string.IsNullOrWhiteSpace(options.Value.Directory))
        {
            return null;
        }

        var path = Path.Combine(ProjectFolder(projectId), fileName);
        return File.Exists(path) ? path : null;
    }

    private string ProjectFolder(Guid projectId) =>
        Path.Combine(options.Value.Directory, projectId.ToString("N"));
}
