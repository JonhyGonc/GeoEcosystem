using System.Globalization;
using System.IO;
using System.Text;
using System.Windows.Forms;
using Autodesk.AutoCAD.DatabaseServices;
using Autodesk.AutoCAD.EditorInput;
using Autodesk.AutoCAD.Runtime;
using GeoAutoEngine.Application;
using GeoAutoEngine.Application.GeoMapExport;
using GeoAutoEngine.Cad2026.GeoMapExport;
using AutoCadApplication = Autodesk.AutoCAD.ApplicationServices.Core.Application;

[assembly: CommandClass(typeof(GeoAutoEngine.Plugin.GeoMapExportCommands))]

namespace GeoAutoEngine.Plugin;

public sealed partial class GeoMapExportCommands
{
    // Sem NoUndoMarker: desde o M4.3a o comando grava os códigos das feições no desenho (DEC-ECO-0003).
    [CommandMethod("GEOAUTO3GEOMAPEXPORT", CommandFlags.Modal)]
    public void ExportPolylines()
    {
        var document = AutoCadApplication.DocumentManager.MdiActiveDocument;
        if (document is null)
        {
            return;
        }

        try
        {
            var selection = SelectPolylines(
                document.Editor,
                ExportableTypes,
                "\nSelecione as linhas (Polyline, LINE, ARC) e os blocos: ");
            if (selection is null)
            {
                document.Editor.WriteMessage("\nGeoAutoEngine: exportação GeoMap cancelada.\n");
                return;
            }

            var read = AutoCadGeoMapPolylineReader.Read(document, selection);
            // Uma rede por layer (M4.3e, decisão do usuário de 16/11/2026), como a ponte DXF; os blocos de cada
            // layer vão numa rede separada (DEC-029 do GeoMap). Cada rede vira um arquivo.
            var networks = GeoMapLayerNetworks.Split(read.Features);
            var lines = read.Features.Where(feature => feature.Block is null).ToArray();
            IReadOnlyList<GeoMapExportFeature> features = read.Features;
            var inferredNetwork = InferNetwork(lines.Length > 0 ? lines : read.Features);
            var drawingName = Path.GetFileNameWithoutExtension(document.Name);
            var editor = document.Editor;
            if (read.SkippedBlocks.Count > 0)
            {
                editor.WriteMessage(
                    $"\nGeoAutoEngine: blocos deixados de fora: {GeoMapBlockRules.Describe(read.SkippedBlocks)}.\n");
            }

            editor.WriteMessage(
                $"\nGeoAutoEngine: {networks.Count} rede(s), uma por layer: " +
                string.Join(", ", networks.Select(network =>
                    $"{GeoMapLayerNetworks.NetworkName(network)} ({network.Features.Count})")) + ".\n");

            // EPSG e projeto automáticos; unidade sempre metro (pedido do usuário, 02/12/2026).
            var saved = AutoCadGeoMapExportDefaults.Read(document.Database);
            const string units = GeoMapCoordinateSystem.Units;
            if (!TryPromptProject(editor, saved, drawingName, out var projectExternalId, out var projectName) ||
                !TryPrompt(editor, "Tipo das redes", CanonicalNetworkType(inferredNetwork.NetworkId), out var networkType) ||
                !TryResolveCrs(document.Database, editor, saved, out var sourceCrs))
            {
                editor.WriteMessage("\nGeoAutoEngine: exportação GeoMap cancelada.\n");
                return;
            }

            WarnIfNotMetres(document.Database, editor);

            // Profundidades dos pontos _TG (entrega 1): associadas na hora, só leitura no desenho.
            // Tipo das peças (pela tabela GEO_PECA ou pelo nome do bloco).
            features = AddFittingTypes(document, features);
            networks = GeoMapLayerNetworks.Split(features);

            if (!TryAddDepthsForExport(
                document, features, lines, units, out var withDepths, out var depths))
            {
                editor.WriteMessage("\nGeoAutoEngine: exportação GeoMap cancelada.\n");
                return;
            }

            if (withDepths is not null)
            {
                features = withDepths;
                networks = GeoMapLayerNetworks.Split(features);
            }

            // Todos os arquivos são montados e validados antes de qualquer gravação.
            var exportedAt = DateTimeOffset.UtcNow;
            var outputs = networks
                .Select(network => CreateOutput(
                    network, read, sourceCrs, units, projectExternalId, projectName, networkType, exportedAt))
                .ToList();

            // Pacote único (DEC-039, pedido do usuário em 02/12/2026): com a inspeção recebida do GAD nesta sessão,
            // as anomalias e as fotos vão no mesmo .geomap.zip das redes, com o mesmo projeto e o mesmo EPSG.
            var hasInspection = HasReceivedInspection(out _);
            var anomalies = hasInspection
                ? TryBuildAnomalies(document, editor, sourceCrs, projectExternalId, projectName, exportedAt, features)
                : null;
            if (!hasInspection)
            {
                editor.WriteMessage(
                    "\nGeoAutoEngine: nenhuma inspeção recebida nesta sessão do Civil 3D; o pacote leva só as redes. " +
                    "Para incluir as anomalias, envie a inspeção do GeoAutoDocs e exporte de novo.");
            }

            using var dialog = new SaveFileDialog
            {
                AddExtension = true,
                DefaultExt = "geomap.zip",
                FileName = SafeFileName($"{projectExternalId}{GeoMapPackageWriter.FileExtension}"),
                Filter = "Pacote GeoMap (*.geomap.zip)|*.geomap.zip",
                OverwritePrompt = true,
                RestoreDirectory = true,
                Title = anomalies is null
                    ? "Salvar o pacote para o GeoMap (redes)"
                    : "Salvar o pacote para o GeoMap (redes, anomalias e fotos)",
            };
            if (dialog.ShowDialog() != DialogResult.OK)
            {
                editor.WriteMessage("\nGeoAutoEngine: exportação GeoMap cancelada.\n");
                return;
            }

            // Os códigos novos são gravados antes do arquivo: se a gravação falhar, os códigos já estão no
            // desenho e a próxima exportação usa os mesmos (DEC-ECO-0003).
            var written = AutoCadGeoMapPolylineReader.WriteFeatureIds(document, read.PendingWrites);
            var pipesOutsideSelection = 0;
            if (anomalies is not null)
            {
                pipesOutsideSelection = anomalies.PendingWrites.Count;
                written += AutoCadGeoMapPolylineReader.WriteFeatureIds(document, anomalies.PendingWrites);
            }

            var packagePath = dialog.FileName;
            using (var package = File.Create(packagePath))
            {
                GeoMapPackageWriter.Write(
                    package,
                    outputs
                        .Select(output => new GeoMapPackageDocument(
                            GeoMapPackageWriter.NetworkEntryName(output.Network),
                            output.Json))
                        .ToArray(),
                    anomalies?.Package,
                    File.OpenRead,
                    exportedAt);
            }

            foreach (var output in outputs)
            {
                editor.WriteMessage(
                    $"\nGeoAutoEngine: {output.Network.Features.Count} {(output.Network.IsBlocks ? "blocos" : "linhas")} " +
                    $"na rede \"{GeoMapLayerNetworks.NetworkName(output.Network)}\" (versão {output.Version}, " +
                    $"cor {output.Color ?? "nenhuma"}).");
            }

            if (anomalies is not null)
            {
                WriteWarnings(editor, anomalies.Package.Warnings);
                editor.WriteMessage(
                    $"\nGeoAutoEngine: {anomalies.Package.ExportedCount} anomalia(s) e {PhotoCount(anomalies.Package)} " +
                    "foto(s) da vídeo-inspeção no mesmo pacote.");
                if (pipesOutsideSelection > 0)
                {
                    editor.WriteMessage(
                        $"\nGeoAutoEngine: aviso: {pipesOutsideSelection} tubo(s) da inspeção não estavam na seleção; " +
                        "as anomalias deles vão no pacote, mas esses tubos não. Selecione também essas layers.");
                }

                LogAnomalies(anomalies, packagePath);
            }

            editor.WriteMessage($"\nGeoAutoEngine: pacote -> {packagePath}" +
                                "\nGeoAutoEngine: no GeoMap, importe esse .zip pelo botão Importar.");

            if (depths is not null)
            {
                var diagnosticPath = DepthDiagnosticPath(
                    PackageStem(packagePath) + GeoMapBlockRules.FileExtension);
                File.WriteAllText(diagnosticPath, PipeDepthReport.DiagnosticCsv(depths), new UTF8Encoding(true));
                editor.WriteMessage(
                    $"\nGeoAutoEngine: profundidades em {depths.PipesWithMeasurements} de {depths.Pipes.Count} linhas; " +
                    $"diagnóstico -> {diagnosticPath}" +
                    "\nGeoAutoEngine: essas profundidades não estão gravadas no desenho (provisórias). " +
                    "Para gravar e poder corrigir à mão, use GEOAUTO3DEPTHSCAN.");
            }

            editor.WriteMessage(
                $"\nGeoAutoEngine: códigos novos={read.AssignedCount}; renovados por cópia/BREAK={read.RenewedCount}; " +
                $"mantidos={read.Features.Count - written}.\n");
            var defaultsChanged = SaveDefaults(document.Database, sourceCrs, projectExternalId, projectName);
            if (written > 0 || defaultsChanged)
            {
                editor.WriteMessage(
                    "\nGeoAutoEngine: o desenho recebeu os códigos das feições ou as respostas desta exportação. " +
                    "Salve o DWG para mantê-los.\n");
            }

            PluginLog.Information(
                $"Exportação GeoMap: {read.Features.Count} feição(ões) em {outputs.Count} rede(s) -> {packagePath}; " +
                $"novos={read.AssignedCount}; renovados={read.RenewedCount}; " +
                $"fora={GeoMapBlockRules.Describe(read.SkippedBlocks)}.");
        }
        catch (System.Exception exception) when (exception is not StackOverflowException and not OutOfMemoryException)
        {
            PluginLog.Error("Exportação de Polyline para o GeoMap", exception);
            document.Editor.WriteMessage($"\nGeoAutoEngine: não foi possível exportar para o GeoMap. {exception.Message}\n");
        }
    }

    private static NetworkOutput CreateOutput(
        GeoMapLayerNetwork network,
        GeoMapPolylineReadResult read,
        string sourceCrs,
        string units,
        string projectExternalId,
        string projectName,
        string networkType,
        DateTimeOffset exportedAt)
    {
        var color = GeoMapLayerColor.ChooseNetworkColor(network.Features, read.LayerColors);
        var request = new GeoMapExportRequest(
            sourceCrs,
            units.Trim().ToLowerInvariant(),
            projectExternalId,
            projectName,
            GeoMapLayerNetworks.NetworkExternalId(projectExternalId, network),
            GeoMapLayerNetworks.NetworkName(network),
            networkType,
            exportedAt,
            network.Features,
            color.Color);
        return new NetworkOutput(
            network,
            GeoMapExportSerializer.ContractVersionFor(request),
            color.Color,
            GeoMapExportSerializer.Serialize(request));
    }

    private sealed record NetworkOutput(GeoMapLayerNetwork Network, string Version, string? Color, string Json);

    // Seleção por layer (M4.3e): o usuário digita as layers (aceita curinga e vírgula) e o comando pega todas as
    // entidades exportáveis delas no espaço do modelo. Ou seleciona os objetos, como antes.
    private const string ExportableTypes = "LWPOLYLINE,LINE,ARC,INSERT";

    private static ObjectId[]? SelectPolylines(Editor editor, string types, string objectsMessage)
    {
        var mode = new PromptKeywordOptions("\nSelecionar por")
        {
            AllowNone = true,
        };
        mode.Keywords.Add("Layers");
        mode.Keywords.Add("Objetos");
        mode.Keywords.Default = "Layers";
        var modeResult = editor.GetKeywords(mode);
        if (modeResult.Status is not (PromptStatus.OK or PromptStatus.None))
        {
            return null;
        }

        if (modeResult.Status == PromptStatus.OK && modeResult.StringResult == "Objetos")
        {
            var options = new PromptSelectionOptions
            {
                MessageForAdding = objectsMessage,
                MessageForRemoval = "\nRemova entidades da seleção: ",
            };
            var picked = editor.GetSelection(options, new SelectionFilter(
            [
                new TypedValue((int)DxfCode.Start, types),
            ]));
            return picked.Status == PromptStatus.OK ? picked.Value.GetObjectIds() : null;
        }

        if (!TryPrompt(editor, "Layers (curinga e vírgula, ex.: RD_*,TÊ)", null, out var layers) ||
            string.IsNullOrWhiteSpace(layers))
        {
            return null;
        }

        var all = editor.SelectAll(new SelectionFilter(
        [
            new TypedValue((int)DxfCode.Start, types),
            new TypedValue((int)DxfCode.LayerName, layers),
            // Só o espaço do modelo, como a ponte DXF.
            new TypedValue((int)DxfCode.LayoutName, "Model"),
        ]));
        if (all.Status != PromptStatus.OK)
        {
            editor.WriteMessage($"\nGeoAutoEngine: nenhuma linha ou bloco nas layers {layers}.");
            return null;
        }

        return all.Value.GetObjectIds();
    }

    private static bool TryPrompt(
        Editor editor,
        string label,
        string? defaultValue,
        out string value)
    {
        // Com valor padrão, o próprio AutoCAD mostra " <padrão>: " depois do texto. Antes o texto
        // também trazia o padrão, e ele aparecia duas vezes na linha de comando.
        var message = string.IsNullOrWhiteSpace(defaultValue) ? $"\n{label}: " : $"\n{label}";
        var options = new PromptStringOptions(message)
        {
            AllowSpaces = true,
        };
        if (!string.IsNullOrWhiteSpace(defaultValue))
        {
            options.DefaultValue = defaultValue;
            options.UseDefaultValue = true;
        }

        var result = editor.GetString(options);
        value = result.StringResult?.Trim() ?? string.Empty;
        return result.Status == PromptStatus.OK;
    }

    // Pedido do usuário (02/12/2026): o identificador e o nome do projeto da última exportação deste desenho
    // viram o padrão (Enter aceita), para as redes e o pacote de anomalias caírem no mesmo projeto.
    private static bool TryPromptProject(
        Editor editor,
        GeoMapExportDefaults saved,
        string drawingName,
        out string projectExternalId,
        out string projectName)
    {
        projectName = string.Empty;
        return TryPrompt(editor, "Identificador do projeto", saved.ProjectExternalId ?? drawingName, out projectExternalId) &&
               TryPrompt(editor, "Nome do projeto", saved.ProjectName ?? drawingName, out projectName);
    }

    // EPSG automático (pedido do usuário, 02/12/2026), nesta ordem:
    // 1. o sistema de coordenadas configurado no desenho (Civil 3D/Map 3D ou localização geográfica);
    // 2. o EPSG da última exportação deste desenho;
    // 3. só então pergunta, uma vez; a resposta fica guardada no desenho.
    // Nada é chutado: um sistema que o GeoAutoEngine não reconhece com certeza não vira EPSG.
    private static bool TryResolveCrs(
        Database database,
        Editor editor,
        GeoMapExportDefaults saved,
        out string sourceCrs)
    {
        var drawingSystems = AutoCadGeoMapExportDefaults.DrawingCoordinateSystems(database);
        foreach (var system in drawingSystems)
        {
            if (GeoMapCoordinateSystem.ToEpsg(system) is { } fromDrawing)
            {
                sourceCrs = fromDrawing;
                editor.WriteMessage(
                    $"\nGeoAutoEngine: CRS {sourceCrs}, do sistema de coordenadas do desenho ({Shorten(system)}).");
                return true;
            }
        }

        foreach (var system in drawingSystems)
        {
            editor.WriteMessage(
                $"\nGeoAutoEngine: o desenho tem o sistema de coordenadas \"{Shorten(system)}\", " +
                "que o GeoAutoEngine não converte em EPSG.");
        }

        if (saved.SourceCrs is { } savedCrs)
        {
            sourceCrs = savedCrs;
            editor.WriteMessage(
                $"\nGeoAutoEngine: CRS {sourceCrs}, o mesmo da última exportação deste desenho. Para trocar, " +
                "configure o sistema de coordenadas do desenho no Civil 3D.");
            return true;
        }

        return TryPromptCrs(editor, out sourceCrs);
    }

    // A exportação considera o desenho em metros; um INSUNITS em pés provavelmente é engano e merece aviso.
    private static void WarnIfNotMetres(Database database, Editor editor)
    {
        var drawingUnit = DrawingUnit(database);
        if (drawingUnit is not null && drawingUnit != GeoMapCoordinateSystem.Units)
        {
            editor.WriteMessage(
                $"\nGeoAutoEngine: aviso: o desenho está configurado em {drawingUnit} (INSUNITS), mas a exportação " +
                "considera tudo em metros.");
        }
    }

    private static string Shorten(string value)
    {
        var singleLine = value.Replace("\r", " ").Replace("\n", " ").Trim();
        return singleLine.Length <= 80 ? singleLine : singleLine.Substring(0, 77) + "...";
    }

    // Grava no desenho as respostas usadas; devolve true quando o desenho mudou.
    private static bool SaveDefaults(Database database, string sourceCrs, string projectExternalId, string projectName)
    {
        try
        {
            return AutoCadGeoMapExportDefaults.Write(
                database,
                new GeoMapExportDefaults(sourceCrs, projectExternalId, projectName));
        }
        catch (System.Exception exception) when (exception is not StackOverflowException and not OutOfMemoryException)
        {
            // Os arquivos já foram gravados; só a lembrança das respostas falhou.
            PluginLog.Error("Respostas da exportação GeoMap no desenho", exception);
            return false;
        }
    }

    // Sem sistema no desenho e sem EPSG guardado: pergunta, sem valor padrão. Vazio ou fora do formato:
    // pergunta de novo na hora, em vez de deixar o comando falhar depois de todas as perguntas. Esc cancela.
    private static bool TryPromptCrs(Editor editor, out string sourceCrs)
    {
        while (true)
        {
            if (!TryPrompt(editor, "CRS de origem (EPSG, ex.: 31983 ou EPSG:31983)", null, out var value))
            {
                sourceCrs = string.Empty;
                return false;
            }

            sourceCrs = NormalizeEpsg(value);
            if (IsEpsg(sourceCrs))
            {
                return true;
            }

            editor.WriteMessage(
                "\nGeoAutoEngine: informe o EPSG do sistema de coordenadas do desenho, por exemplo 31983 " +
                "(SIRGAS 2000 / UTM 23S). Esc cancela a exportação.");
        }
    }

    private static bool IsEpsg(string value) =>
        value.StartsWith("EPSG:", StringComparison.Ordinal) &&
        int.TryParse(value.Substring("EPSG:".Length), NumberStyles.None, CultureInfo.InvariantCulture, out var code) &&
        code > 0;

    private static NetworkCadDefinition InferNetwork(IReadOnlyList<GeoMapExportFeature> features)
    {
        var matches = features
            .Select(feature => NetworkCadCatalog.All.FirstOrDefault(definition =>
                definition.CurveLayers.Contains(feature.SourceLayer, StringComparer.OrdinalIgnoreCase)))
            .Where(definition => definition is not null)
            .Distinct()
            .ToArray();

        return matches.Length == 1
            ? matches[0]!
            : NetworkCadCatalog.All.First(definition => definition.NetworkId == "nao_identificada");
    }

    private static string CanonicalNetworkType(string networkId) => networkId switch
    {
        "agua_potavel" => "potable_water",
        "aguas_pluviais" => "stormwater",
        "esgoto_sanitario" => "sanitary_sewer",
        "esgoto_industrial" => "industrial_sewer",
        "rede_eletrica" => "electricity",
        "telefone" => "telephone",
        "fibra_optica" => "fiber_optic",
        "rede_incendio" => "fire_network",
        "gas" => "gas",
        "outra" => "other",
        _ => "unidentified",
    };

    private static string? DrawingUnit(Database database) => database.Insunits.ToString() switch
    {
        "Meters" => "metre",
        "Feet" => "foot",
        "USSurveyFeet" => "us-survey-foot",
        _ => null,
    };

    private static string NormalizeEpsg(string value)
    {
        value = value.Trim().ToUpperInvariant();
        return int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var epsg) && epsg > 0
            ? $"EPSG:{epsg}"
            : value;
    }

    private static string PackageStem(string packagePath) =>
        packagePath.EndsWith(GeoMapPackageWriter.FileExtension, StringComparison.OrdinalIgnoreCase)
            ? packagePath.Substring(0, packagePath.Length - GeoMapPackageWriter.FileExtension.Length)
            : Path.Combine(
                Path.GetDirectoryName(packagePath) ?? string.Empty,
                Path.GetFileNameWithoutExtension(packagePath));

    private static string SafeFileName(string value)
    {
        var invalid = Path.GetInvalidFileNameChars();
        return new string(value.Select(character => invalid.Contains(character) ? '-' : character).ToArray());
    }
}
