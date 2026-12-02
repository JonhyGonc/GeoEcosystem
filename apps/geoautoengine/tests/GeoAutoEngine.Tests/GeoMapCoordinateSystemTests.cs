using GeoAutoEngine.Application.GeoMapExport;
namespace GeoAutoEngine.Tests;

public sealed class GeoMapCoordinateSystemTests
{
    [Theory]
    [Trait(\"Category\", \"FAST\")]
    [InlineData("31983", "EPSG:31983")]
    [InlineData(" epsg:31982 ", "EPSG:31982")]
    [InlineData("EPSG : 31984", "EPSG:31984")]
    [InlineData("", null)]
    [InlineData("EPSG:", null)]
    [InlineData("UTM-23S", null)]
    public void NormalizeEpsg_accepts_only_epsg_codes(string value, string? expected)
    {
        Assert.Equal(expected, GeoMapCoordinateSystem.NormalizeEpsg(value));
    }

    [Theory]
    [Trait(\"Category\", \"FAST\")]
    // Códigos da biblioteca do Civil 3D / Map 3D, nas grafias mais comuns.
    [InlineData("SIRGAS2000.UTM-23S", "EPSG:31983")]
    [InlineData("UTM-SIRGAS2000-24S", "EPSG:31984")]
    [InlineData("SIRGAS 2000 / UTM zone 22S", "EPSG:31982")]
    [InlineData("SIRGAS2000.UTM-18S", "EPSG:31978")]
    [InlineData("SIRGAS2000.UTM-20N", "EPSG:31974")]
    [InlineData("SAD69.UTM-23S", "EPSG:29193")]
    [InlineData("SAD-69 UTM 18N", "EPSG:29168")]
    [InlineData("UTM84-23S", "EPSG:32723")]
    [InlineData("WGS 84 / UTM zone 33N", "EPSG:32633")]
    // WKT: vale a autoridade do sistema inteiro, que é a última.
    [InlineData(
        "PROJCS[\"SIRGAS 2000 / UTM zone 23S\",GEOGCS[\"SIRGAS 2000\",AUTHORITY[\"EPSG\",\"4674\"]],AUTHORITY[\"EPSG\",\"31983\"]]",
        "EPSG:31983")]
    [InlineData("PROJCRS[\"SIRGAS 2000 / UTM zone 24S\",ID[\"EPSG\",31984]]", "EPSG:31984")]
    // WKT sem autoridade: cai no nome.
    [InlineData("PROJCS[\"SIRGAS_2000_UTM_Zone_25S\",GEOGCS[\"GCS_SIRGAS_2000\"]]", "EPSG:31985")]
    [InlineData("31983", "EPSG:31983")]
    public void ToEpsg_recognizes_utm_systems_used_in_brazil(string coordinateSystem, string expected)
    {
        Assert.Equal(expected, GeoMapCoordinateSystem.ToEpsg(coordinateSystem));
    }

    [Theory]
    [Trait(\"Category\", \"FAST\")]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("UTM-23S")] // sem datum
    [InlineData("SIRGAS2000.UTM-30S")] // fuso fora do Brasil
    [InlineData("SAD69/96.UTM-23S")] // SAD69(96) tem outros códigos
    [InlineData("SIRGAS2000.LL")] // geográfico
    [InlineData("CORREGO-ALEGRE.UTM-23S")]
    [InlineData("LL84")]
    public void ToEpsg_returns_null_when_it_cannot_be_sure(string? coordinateSystem)
    {
        Assert.Null(GeoMapCoordinateSystem.ToEpsg(coordinateSystem));
    }

    [Fact]
    [Trait(\"Category\", \"FAST\")]
    public void Units_are_always_metres()
    {
        Assert.Equal("metre", GeoMapCoordinateSystem.Units);
    }

    [Fact]
    [Trait(\"Category\", \"FAST\")]
    public void Defaults_round_trip_and_ignore_unknown_or_empty_lines()
    {
        var defaults = new GeoMapExportDefaults("EPSG:31983", "obra-exemplo", "Obra = Exemplo");

        var lines = defaults.Encode();

        Assert.Equal(new[] { "crs=EPSG:31983", "projectId=obra-exemplo", "projectName=Obra = Exemplo" }, lines);
        Assert.Equal(defaults, GeoMapExportDefaults.Decode(lines.Concat(new[] { "outro=1", "semvalor", "crs=" })));
    }

    [Fact]
    [Trait(\"Category\", \"FAST\")]
    public void Defaults_drop_an_invalid_crs()
    {
        var decoded = GeoMapExportDefaults.Decode(new[] { "crs=UTM-23S", "projectId=obra" });

        Assert.Null(decoded.SourceCrs);
        Assert.Equal("obra", decoded.ProjectExternalId);
        Assert.Equal(GeoMapExportDefaults.Empty, GeoMapExportDefaults.Decode(Array.Empty<string>()));
    }
}
