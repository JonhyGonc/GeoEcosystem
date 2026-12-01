using System.Text;
using System.Text.Json.Nodes;
using Xunit;

namespace GeoMap.Contract.Tests;

public sealed class GeoMapContractValidatorTests
{
    [Theory]
    [InlineData("valid-linestring.geomap.json")]
    [InlineData("valid-multilinestring.geomap.json")]
    [InlineData("valid-geoautoengine-polyline.geomap.json")]
    [InlineData("valid-network-color.geomap.json")]
    [InlineData("valid-geoautoengine-color.geomap.json")]
    [InlineData("valid-geoautoengine-blocks.geomap.json")]
    [InlineData("valid-geoautoengine-curves.geomap.json")]
    [InlineData("valid-geoautoengine-attributes.geomap.json")]
    [InlineData("valid-geoautoengine-depths.geomap.json")]
    [InlineData("valid-geoautoengine-anomalies.geomap.json")]
    public void Valid_examples_pass(string fileName)
    {
        var result = ValidateExample(fileName);

        Assert.True(result.IsValid, string.Join(Environment.NewLine, result.Errors));
    }

    [Theory]
    [InlineData("invalid-version.geomap.json", ContractErrorCodes.VersionUnsupported)]
    [InlineData("invalid-crs.geomap.json", ContractErrorCodes.CrsInvalid)]
    [InlineData("invalid-z.geomap.json", ContractErrorCodes.GeometryDimensionUnsupported)]
    [InlineData("invalid-geometry-type.geomap.json", ContractErrorCodes.GeometryTypeUnsupported)]
    public void Invalid_examples_return_stable_error_codes(
        string fileName,
        string expectedCode)
    {
        var result = ValidateExample(fileName);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.Code == expectedCode);
    }

    [Fact]
    public void Properties_at_the_declared_field_limit_pass()
    {
        var root = ReadValidRoot();
        var properties = root["features"]![0]!["properties"]!.AsObject();
        properties.Clear();
        for (var index = 0; index < GeoMapContractValidator.MaximumProperties; index++)
        {
            properties[$"field-{index}"] = index;
        }

        var result = Validate(root);

        Assert.True(result.IsValid, string.Join(Environment.NewLine, result.Errors));
    }

    [Fact]
    public void Properties_above_the_declared_field_limit_fail()
    {
        var root = ReadValidRoot();
        var properties = root["features"]![0]!["properties"]!.AsObject();
        properties.Clear();
        for (var index = 0; index <= GeoMapContractValidator.MaximumProperties; index++)
        {
            properties[$"field-{index}"] = index;
        }

        var result = Validate(root);

        Assert.Contains(result.Errors, error => error.Code == ContractErrorCodes.LimitExceeded);
    }

    [Fact]
    public void Unknown_fields_are_rejected_for_version_compatibility()
    {
        var root = ReadValidRoot();
        root["futureField"] = true;

        var result = Validate(root);

        Assert.Contains(result.Errors, error =>
            error.Code == ContractErrorCodes.FieldInvalid &&
            error.Path == "$.futureField");
    }

    [Fact]
    public void Duplicate_source_identity_is_rejected()
    {
        var root = ReadValidRoot();
        var features = root["features"]!.AsArray();
        features.Add(features[0]!.DeepClone());

        var result = Validate(root);

        Assert.Contains(result.Errors, error => error.Code == ContractErrorCodes.SourceIdDuplicate);
    }

    [Fact]
    public void Streaming_metadata_reuses_contract_rules_without_features_array()
    {
        var root = ReadValidRoot();
        root.Remove("features");

        var result = GeoMapContractValidator.ValidateStreamingMetadata(
            Encoding.UTF8.GetBytes(root.ToJsonString()));

        Assert.True(result.IsValid, string.Join(Environment.NewLine, result.Errors));
    }

    [Fact]
    public void Streaming_feature_reports_its_global_index()
    {
        var root = ReadValidRoot();
        var feature = root["features"]![0]!.DeepClone().AsObject();
        feature["geometry"]!["coordinates"]![0]!.AsArray().Add(10);

        var result = GeoMapContractValidator.ValidateStreamingFeature(
            Encoding.UTF8.GetBytes(feature.ToJsonString()), 123);

        Assert.Contains(result.Errors, error =>
            error.Code == ContractErrorCodes.GeometryDimensionUnsupported &&
            error.Path.StartsWith("$.features[123]", StringComparison.Ordinal));
    }

    [Fact]
    public void Streaming_example_validates_record_by_record()
    {
        var lines = File.ReadAllLines(ExamplePath("valid-stream.geomap.ndjson"));

        var metadata = GeoMapContractValidator.ValidateStreamingMetadata(
            Encoding.UTF8.GetBytes(lines[0]));
        var features = lines.Skip(1)
            .Select((line, index) => GeoMapContractValidator.ValidateStreamingFeature(
                Encoding.UTF8.GetBytes(line), index))
            .ToArray();

        Assert.True(metadata.IsValid, string.Join(Environment.NewLine, metadata.Errors));
        Assert.All(features, result =>
            Assert.True(result.IsValid, string.Join(Environment.NewLine, result.Errors)));
    }

    [Theory]
    [InlineData("#1A2B3C")]
    [InlineData("#a0b1c2")]
    public void Version_02_accepts_a_hex_network_color(string color)
    {
        var root = ReadValidRoot();
        root["contractVersion"] = GeoMapContractValidator.ColorVersion;
        root["network"]!["color"] = color;

        var result = Validate(root);

        Assert.True(result.IsValid, string.Join(Environment.NewLine, result.Errors));
    }

    [Fact]
    public void Version_02_keeps_the_network_color_optional()
    {
        var root = ReadValidRoot();
        root["contractVersion"] = GeoMapContractValidator.ColorVersion;

        var result = Validate(root);

        Assert.True(result.IsValid, string.Join(Environment.NewLine, result.Errors));
    }

    [Theory]
    [InlineData("red")]
    [InlineData("#12345")]
    [InlineData("#1234567")]
    [InlineData("1A2B3C")]
    public void Version_02_rejects_an_invalid_network_color(string color)
    {
        var root = ReadValidRoot();
        root["contractVersion"] = GeoMapContractValidator.ColorVersion;
        root["network"]!["color"] = color;

        var result = Validate(root);

        Assert.Contains(result.Errors, error =>
            error.Code == ContractErrorCodes.FieldInvalid && error.Path == "$.network.color");
    }

    [Fact]
    public void Version_01_rejects_the_network_color_field()
    {
        var root = ReadValidRoot();
        root["network"]!["color"] = "#1A2B3C";

        var result = Validate(root);

        Assert.Contains(result.Errors, error =>
            error.Code == ContractErrorCodes.FieldInvalid && error.Path == "$.network.color");
    }

    [Fact]
    public void Unknown_versions_remain_unsupported()
    {
        var root = ReadValidRoot();
        root["contractVersion"] = "9.9";

        var result = Validate(root);

        Assert.Contains(result.Errors, error => error.Code == ContractErrorCodes.VersionUnsupported);
    }

    [Fact]
    public void Version_03_example_with_block_points_passes()
    {
        var result = ValidateExample("valid-block-points.geomap.json");

        Assert.True(result.IsValid, string.Join(Environment.NewLine, result.Errors));
    }

    [Theory]
    [InlineData("0.1")]
    [InlineData("0.2")]
    public void Versions_before_03_reject_point_geometries(string version)
    {
        var root = ReadValidRoot();
        root["contractVersion"] = version;
        root["features"]![0]!["geometry"] = PointGeometry();

        var result = Validate(root);

        Assert.Contains(result.Errors, error =>
            error.Code == ContractErrorCodes.GeometryTypeUnsupported &&
            error.Path == "$.features[0].geometry.type");
    }

    [Fact]
    public void Version_03_accepts_points_lines_and_color_together()
    {
        var root = ReadValidRoot();
        root["contractVersion"] = GeoMapContractValidator.PointVersion;
        root["network"]!["color"] = "#00A0FF";
        var point = root["features"]![0]!.DeepClone().AsObject();
        point["sourceId"] = "point-1";
        point["sourceType"] = "BlockReference";
        point["geometry"] = PointGeometry();
        root["features"]!.AsArray().Add(point);

        var result = Validate(root);

        Assert.True(result.IsValid, string.Join(Environment.NewLine, result.Errors));
    }

    [Theory]
    [InlineData("""{"type":"Point","coordinates":[1]}""")]
    [InlineData("""{"type":"Point","coordinates":[1,2,3]}""")]
    [InlineData("""{"type":"Point","coordinates":[[1,2]]}""")]
    [InlineData("""{"type":"MultiPoint","coordinates":[]}""")]
    [InlineData("""{"type":"MultiPoint","coordinates":[[1,2],["a",2]]}""")]
    public void Version_03_rejects_malformed_points(string geometryJson)
    {
        var root = ReadValidRoot();
        root["contractVersion"] = GeoMapContractValidator.PointVersion;
        root["features"]![0]!["geometry"] = JsonNode.Parse(geometryJson);

        var result = Validate(root);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error =>
            error.Path.StartsWith("$.features[0].geometry", StringComparison.Ordinal));
    }

    [Fact]
    public void Streaming_feature_follows_the_declared_contract_version()
    {
        var feature = ReadValidRoot()["features"]![0]!.DeepClone().AsObject();
        feature["geometry"] = PointGeometry();
        var utf8 = Encoding.UTF8.GetBytes(feature.ToJsonString());

        var legacy = GeoMapContractValidator.ValidateStreamingFeature(utf8, 0);
        var points = GeoMapContractValidator.ValidateStreamingFeature(
            utf8, 0, GeoMapContractValidator.PointVersion);

        Assert.Contains(legacy.Errors, error =>
            error.Code == ContractErrorCodes.GeometryTypeUnsupported);
        Assert.True(points.IsValid, string.Join(Environment.NewLine, points.Errors));
    }

    private static JsonObject PointGeometry() =>
        new()
        {
            ["type"] = "Point",
            ["coordinates"] = new JsonArray(688100.25, 7086400.75),
        };

    private static ContractValidationResult ValidateExample(string fileName) =>
        GeoMapContractValidator.Validate(File.ReadAllBytes(ExamplePath(fileName)));

    private static JsonObject ReadValidRoot() =>
        JsonNode.Parse(File.ReadAllText(ExamplePath("valid-linestring.geomap.json")))!
            .AsObject();

    private static ContractValidationResult Validate(JsonObject root) =>
        GeoMapContractValidator.Validate(Encoding.UTF8.GetBytes(root.ToJsonString()));

    private static string ExamplePath(string fileName) =>
        Path.Combine(AppContext.BaseDirectory, "examples", fileName);
}
