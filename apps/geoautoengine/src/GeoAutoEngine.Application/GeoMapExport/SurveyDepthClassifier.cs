using System.Text.RegularExpressions;
using GeoAutoEngine.Domain;

namespace GeoAutoEngine.Application.GeoMapExport;

/// <summary>
/// Lê a descrição (DESC) de um ponto do levantamento com o normalizador e o interpretador de códigos que o GAE já
/// usa nos CSVs (<see cref="SurveyCodeNormalizer"/>, <see cref="SurveyCodeInterpreter"/>), sem outro parser.
/// Só a "informação da rede" com profundidade (ex.: <c>AP1.20D300</c>, <c>E1.22D150</c>, <c>NI0.83</c>) vale como
/// profundidade da tubulação. A profundidade de caixas e PVs (ex.: <c>CXAP1.50</c>) é de outro objeto.
/// A cota (atributo COTA) nunca é lida como profundidade.
/// </summary>
public sealed class SurveyDepthClassifier
{
    private const string NetworkInformation = "Informação da rede";
    private const string UnknownRule = "DESCONHECIDO";

    /// <summary>
    /// Códigos que a análise de profundidades ignora (pedido do usuário, 18/11/2026), sozinhos ou seguidos de
    /// número/sufixo (<c>G1</c>, <c>PT-2</c>), mas não como começo de outra palavra (<c>GUIA</c>, <c>GAS</c>, <c>PTIL</c>).
    /// </summary>
    public static readonly IReadOnlyList<string> IgnoredCodes = ["G", "PT"];

    private readonly SurveyCodeNormalizer _normalizer = new();
    private readonly SurveyCodeInterpreter _interpreter = new();

    public SurveyDepthReading Classify(string? description, double maximumDepthMetres)
    {
        var original = description?.Trim() ?? string.Empty;
        var normalized = _normalizer.Normalize(original);
        if (normalized.Length == 0)
        {
            return new SurveyDepthReading(SurveyDepthKind.NoCode, null, null, null, null, "VAZIO", normalized);
        }

        if (IsIgnored(normalized))
        {
            return new SurveyDepthReading(SurveyDepthKind.Ignored, null, null, null, null, "IGNORADO", normalized);
        }

        SurveyInterpretation interpretation;
        try
        {
            interpretation = _interpreter.Interpret(original, normalized);
        }
        catch (RegexMatchTimeoutException)
        {
            return new SurveyDepthReading(SurveyDepthKind.UnknownCode, null, null, null, null, UnknownRule, normalized);
        }

        var network = interpretation.Network;
        if (interpretation.Rule == UnknownRule || !interpretation.Recognized)
        {
            return new SurveyDepthReading(SurveyDepthKind.UnknownCode, null, null, null, null, interpretation.Rule, normalized);
        }

        if (interpretation.Depth is not { } depth)
        {
            return new SurveyDepthReading(
                SurveyDepthKind.NoDepth, null, network, interpretation.Diameter, interpretation.Material,
                interpretation.Rule, normalized);
        }

        if (interpretation.Nature != NetworkInformation)
        {
            return new SurveyDepthReading(
                SurveyDepthKind.ObjectDepth, depth, network, interpretation.Diameter, interpretation.Material,
                interpretation.Rule, normalized);
        }

        var kind = depth > 0 && depth <= maximumDepthMetres ? SurveyDepthKind.PipeDepth : SurveyDepthKind.InvalidDepth;
        return new SurveyDepthReading(
            kind, depth, network, interpretation.Diameter, interpretation.Material, interpretation.Rule, normalized);
    }

    // Um número com casas decimais entre 0,05 e 10 m, solto no meio do código (ex.: "TUBO AP 1.20", "PROF=1.20").
    private static readonly Regex DecimalNumber = new(
        @"(?<![\d.])(\d{1,2}\.\d{1,3})(?![\d.])",
        RegexOptions.CultureInvariant,
        TimeSpan.FromSeconds(1));

    /// <summary>
    /// Código que o interpretador não conhece, mas que parece trazer uma profundidade: um número com casas decimais
    /// entre 0,05 e 10 m (pedido do usuário, 04/12/2026: a equipe de campo às vezes escreve fora do padrão). Não
    /// associa nada: só avisa, para a escrita ser corrigida (padrão em <c>docs/PADRAO_PROFUNDIDADES_CAMPO.md</c>).
    /// </summary>
    public static bool LooksLikeDepth(string? normalizedCode)
    {
        if (string.IsNullOrWhiteSpace(normalizedCode))
        {
            return false;
        }

        try
        {
            foreach (Match match in DecimalNumber.Matches(normalizedCode!))
            {
                if (double.TryParse(
                        match.Groups[1].Value,
                        System.Globalization.NumberStyles.AllowDecimalPoint,
                        System.Globalization.CultureInfo.InvariantCulture,
                        out var value) &&
                    value >= 0.05 && value <= 10)
                {
                    return true;
                }
            }
        }
        catch (RegexMatchTimeoutException)
        {
            return false;
        }

        return false;
    }

    private static bool IsIgnored(string normalized) => IgnoredCodes.Any(code =>
        normalized.StartsWith(code, StringComparison.Ordinal) &&
        (normalized.Length == code.Length || !char.IsLetter(normalized[code.Length])));
}
