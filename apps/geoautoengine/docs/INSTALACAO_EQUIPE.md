# Instalação do GeoAutoEngine na equipe

Como instalar uma versão **já compilada** (por exemplo, a 3.3.0) no computador de outro desenhista, **sem compilar nada lá**. Para a equipe, o mais fácil é o instalador `.exe` (opção B).

## Antes de tudo: o bundle serve para qual Civil 3D?

O plugin é uma pasta `GeoAutoEngine.bundle` com **um host por ano**:

```
GeoAutoEngine.bundle\
  PackageContents.xml        ← versão (AppVersion) e lista de comandos
  Contents\2024\...          ← Civil 3D 2024 (.NET Framework 4.8)
  Contents\2025\...          ← Civil 3D 2025 (.NET 8)
  Contents\2026\...          ← Civil 3D 2026 (.NET 8)
  Contents\Assets\...        ← blocos, modelos e logo
```

- O `PackageContents.xml` declara os três anos, mas **cada ano só funciona se a pasta `Contents\<ano>` existir e tiver sido compilada para ele**.
- O `scripts\deploy.ps1 -Version 2026` compila **só** o ano pedido. Um bundle copiado da sua máquina **serve apenas para os anos que você compilou nela**.
- A pasta `Contents\<ano>` de outro ano pode ter sobrado de uma build antiga, com versão velha. **Sempre confira a versão do ano que vai ser usado** (passo 3).
- O **instalador** (opção B) leva os anos compilados na máquina de build; por padrão, só o 2026.

## Opção A — copiar o bundle da sua máquina (mesmo ano do Civil 3D)

**1. Na sua máquina (onde rodou o `deploy.ps1`), copie a pasta:**
```
%APPDATA%\Autodesk\ApplicationPlugins\GeoAutoEngine.bundle
```
para um pendrive ou para a rede. Leve só se o colega usa **o mesmo ano** que você compilou.

**2. No computador do colega, com o Civil 3D fechado, faça backup do plugin atual (se existir):**
```powershell
$plugins = "$env:APPDATA\Autodesk\ApplicationPlugins"
if (Test-Path "$plugins\GeoAutoEngine.bundle") {
    Copy-Item "$plugins\GeoAutoEngine.bundle" "$env:USERPROFILE\Desktop\GeoAutoEngine.bundle-backup-$(Get-Date -Format yyyyMMdd)" -Recurse
    Remove-Item "$plugins\GeoAutoEngine.bundle" -Recurse
}
```

**3. Copie a pasta nova e confira a versão** (troque `X:\GeoAutoEngine.bundle` pelo local da cópia e `2026` pelo ano do colega):
```powershell
Copy-Item "X:\GeoAutoEngine.bundle" "$env:APPDATA\Autodesk\ApplicationPlugins\GeoAutoEngine.bundle" -Recurse
Get-ChildItem "$env:APPDATA\Autodesk\ApplicationPlugins\GeoAutoEngine.bundle" -Recurse | Unblock-File
(Get-Item "$env:APPDATA\Autodesk\ApplicationPlugins\GeoAutoEngine.bundle\Contents\2026\GeoAutoEngine.Plugin.dll").VersionInfo.FileVersion
```
✅ Deve mostrar **`3.3.0.0`**. O `Unblock-File` evita que o Windows bloqueie DLLs vindas da rede ou de um `.zip`.

**4. Abra o Civil 3D** e digite `GEOAUTO3PING`. O plugin deve carregar. O texto ainda diz "3.0"; quem confirma a versão é o passo 3.

## Opção B — instalador `.exe` (o mais fácil para a equipe)

Desde a 3.3.0 (30/11/2026), o instalador é gerado **só para o Civil 3D 2026** por padrão, o único homologado. Não precisa mais das DLLs do 2024 e do 2025.

**1. Na sua máquina (com o Civil 3D 2026 e o clone do GeoEcosystem):**
1. Feche o Civil 3D e atualize o clone (`git pull`) na branch da versão que vai distribuir. Depois do merge, é a `main`.
2. Dê dois cliques em `apps\geoautoengine\Gerar instalador do GeoAutoEngine.cmd`. Ele roda os testes, compila e mostra `[OK] Instalador pronto`.
3. A pasta `artifacts\release\installer` abre sozinha, com:
   - `GeoAutoEngine3_Setup.exe`, o arquivo que vai para os colegas;
   - `GeoAutoEngine3_Setup.exe.sha256.txt`, a assinatura para conferir que o arquivo não mudou.

Para outros anos, rode no PowerShell `.\scripts\build-release.ps1 -Versions 2025,2026`, com as DLLs de cada AutoCAD instaladas.

**2. Distribuir:** mande o `.exe` pela rede ou por pendrive. Se quiser deixar no GitHub, quem cria a Release (por exemplo, `geoautoengine/v3.3.0` no GeoEcosystem) e anexa o `.exe` é o dono do repositório. As tags `vX.Y.Z` sem prefixo são do repositório antigo, arquivado.

**3. No computador do colega:**
1. Feche o Civil 3D.
2. Dê dois cliques no `GeoAutoEngine3_Setup.exe`. Se o Windows avisar sobre um programa desconhecido, escolha **Mais informações → Executar assim mesmo**.
3. Deve aparecer "GeoAutoEngine 3.3.0 instalado com sucesso", com o Civil 3D atendido (2026).
4. Abra o Civil 3D e digite `GEOAUTO3PING`. Para conferir que é a versão nova, digite `GEOAUTO3DEPTHSCAN` e depois `Esc`: o comando deve existir.

O instalador recusa instalar quando o computador não tem o Civil 3D que o pacote traz (por exemplo, um `.exe` só de 2026 num PC com o 2025). A instalação anterior fica guardada só durante a instalação; se quiser um backup permanente, faça o **passo 2** da opção A antes. Para desinstalar, use **Configurações → Aplicativos → GeoAutoEngine 3**.

## Voltar à versão anterior (rollback)

Com o Civil 3D fechado:
```powershell
$plugins = "$env:APPDATA\Autodesk\ApplicationPlugins"
Remove-Item "$plugins\GeoAutoEngine.bundle" -Recurse
Copy-Item "$env:USERPROFILE\Desktop\GeoAutoEngine.bundle-backup-AAAAMMDD" "$plugins\GeoAutoEngine.bundle" -Recurse
```
Troque `AAAAMMDD` pela data do backup. Depois confira a versão com o comando do passo 3 (deve mostrar a anterior, por exemplo `3.1.1.0`).

## Problemas comuns
- **O comando não existe no Civil 3D:** a pasta `Contents\<ano>` do ano do colega não existe. Use um bundle compilado para esse ano ou o instalador (opção B).
- **A versão mostra outro número:** a pasta daquele ano veio de uma build antiga. Recompile esse ano na máquina de build (`deploy.ps1 -Version <ano>`) e copie de novo.
- **O Civil 3D avisa sobre carregar um arquivo não confiável:** confira se a pasta está exatamente em `%APPDATA%\Autodesk\ApplicationPlugins` e se o `Unblock-File` foi executado.
