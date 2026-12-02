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
            if (!HasReceivedInspection(out var reportCode))
            {
                editor.WriteMessage(
                    "\nGeoAutoEngine: nenhuma inspeção recebida nesta sessão do Civil 3D. Envie do GeoAutoDocs " +
                    "(ou importe o .geoadocs.json pela paleta) e rode o comando de novo.\n");
                return;
            }

            // Mesmas respostas do GEOAUTO3GEOMAPEXPORT: o pacote cai no mesmo projeto do mapa.
            // EPSG e projeto automáticos; unidade sempre metro (pedido do usuário, 02/12/2026).
            var drawingName = Path.GetFileNameWithoutExtension(document.Name);
            editor.WriteMessage($"\nGeoAutoEngine: relatório {reportCode}.");
            var saved = AutoCadGeoMapExportDefaults.Read(document.Database);
            if (!TryPromptProject(editor, saved, drawingName, out var projectExternalId, out var projectName) ||
                !TryResolveCrs(document.Database, editor, saved, out var sourceCrs))
            {
                editor.WriteMessage("\nGeoAutoEngine: pacote de anomalias cancelado.\n");
                return;
            }

            WarnIfNotMetres(document.Database, editor);
            var anomalies = TryBuildAnomalies(
                document,
                editor,
                sourceCrs,
                projectExternalId,
                projectName,
                DateTimeOffset.UtcNow,
                Array.Empty<GeoMapExportFeature>());
            if (anomalies is null)
            {
                return;
            }

            var package = anomalies.Package;
            using var dialog = new SaveFileDialog
            {
                AddExtension = true,
                DefaultExt = "geomap.zip",
                FileName = InspectionMapPackageBuilder.SuggestedFileName(anomalies.Session),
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
            var written = AutoCadGeoMapPolylineReader.WriteFeatureIds(document, anomalies.PendingWrites);
            var path = dialog.FileName;
            using (var output = File.Create(path))
            {
                InspectionMapPackageWriter.Write(output, package, File.OpenRead);
            }

            WriteWarnings(editor, package.Warnings);
            var photos = PhotoCount(package);
            editor.WriteMessage(
                $"\nGeoAutoEngine: {package.ExportedCount} de {package.OccurrenceCount} ocorrência(s) e {photos} foto(s) " +
                $"no pacote -> {path}" +
                "\nGeoAutoEngine: para levar redes e anomalias juntas num pacote só, use o GEOAUTO3GEOMAPEXPORT.");
            var defaultsChanged = SaveDefaults(document.Database, sourceCrs, projectExternalId, projectName);
            if (written > 0)
            {
                editor.WriteMessage(
                    $"\nGeoAutoEngine: {written} tubo(s) receberam o código próprio. Salve o DWG e exporte as redes " +
                    "de novo (GEOAUTO3GEOMAPEXPORT) para o mapa ter esses códigos.");
            }
            else if (defaultsChanged)
            {
                editor.WriteMessage("\nGeoAutoEngine: o desenho guardou as respostas desta exportação. Salve o DWG.");
            }

            editor.WriteMessage("\n");
            LogAnomalies(anomalies, path);
        }
        catch (System.Exception exception) when (exception is not StackOverflowException and not OutOfMemoryException)
        {
            PluginLog.Error("Pacote de anomalias para o GeoMap", exception);
            editor.WriteMessage($"\nGeoAutoEngine: não foi possível gerar o pacote de anomalias. {exception.Message}\n");
        }
    }

    // A inspeção recebida do GAD nesta sessão do Civil 3D, quando a sessão e o documento são do mesmo relatório.
    private static bool HasReceivedInspection(out string reportCode)
    {
        var session = VideoInspectionRuntime.CurrentSession;
        var received = VideoInspectionRuntime.CurrentDocument;
        var ok = session is not null && received is not null && received.Report.ReportId == session.ReportId;
        reportCode = ok ? session!.ReportCode : string.Empty;
        return ok;
    }

    /// <summary>Pacote de anomalias montado e os códigos novos de tubo que ele precisa gravar no desenho.</summary>
    private sealed record AnomalyExport(
        VideoInspectionSession Session,
        InspectionMapPackage Package,
        IReadOnlyList<GeoMapFeatureIdWrite> PendingWrites);

    // Monta o pacote de anomalias da inspeção recebida (M5.4), para o GEOAUTO3VIMAPEXPORT e para o pacote único do
    // GEOAUTO3GEOMAPEXPORT (DEC-039). Os tubos já lidos pela exportação das redes ("alreadyRead") são usados como
    // estão, para o código próprio de um tubo novo ser o mesmo nas redes e nas anomalias; só os outros são lidos aqui.
    // Devolve null, com o motivo na linha de comando, quando não há o que exportar.
    private static AnomalyExport? TryBuildAnomalies(
        Autodesk.AutoCAD.ApplicationServices.Document document,
        Editor editor,
        string sourceCrs,
        string projectExternalId,
        string projectName,
        DateTimeOffset exportedAt,
        IReadOnlyList<GeoMapExportFeature> alreadyRead)
    {
        var session = VideoInspectionRuntime.CurrentSession;
        var received = VideoInspectionRuntime.CurrentDocument;
        if (session is null || received is null || received.Report.ReportId != session.ReportId)
        {
            return null;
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
                "neste desenho. Associe os trechos pela paleta da vídeo-inspeção.");
            return null;
        }

        if (lostPipes.Count > 0)
        {
            editor.WriteMessage(
                $"\nGeoAutoEngine: o tubo associado não existe mais no desenho: {string.Join(", ", lostPipes)}.");
        }

        var featuresByHandle = alreadyRead
            .Where(feature => feature.Block is null)
            .GroupBy(feature => HandleValue(feature.CadHandle))
            .ToDictionary(group => group.Key, group => group.First());
        var missing = associations
            .Where(item => !featuresByHandle.ContainsKey(item.Pipe.Handle.Value))
            .Select(item => item.Pipe)
            .Distinct()
            .ToArray();
        IReadOnlyList<GeoMapFeatureIdWrite> pendingWrites = Array.Empty<GeoMapFeatureIdWrite>();
        if (missing.Length > 0)
        {
            var read = AutoCadGeoMapPolylineReader.Read(document, missing);
            pendingWrites = read.PendingWrites;
            foreach (var feature in read.Features.Where(feature => feature.Block is null))
            {
                var handle = HandleValue(feature.CadHandle);
                if (!featuresByHandle.ContainsKey(handle))
                {
                    featuresByHandle[handle] = feature;
                }
            }
        }

        const string units = GeoMapCoordinateSystem.Units;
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

        // 2. Monta e confere tudo antes de perguntar onde gravar.
        var package = InspectionMapPackageBuilder.Build(
            new InspectionMapPackageRequest(
                sourceCrs,
                units,
                projectExternalId,
                projectName,
                exportedAt,
                session,
                received,
                pipes,
                DrawingUnitsPerMetre: 1.0),
            File.Exists);
        editor.WriteMessage(
            $"\nGeoAutoEngine: relatório {session.ReportCode}: {associations.Count} trecho(s) com tubo, " +
            $"{package.ExportedCount} de {package.OccurrenceCount} ocorrência(s) posicionada(s).");
        if (package.ExportedCount == 0)
        {
            WriteWarnings(editor, package.Warnings);
            editor.WriteMessage("\nGeoAutoEngine: nenhuma ocorrência pôde ser posicionada; as anomalias ficam de fora.");
            return null;
        }

        return new AnomalyExport(session, package, pendingWrites);
    }

    private static int PhotoCount(InspectionMapPackage package) =>
        package.Images.Select(image => image.EntryName).Distinct(StringComparer.OrdinalIgnoreCase).Count();

    private static void LogAnomalies(AnomalyExport anomalies, string path)
    {
        var package = anomalies.Package;
        PluginLog.Information(
            $"Pacote de anomalias: relatório {anomalies.Session.ReportCode}; ocorrências={package.ExportedCount}/" +
            $"{package.OccurrenceCount}; fotos={PhotoCount(package)}; avisos={package.Warnings.Count}; arquivo={path}.");
        foreach (var warning in package.Warnings)
        {
            PluginLog.Information("Pacote de anomalias, aviso: " + warning);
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

    private static long HandleValue(string handle) =>
        long.TryParse(handle, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var value) ? value : -1;
}
