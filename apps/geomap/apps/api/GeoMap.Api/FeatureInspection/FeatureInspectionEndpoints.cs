namespace GeoMap.Api.FeatureInspection;

public static class FeatureInspectionEndpoints
{
    public static IEndpointRouteBuilder MapFeatureInspectionEndpoints(
        this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet(
                "/api/projects/{projectId:guid}/networks/{networkId:guid}/features/{featureId:guid}/inspection",
                GetFeatureInspectionAsync)
            .WithName("GetNetworkFeatureInspection")
            .WithSummary("Get the latest video-inspection summary of one pipe, from the inspection anomalies that point to it.")
            .Produces<FeatureInspectionResponse>(StatusCodes.Status200OK)
            .Produces(StatusCodes.Status404NotFound);

        return endpoints;
    }

    private static async Task<IResult> GetFeatureInspectionAsync(
        Guid projectId,
        Guid networkId,
        Guid featureId,
        FeatureInspectionQuery query,
        CancellationToken cancellationToken)
    {
        var response = await query.ExecuteAsync(projectId, networkId, featureId, cancellationToken);
        return response is null ? Results.NotFound() : Results.Ok(response);
    }
}
