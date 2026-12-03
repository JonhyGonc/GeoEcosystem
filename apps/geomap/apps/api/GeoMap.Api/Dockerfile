FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["apps/api/GeoMap.Api/GeoMap.Api.csproj", "apps/api/GeoMap.Api/"]
COPY ["tools/importer/GeoMap.Importer/GeoMap.Importer.csproj", "tools/importer/GeoMap.Importer/"]
COPY ["tools/importer/GeoMap.Contract/GeoMap.Contract.csproj", "tools/importer/GeoMap.Contract/"]
RUN dotnet restore "apps/api/GeoMap.Api/GeoMap.Api.csproj"

COPY . .
RUN dotnet publish "apps/api/GeoMap.Api/GeoMap.Api.csproj" \
    --configuration Release \
    --no-restore \
    --output /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
EXPOSE 8080

# Pasta das fotos da vídeo-inspeção (M5.5): o volume nomeado herda dono e permissão daqui na primeira vez.
RUN mkdir -p /data/fotos-inspecao && chown 1654:1654 /data/fotos-inspecao

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "GeoMap.Api.dll"]
