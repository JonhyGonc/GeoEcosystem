namespace GeoMap.Api.InspectionImages;

/// <summary>Fotos das anomalias da vídeo-inspeção (M5.5, DEC-040): o site envia as fotos do pacote e mostra no painel.</summary>
public static class InspectionImageEndpoints
{
    public const string CacheControl = "private, max-age=86400";
    public const string Route = "/api/projects/{projectId:guid}/inspection-images/{fileName}";

    public static IEndpointRouteBuilder MapInspectionImageEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPut(Route, PutAsync)
            .WithName("PutInspectionImage")
            .WithSummary("Store one photo of an inspection anomaly (PNG or JPG named <captureId>.png), replacing the old one.")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<InspectionImageError>(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .Produces<InspectionImageError>(StatusCodes.Status413PayloadTooLarge)
            .Produces<InspectionImageError>(StatusCodes.Status503ServiceUnavailable);

        endpoints.MapGet(Route, Get)
            .WithName("GetInspectionImage")
            .WithSummary("Get one stored photo of an inspection anomaly.")
            .Produces(StatusCodes.Status200OK)
            .Produces(StatusCodes.Status404NotFound);

        return endpoints;
    }

    private static async Task<IResult> PutAsync(
        Guid projectId,
        string fileName,
        HttpRequest request,
        InspectionImageStore store,
        CancellationToken cancellationToken)
    {
        if (request.ContentLength > InspectionImageStore.MaximumBytes)
        {
            return TooLarge();
        }

        var status = await store.SaveAsync(projectId, fileName, request.Body, cancellationToken);
        return status switch
        {
            InspectionImageSaveStatus.Saved => Results.NoContent(),
            InspectionImageSaveStatus.ProjectNotFound => Results.NotFound(),
            InspectionImageSaveStatus.InvalidName => Results.BadRequest(new InspectionImageError(
                "GMI_NAME_INVALID",
                "O nome da foto deve ser o código da captura com 32 letras e números, terminado em .png, .jpg ou .jpeg.")),
            InspectionImageSaveStatus.InvalidContent => Results.BadRequest(new InspectionImageError(
                "GMI_CONTENT_INVALID",
                "O arquivo não é uma imagem PNG ou JPG válida para a extensão do nome.")),
            InspectionImageSaveStatus.TooLarge => TooLarge(),
            _ => Results.Json(
                new InspectionImageError("GMI_STORAGE_NOT_CONFIGURED", "A pasta das fotos não está configurada na API."),
                statusCode: StatusCodes.Status503ServiceUnavailable),
        };
    }

    private static IResult Get(Guid projectId, string fileName, HttpContext httpContext, InspectionImageStore store)
    {
        if (store.Find(projectId, fileName) is not { } path)
        {
            return Results.NotFound();
        }

        httpContext.Response.Headers.CacheControl = CacheControl;
        return Results.File(path, InspectionImageStore.ContentType(fileName), enableRangeProcessing: false);
    }

    private static IResult TooLarge() => Results.Json(
        new InspectionImageError("GMI_TOO_LARGE", "A foto passa de 20 MiB."),
        statusCode: StatusCodes.Status413PayloadTooLarge);
}

public sealed record InspectionImageError(string Code, string Message);
