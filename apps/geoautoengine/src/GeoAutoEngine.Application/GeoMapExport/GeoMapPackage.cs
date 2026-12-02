using System.IO.Compression;
using System.Text;
using GeoAutoEngine.Application.VideoInspection;

namespace GeoAutoEngine.Application.GeoMapExport;

/// <summary>Um <c>.geomap.json</c> de rede dentro do pacote: nome no <c>.zip</c> e conteúdo.</summary>
public sealed record GeoMapPackageDocument(string EntryName, string Json);

/// <summary>
/// Pacote único <c>.geomap.zip</c> do <c>GEOAUTO3GEOMAPEXPORT</c> (DEC-039 do GeoMap, pedido do usuário em
/// 02/12/2026): as redes em <c>redes/</c> e, quando há vídeo-inspeção, o <c>anomalias.geomap.json</c> e as
/// fotos em <c>imagens/</c>, como no pacote de anomalias do M5.4. O GeoMap importa as redes primeiro.
/// </summary>
public static class GeoMapPackageWriter
{
    public const string FileExtension = ".geomap.zip";
    public const string NetworksFolder = "redes/";

    /// <summary>Nome da rede dentro do pacote, sem o projeto: <c>redes/rede-&lt;layer&gt;[-blocos].geomap.json</c>.</summary>
    public static string NetworkEntryName(GeoMapLayerNetwork network) =>
        NetworksFolder + GeoMapLayerNetworks.FilePath("rede", network);

    /// <param name="anomalies">Pacote de anomalias da inspeção carregada, ou <c>null</c> sem inspeção.</param>
    /// <param name="openImage">Abre a foto do PC para leitura (no CAD, <c>File.OpenRead</c>).</param>
    public static void Write(
        Stream output,
        IReadOnlyList<GeoMapPackageDocument> networks,
        InspectionMapPackage? anomalies,
        Func<string, Stream> openImage,
        DateTimeOffset exportedAt)
    {
        ArgumentNullException.ThrowIfNull(output);
        ArgumentNullException.ThrowIfNull(networks);
        ArgumentNullException.ThrowIfNull(openImage);

        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var network in networks)
        {
            if (!names.Add(network.EntryName))
            {
                throw new ArgumentException($"Duas redes com o mesmo nome no pacote: {network.EntryName}.", nameof(networks));
            }
        }

        using var archive = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true);
        foreach (var network in networks)
        {
            AddText(archive, network.EntryName, network.Json, exportedAt);
        }

        if (anomalies is not null)
        {
            InspectionMapPackageWriter.AddTo(archive, anomalies, openImage);
        }
    }

    internal static void AddText(ZipArchive archive, string entryName, string text, DateTimeOffset timestamp)
    {
        var entry = archive.CreateEntry(entryName, CompressionLevel.Optimal);
        entry.LastWriteTime = timestamp;
        using var stream = entry.Open();
        var bytes = new UTF8Encoding(false).GetBytes(text);
        stream.Write(bytes, 0, bytes.Length);
    }
}
