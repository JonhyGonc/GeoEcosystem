using System.Globalization;
using System.IO;
using System.Windows.Forms;
using Autodesk.AutoCAD.DatabaseServices;
using Autodesk.AutoCAD.EditorInput;
using Autodesk.AutoCAD.Runtime;
using GeoAutoEngine.Application.GeoMapExport;
using GeoAutoEngine.Application.VideoInspection;
using GeoAutoEngine.Cad2026.GeoMapExport;
using GeoAutoEngine.Cad2026.VideoInspection;
using GeoAutoEngine.Plugin.VideoInspection;
using AutoCadApplication = Autodesk.AutoCAD.ApplicationServices.Core.Application;

namespace GeoAutoEngine.Plugin;

// M5.4, parte 2 (DEC-ECO-0004): pacote de anomalias da vídeo-inspeção para o GeoMap (.geomap.zip).
public sealed partial class GeoMapExportCommands
{
    private const int MaximumWarningsOnCommandLine = 25;

    // Sem NoUndoMarker: tubo associado que ainda não tinha código próprio recebe um (DEC-ECO-0003), como no
    // GEOAUTO3GEOMAPEXPORT, para a anomalia apontar para o mesmo tubo do mapa.
    [CommandMethod("GEOAUTO3VIMAPEXPORT", CommandFlags.Modal)]
    public void ExportInspectionMapPackage()
    {
        var document = AutoCadApplication.DocumentManager.MdiActiveDocument;
        if (document is null)
        {
            return;
        }

        var editor = document.Editor;
        try
        {
            var session = VideoInspectionRuntime.CurrentSession;
            var received = VideoInspectionRuntime.CurrentDocument;
            if (session is null || received is null || received.Report.ReportId != session.ReportId)
            {
                editor.WriteMessage(
                    "\nGeoAutoEngine: nenhuma inspeção recebida nesta sessão do Civil 3D. Envie do GeoAutoDocs " +
                    "(ou importe o .geoadocs.json pela paleta) e rode o comando de novo.\n");
                return;
            }

            // 1. Tubo de cada trecho associado, pela associação gravada no desenho.
            var store = new AutoCadInspectionAssociationStore();
            var associations = new List<(InspectionSectionSession Section, CadSectionAssociation Association, ObjectId Pipe)>();
            var lostPipes = new List<string>();
            foreach (var section in session.Sections)
            {
                var association = store.Load(document.Database, session.ReportId, section.SectionId);
                if (association is null)
                {
                    continue;
                }

                using var transaction = document.Database.TransactionManager.StartOpenCloseTransaction();
                if (AutoCadInspectionAssociationStore.TryResolvePolyline(
                        document.Database,
                        transaction,
                        association.GeometryHandle,
                        OpenMode.ForRead,
                        out var polyline) &&
                    polyline is not null)
                {
                    associations.Add((section, association, polyline.ObjectId));
                }
                else
                {
                    lostPipes.Add(section.Name);
                }
            }

            if (associations.Count == 0)
            {
                editor.WriteMessage(
                    $"\nGeoAutoEngine: nenhum trecho do relatório {session.ReportCode} está associado a um tubo " +
                    "neste desenho. Associe os trechos pela paleta da vídeo-inspeção e rode o comando de novo.\n");
                return;
            }

            if (lostPipes.Count > 0)
            {
                editor.WriteMessage(
                    $"\nGeoAutoEngine: o tubo associado não existe mais no desenho: {string.Join(", ", lostPipes)}.");
            }

            var read = AutoCadGeoMapPolylineReader.Read(
                document,
                associations.Select(item => item.Pipe).Distinct().ToArray());
            var featuresByHandle = read.Features
                .Where(feature => feature.Block is null)
                .GroupBy(feature => HandleValue(feature.CadHandle))
                .ToDictionary(group => group.Key, group => group.First());

            // 2. Mesmas perguntas do GEOAUTO3GEOMAPEXPORT: o pacote cai no mesmo projeto do mapa.
            var drawingName = Path.GetFileNameWithoutExtension(document.Name);
            editor.WriteMessage(
                $"\nGeoAutoEngine: relatório {session.ReportCode}: {associations.Count} trecho(s) com tubo, " +
                $"{session.OccurrenceCount} ocorrência(s). Use o mesmo projeto e o mesmo CRS da exportação das redes.");
            if (!TryPrompt(editor, "Identificador do projeto", drawingName, out var projectExternalId) ||
                !TryPrompt(editor, "Nome do projeto", drawingName, out var projectName) ||
                !TryPromptCrs(editor, out var sourceCrs) ||
                !TryPrompt(
                    editor,
                    "Unidade (metre, foot ou us-survey-foot)",
                    DrawingUnit(document.Database),
                    out var unitsAnswer))
            {
                editor.WriteMessage("\nGeoAutoEngine: pacote de anomalias cancelado.\n");
                return;
            }

            var units = unitsAnswer.Trim().ToLowerInvariant();
            if (!TryDrawingUnitsPerMetre(units, out var drawingUnitsPerMetre))
            {
                editor.WriteMessage(
                    $"\nGeoAutoEngine: o pacote de anomalias precisa de um desenho em metros ou pés (\"{unitsAnswer}\").\n");
                return;
            }

            var pipes = new Dictionary<Guid, InspectionMapPipe>();
            foreach (var (section, association, _) in associations)
            {
                if (!featuresByHandle.TryGetValue(HandleValue(association.GeometryHandle), out var feature))
                {
                    continue;
                }

                pipes[section.SectionId] = new InspectionMapPipe(
                    GeoMapArcTessellation.Positions(
                        feature.Vertices,
                        feature.Bulges,
                        feature.IsClosed,
                        GeoMapArcTessellation.ToleranceFor(units)),
                    association.Direction,
                    feature.SourceId,
                    feature.SourceLayer);
            }

            // 3. Monta e confere tudo antes de perguntar onde gravar.
            var package = InspectionMapPackageBuilder.Build(
                new InspectionMapPackageRequest(
                    sourceCrs,
                    units,
                    projectExternalId,
                    projectName,
                    DateTimeOffset.UtcNow,
                    session,
                    received,
                    pipes,
                    drawingUnitsPerMetre),
                File.Exists);
            if (package.ExportedCount == 0)
            {
                WriteWarnings(editor, package.Warnings);
                editor.WriteMessage("\nGeoAutoEngine: nenhuma ocorrência pôde ser posicionada; o pacote não foi gravado.\n");
                return;
            }

            using var dialog = new SaveFileDialog
            {
                AddExtension = true,
                DefaultExt = "geomap.zip",
                FileName = InspectionMapPackageBuilder.SuggestedFileName(session),
                Filter = "Pacote GeoMap com fotos (*.geomap.zip)|*.geomap.zip",
                OverwritePrompt = true,
                RestoreDirectory = true,
                Title = "Salvar o pacote de anomalias para o GeoMap",
            };
            if (dialog.ShowDialog() != DialogResult.OK)
            {
                editor.WriteMessage("\nGeoAutoEngine: pacote de anomalias cancelado.\n");
                return;
            }

            // Códigos novos dos tubos antes do arquivo, como no GEOAUTO3GEOMAPEXPORT (DEC-ECO-0003).
            var written = AutoCadGeoMapPolylineReader.WriteFeatureIds(document, read.PendingWrites);
            var path = dialog.FileName;
            using (var output = File.Create(path))
            {
                InspectionMapPackageWriter.Write(output, package, File.OpenRead);
            }

            WriteWarnings(editor, package.Warnings);
            var photos = package.Images.Select(image => image.EntryName).Distinct(StringComparer.OrdinalIgnoreCase).Count();
            editor.WriteMessage(
                $"\nGeoAutoEngine: {package.ExportedCount} de {package.OccurrenceCount} ocorrência(s) e {photos} foto(s) " +
                $"no pacote -> {path}" +
                "\nGeoAutoEngine: importe o pacote no GeoMap pelo botão Importar (a partir do M5.5).");
            if (written > 0)
            {
                editor.WriteMessage(
                    $"\nGeoAutoEngine: {written} tubo(s) receberam o código próprio. Salve o DWG e exporte as redes " +
                    "de novo (GEOAUTO3GEOMAPEXPORT) para o mapa ter esses códigos.");
            }

            editor.WriteMessage("\n");
            PluginLog.Information(
                $"Pacote de anomalias: relatório {session.ReportCode}; ocorrências={package.ExportedCount}/" +
                $"{package.OccurrenceCount}; fotos={photos}; avisos={package.Warnings.Count}; arquivo={path}.");
            foreach (var warning in package.Warnings)
            {
                PluginLog.Information("Pacote de anomalias, aviso: " + warning);
            }
        }
        catch (System.Exception exception) when (exception is not StackOverflowException and not OutOfMemoryException)
        {
            PluginLog.Error("Pacote de anomalias para o GeoMap", exception);
            editor.WriteMessage($"\nGeoAutoEngine: não foi possível gerar o pacote de anomalias. {exception.Message}\n");
        }
    }

    private static void WriteWarnings(Editor editor, IReadOnlyList<string> warnings)
    {
        foreach (var warning in warnings.Take(MaximumWarningsOnCommandLine))
        {
            editor.WriteMessage($"\nGeoAutoEngine: aviso: {warning}");
        }

        if (warnings.Count > MaximumWarningsOnCommandLine)
        {
            editor.WriteMessage(
                $"\nGeoAutoEngine: e mais {warnings.Count - MaximumWarningsOnCommandLine} aviso(s); todos estão no log.");
        }
    }

    private static bool TryDrawingUnitsPerMetre(string units, out double drawingUnitsPerMetre)
    {
        drawingUnitsPerMetre = units switch
        {
            "metre" => 1.0,
            "foot" => 1 / 0.3048,
            "us-survey-foot" => 3937d / 1200d,
            _ => 0,
        };
        return drawingUnitsPerMetre > 0;
    }

    private static long HandleValue(string handle) =>
        long.TryParse(handle, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var value) ? value : -1;
}
