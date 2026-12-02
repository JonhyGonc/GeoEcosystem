using Autodesk.AutoCAD.DatabaseServices;
using GeoAutoEngine.Application.GeoMapExport;
using AutoCadApplication = Autodesk.AutoCAD.ApplicationServices.Core.Application;
using HostMapApplicationServices = Autodesk.Gis.Map.HostMapApplicationServices;

namespace GeoAutoEngine.Cad2026.GeoMapExport;

/// <summary>
/// EPSG e projeto automáticos nas exportações para o GeoMap (pedido do usuário, 02/12/2026):
/// <list type="bullet">
/// <item>sistema de coordenadas configurado no desenho (Civil 3D/Map 3D, localização geográfica);</item>
/// <item>respostas da última exportação, guardadas no próprio DWG (XRecord <see cref="EntryName"/> no dicionário
/// de objetos nomeados).</item>
/// </list>
/// </summary>
public static class AutoCadGeoMapExportDefaults
{
    public const string EntryName = "GEOAUTOENGINE_GEOMAP_EXPORT";

    /// <summary>
    /// Os textos do sistema de coordenadas do desenho, na ordem de confiança: o do Civil 3D/Map 3D (Configurações
    /// do desenho → Unidades e zona), o da localização geográfica e a variável CGEOCS. Fontes ausentes ficam de fora.
    /// </summary>
    public static IReadOnlyList<string> DrawingCoordinateSystems(Database database)
    {
        if (database is null)
        {
            throw new ArgumentNullException(nameof(database));
        }

        var found = new List<string>();
        AddIfPresent(found, () => HostMapApplicationServices.Application.ActiveProject.Projection);
        AddIfPresent(found, () => GeoLocationCoordinateSystem(database));
        AddIfPresent(found, () => Convert.ToString(AutoCadApplication.GetSystemVariable("CGEOCS"), System.Globalization.CultureInfo.InvariantCulture));
        return found;
    }

    public static GeoMapExportDefaults Read(Database database)
    {
        if (database is null)
        {
            throw new ArgumentNullException(nameof(database));
        }

        using var transaction = database.TransactionManager.StartOpenCloseTransaction();
        var namedObjects = (DBDictionary)transaction.GetObject(database.NamedObjectsDictionaryId, OpenMode.ForRead);
        if (!namedObjects.Contains(EntryName) ||
            transaction.GetObject(namedObjects.GetAt(EntryName), OpenMode.ForRead) is not Xrecord record ||
            record.Data is null)
        {
            return GeoMapExportDefaults.Empty;
        }

        return GeoMapExportDefaults.Decode(record.Data.AsArray()
            .Where(value => value.TypeCode == (short)DxfCode.Text)
            .Select(value => value.Value as string ?? string.Empty));
    }

    /// <summary>Grava as respostas usadas; devolve <c>true</c> quando o desenho mudou.</summary>
    public static bool Write(Database database, GeoMapExportDefaults defaults)
    {
        if (database is null)
        {
            throw new ArgumentNullException(nameof(database));
        }

        if (defaults is null)
        {
            throw new ArgumentNullException(nameof(defaults));
        }

        if (Read(database) == defaults)
        {
            return false;
        }

        using var transaction = database.TransactionManager.StartTransaction();
        var namedObjects = (DBDictionary)transaction.GetObject(database.NamedObjectsDictionaryId, OpenMode.ForRead);
        var data = new ResultBuffer(defaults.Encode()
            .Select(line => new TypedValue((int)DxfCode.Text, line))
            .ToArray());
        if (namedObjects.Contains(EntryName) &&
            transaction.GetObject(namedObjects.GetAt(EntryName), OpenMode.ForWrite) is Xrecord existing)
        {
            existing.Data = data;
        }
        else
        {
            namedObjects.UpgradeOpen();
            if (namedObjects.Contains(EntryName))
            {
                namedObjects.Remove(EntryName);
            }

            var record = new Xrecord { Data = data };
            namedObjects.SetAt(EntryName, record);
            transaction.AddNewlyCreatedDBObject(record, true);
        }

        transaction.Commit();
        return true;
    }

    private static string? GeoLocationCoordinateSystem(Database database)
    {
        ObjectId geoDataId;
        try
        {
            geoDataId = database.GeoDataObject;
        }
        catch (Autodesk.AutoCAD.Runtime.Exception)
        {
            return null; // desenho sem localização geográfica
        }

        if (geoDataId.IsNull)
        {
            return null;
        }

        using var transaction = database.TransactionManager.StartOpenCloseTransaction();
        return transaction.GetObject(geoDataId, OpenMode.ForRead) is GeoLocationData geoData
            ? geoData.CoordinateSystem
            : null;
    }

    // Cada fonte pode faltar (AutoCAD sem Map 3D, desenho sem localização): a falha de uma não impede as outras.
    private static void AddIfPresent(List<string> found, Func<string?> read)
    {
        try
        {
            var value = read()?.Trim();
            if (!string.IsNullOrEmpty(value) && !found.Contains(value!, StringComparer.OrdinalIgnoreCase))
            {
                found.Add(value!);
            }
        }
        catch (System.Exception exception) when (exception is not StackOverflowException and not OutOfMemoryException)
        {
            // Fonte indisponível neste desenho; segue para a próxima.
        }
    }
}
