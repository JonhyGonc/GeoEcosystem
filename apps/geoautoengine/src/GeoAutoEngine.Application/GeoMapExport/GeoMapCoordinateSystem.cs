using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace GeoAutoEngine.Application.GeoMapExport;

/// <summary>
/// EPSG automático nas exportações para o GeoMap (pedido do usuário, 02/12/2026). Converte o sistema de coordenadas
/// configurado no desenho (código do Civil 3D/Map 3D, WKT ou EPSG) no EPSG do contrato. Só converte o que reconhece
/// com certeza: SIRGAS 2000, SAD69 e WGS 84 em UTM. O resto devolve <c>null</c> e o comando usa o EPSG guardado no
/// desenho ou pergunta.
/// </summary>
public static class GeoMapCoordinateSystem
{
    /// <summary>Os desenhos são sempre em metros (pedido do usuário, 02/12/2026).</summary>
    public const string Units = "metre";

    private static readonly Regex DirectEpsg = new(
        @"^\s*(?:EPSG\s*:\s*)?(\d{4,6})\s*$",
        RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);

    // WKT1 (AUTHORITY["EPSG","31983"]) e WKT2 (ID["EPSG",31983]): o último é o do sistema inteiro.
    private static readonly Regex WktAuthority = new(
        @"(?:AUTHORITY|ID)\s*\[\s*""EPSG""\s*,\s*""?(\d{4,6})""?\s*\]",
        RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);

    // Fuso seguido do hemisfério, como "23S", "23 S" ou "-23S" (o "84" de "UTM84-23S" não é fuso).
    private static readonly Regex UtmZone = new(
        @"(?<![0-9])([0-9]{1,2}) ?([NS])(?![A-Z0-9])",
        RegexOptions.CultureInvariant);

    /// <summary>"31983", "epsg:31983" ou "EPSG:31983" viram "EPSG:31983"; o resto, <c>null</c>.</summary>
    public static string? NormalizeEpsg(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var match = DirectEpsg.Match(value!);
        return match.Success &&
               int.TryParse(match.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var code) &&
               code > 0
            ? Format(code)
            : null;
    }

    /// <summary>EPSG do sistema de coordenadas do desenho, ou <c>null</c> quando não dá para ter certeza.</summary>
    public static string? ToEpsg(string? coordinateSystem)
    {
        if (string.IsNullOrWhiteSpace(coordinateSystem))
        {
            return null;
        }

        if (NormalizeEpsg(coordinateSystem) is { } direct)
        {
            return direct;
        }

        var authorities = WktAuthority.Matches(coordinateSystem!);
        if (authorities.Count > 0)
        {
            return Format(int.Parse(
                authorities[authorities.Count - 1].Groups[1].Value,
                NumberStyles.None,
                CultureInfo.InvariantCulture));
        }

        var words = Words(coordinateSystem!);
        var compact = words.Replace(" ", string.Empty);
        if (!compact.Contains("UTM"))
        {
            return null;
        }

        var zones = UtmZone.Matches(words);
        if (zones.Count != 1)
        {
            return null;
        }

        var zone = int.Parse(zones[0].Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture);
        var south = zones[0].Groups[2].Value == "S";
        int? code = Datum(compact) switch
        {
            KnownDatum.Sirgas2000 when south && zone is >= 18 and <= 25 => 31960 + zone,
            KnownDatum.Sirgas2000 when !south && zone is >= 18 and <= 22 => 31954 + zone,
            KnownDatum.Sad69 when south && zone is >= 18 and <= 25 => 29170 + zone,
            KnownDatum.Sad69 when !south && zone is >= 18 and <= 22 => 29150 + zone,
            KnownDatum.Wgs84 when zone is >= 1 and <= 60 => (south ? 32700 : 32600) + zone,
            _ => null,
        };
        return code is { } value ? Format(value) : null;
    }

    private static KnownDatum Datum(string compact)
    {
        if (compact.Contains("SIRGAS2000") || compact.Contains("SIR2000"))
        {
            return KnownDatum.Sirgas2000;
        }

        // SAD69(96) tem outros códigos EPSG: fica de fora.
        if (compact.Contains("SAD69") && !compact.Contains("SAD6996") && !compact.Contains("SAD69/96"))
        {
            return KnownDatum.Sad69;
        }

        return compact.Contains("WGS84") || compact.Contains("UTM84") ? KnownDatum.Wgs84 : KnownDatum.Unknown;
    }

    // Maiúsculas, sem acento, e tudo que não é letra nem número vira um espaço.
    private static string Words(string value)
    {
        var builder = new StringBuilder(value.Length);
        foreach (var character in value.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(character) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            var upper = char.ToUpperInvariant(character);
            builder.Append((upper is >= 'A' and <= 'Z') || char.IsDigit(upper) ? upper : ' ');
        }

        return Regex.Replace(builder.ToString(), " +", " ").Trim();
    }

    private static string Format(int code) => "EPSG:" + code.ToString(CultureInfo.InvariantCulture);

    private enum KnownDatum
    {
        Unknown,
        Sirgas2000,
        Sad69,
        Wgs84,
    }
}

/// <summary>Respostas da última exportação, guardadas no próprio desenho (pedido do usuário, 02/12/2026).</summary>
public sealed record GeoMapExportDefaults(string? SourceCrs, string? ProjectExternalId, string? ProjectName)
{
    public static GeoMapExportDefaults Empty { get; } = new(null, null, null);

    private const string CrsKey = "crs";
    private const string ProjectIdKey = "projectId";
    private const string ProjectNameKey = "projectName";

    /// <summary>Uma linha "chave=valor" por resposta, na ordem fixa.</summary>
    public IReadOnlyList<string> Encode()
    {
        var lines = new List<string>();
        Add(lines, CrsKey, SourceCrs);
        Add(lines, ProjectIdKey, ProjectExternalId);
        Add(lines, ProjectNameKey, ProjectName);
        return lines;
    }

    public static GeoMapExportDefaults Decode(IEnumerable<string> lines)
    {
        if (lines is null)
        {
            throw new ArgumentNullException(nameof(lines));
        }

        string? crs = null, projectId = null, projectName = null;
        foreach (var line in lines)
        {
            if (line is null)
            {
                continue;
            }

            var separator = line.IndexOf('=');
            if (separator <= 0)
            {
                continue;
            }

            var value = line.Substring(separator + 1).Trim();
            if (value.Length == 0)
            {
                continue;
            }

            switch (line.Substring(0, separator))
            {
                case CrsKey:
                    crs = GeoMapCoordinateSystem.NormalizeEpsg(value);
                    break;
                case ProjectIdKey:
                    projectId = value;
                    break;
                case ProjectNameKey:
                    projectName = value;
                    break;
            }
        }

        return new GeoMapExportDefaults(crs, projectId, projectName);
    }

    private static void Add(List<string> lines, string key, string? value)
    {
        if (!string.IsNullOrWhiteSpace(value))
        {
            lines.Add($"{key}={value!.Trim()}");
        }
    }
}
