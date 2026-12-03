using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using GeoMap.Api.InspectionImages;
using GeoMap.Api.Orthophotos;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace GeoMap.Api.Tests;

/// <summary>Fotos das anomalias da vídeo-inspeção (M5.5, DEC-040).</summary>
public sealed class InspectionImageEndpointTests : IDisposable
{
    private static readonly Guid ProjectId = Guid.Parse("71000000-0000-4000-8000-000000000001");
    private const string PngName = "0e0c00000000400080000000000000c1.png";
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3];
    private static readonly byte[] Jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3];

    private readonly string directory = Directory.CreateTempSubdirectory("geomap-fotos-").FullName;

    public void Dispose() => Directory.Delete(directory, recursive: true);

    [Fact]
    public async Task A_photo_is_stored_per_project_and_served_back()
    {
        using var factory = CreateFactory(directory);
        using var client = factory.CreateClient();

        using var put = await client.PutAsync(Url(ProjectId, PngName), Body(Png));
        using var get = await client.GetAsync(Url(ProjectId, PngName));

        Assert.Equal(HttpStatusCode.NoContent, put.StatusCode);
        Assert.Equal(HttpStatusCode.OK, get.StatusCode);
        Assert.Equal("image/png", get.Content.Headers.ContentType?.MediaType);
        Assert.Equal(Png, await get.Content.ReadAsByteArrayAsync());
        Assert.True(File.Exists(Path.Combine(directory, ProjectId.ToString("N"), PngName)));
        Assert.Empty(Directory.GetFiles(Path.Combine(directory, ProjectId.ToString("N")), "*.tmp"));
    }

    [Fact]
    public async Task Sending_again_replaces_the_photo_and_jpg_is_accepted()
    {
        using var factory = CreateFactory(directory);
        using var client = factory.CreateClient();
        const string jpgName = "0e0c00000000400080000000000000c2.jpg";

        await client.PutAsync(Url(ProjectId, jpgName), Body([0xFF, 0xD8, 0xFF, 9]));
        using var put = await client.PutAsync(Url(ProjectId, jpgName), Body(Jpeg));
        using var get = await client.GetAsync(Url(ProjectId, jpgName));

        Assert.Equal(HttpStatusCode.NoContent, put.StatusCode);
        Assert.Equal("image/jpeg", get.Content.Headers.ContentType?.MediaType);
        Assert.Equal(Jpeg, await get.Content.ReadAsByteArrayAsync());
    }

    [Theory]
    [InlineData("../segredo.png", "GMI_NAME_INVALID")]
    [InlineData("0E0C00000000400080000000000000C1.png", "GMI_NAME_INVALID")]
    [InlineData("0e0c00000000400080000000000000c1.gif", "GMI_NAME_INVALID")]
    [InlineData("0e0c00000000400080000000000000c1.jpg", "GMI_CONTENT_INVALID")]
    public async Task Bad_names_and_contents_are_refused(string fileName, string code)
    {
        using var factory = CreateFactory(directory);
        using var client = factory.CreateClient();

        using var response = await client.PutAsync(
            $"/api/projects/{ProjectId}/inspection-images/{Uri.EscapeDataString(fileName)}",
            Body(Png));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(code, body.RootElement.GetProperty("code").GetString());
        Assert.Empty(Directory.GetFileSystemEntries(directory));
    }

    [Fact]
    public async Task Unknown_project_and_missing_photo_are_not_found()
    {
        using var factory = CreateFactory(directory);
        using var client = factory.CreateClient();

        using var put = await client.PutAsync(Url(Guid.NewGuid(), PngName), Body(Png));
        using var get = await client.GetAsync(Url(ProjectId, PngName));

        Assert.Equal(HttpStatusCode.NotFound, put.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, get.StatusCode);
    }

    [Fact]
    public async Task Without_a_folder_the_photos_are_refused()
    {
        using var factory = CreateFactory(string.Empty);
        using var client = factory.CreateClient();

        using var response = await client.PutAsync(Url(ProjectId, PngName), Body(Png));

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
    }

    [Fact]
    public async Task A_photo_over_20_MiB_is_refused()
    {
        using var factory = CreateFactory(directory);
        using var client = factory.CreateClient();
        var large = new byte[InspectionImageStore.MaximumBytes + 1];
        Png.CopyTo(large, 0);

        using var response = await client.PutAsync(Url(ProjectId, PngName), Body(large));

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
    }

    private static string Url(Guid projectId, string fileName) =>
        $"/api/projects/{projectId}/inspection-images/{fileName}";

    private static ByteArrayContent Body(byte[] bytes)
    {
        var content = new ByteArrayContent(bytes);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        return content;
    }

    private static WebApplicationFactory<Program> CreateFactory(string folder) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, configuration) =>
                configuration.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Database:ConnectionString"] = "Host=unused",
                    ["InspectionImages:Directory"] = folder,
                }));
            builder.ConfigureTestServices(services =>
                services.AddSingleton<IProjectNameLookup>(new FakeProjects()));
        });

    private sealed class FakeProjects : IProjectNameLookup
    {
        public Task<string?> FindNameAsync(Guid projectId, CancellationToken cancellationToken) =>
            Task.FromResult(projectId == ProjectId ? "Obra" : null);
    }
}
