import { useRef, useState } from 'react'
import { importGeoMapFile, type ImportFileResult } from './api/importFile'
import { importGeoMapPackage, isPackageFile } from './api/importPackage'

interface ImportPanelProps {
  readonly apiBaseUrl: string
  /** Chamado ao fim, com o projeto do último arquivo importado com sucesso. */
  readonly onImported: (projectId: string) => void
}

type PanelState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'importing'; readonly current: string; readonly results: readonly ImportFileResult[] }
  | { readonly kind: 'done'; readonly results: readonly ImportFileResult[] }

/**
 * Botão "Importar" (M4.5): envia um ou mais `.geomap.json` (por exemplo, as linhas e o arquivo
 * `-blocos` do GeoAutoEngine), um de cada vez, e mostra o resultado de cada arquivo. Um `.geomap.zip`
 * (DEC-039) é aberto no navegador e cada `.geomap.json` de dentro vai do mesmo jeito.
 */
export function ImportPanel({ apiBaseUrl, onImported }: ImportPanelProps) {
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<PanelState>({ kind: 'idle' })

  const importFiles = async (files: readonly File[]) => {
    const results: ImportFileResult[] = []
    for (const file of files) {
      setState({ kind: 'importing', current: file.name, results: [...results] })
      if (isPackageFile(file)) {
        results.push(
          ...(await importGeoMapPackage(apiBaseUrl, file, undefined, (current) =>
            setState({ kind: 'importing', current, results: [...results] }),
          )),
        )
      } else {
        results.push(await importGeoMapFile(apiBaseUrl, file))
      }
    }
    setState({ kind: 'done', results })

    const lastImported = results.filter((result) => result.kind === 'imported').at(-1)
    if (lastImported) onImported(lastImported.projectId)
  }

  const results = state.kind === 'idle' ? [] : state.results
  const imported = results.filter((result) => result.kind === 'imported').length

  return (
    <div className="import-panel">
      <input
        ref={input}
        type="file"
        accept=".json,.zip,application/json,application/zip"
        multiple
        hidden
        data-testid="import-file-input"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length > 0) void importFiles(files)
        }}
      />
      <button
        type="button"
        className="primary compact"
        onClick={() => input.current?.click()}
        disabled={state.kind === 'importing'}
        title="Importar arquivos .geomap.json ou o pacote .zip do GeoAutoEngine"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M12 16V4m0 0l-5 5m5-5l5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>{state.kind === 'importing' ? `Importando ${state.current}…` : 'Importar dados'}</span>
      </button>
      {results.length > 0 && (
        <div className="panel import-popover">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Arquivos do projeto</span>
              <h2>{state.kind === 'importing' ? 'Importando…' : 'Importação concluída'}</h2>
            </div>
            {state.kind === 'done' && (
              <button
                type="button"
                className="icon-button"
                aria-label="Fechar resultados"
                onClick={() => setState({ kind: 'idle' })}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </div>
          <p className="import-summary">
            <strong>
              {imported} de {results.length} {results.length === 1 ? 'arquivo importado' : 'arquivos importados'}
            </strong>
          </p>
          <ul className="import-results" aria-label="Resultado da importação" aria-live="polite">
            {results.map((result, index) => (
              <li key={`${index}-${result.fileName}`} className={`file-result file-result--${result.kind}`}>
                <strong>{result.fileName}</strong>{' '}
                <small>
                  {result.kind === 'imported'
                    ? `importado: ${result.imported} ${result.unit ?? 'feição(ões)'}${result.replaced > 0 ? `, ${result.replaced} substituída(s)` : ''}`
                    : `recusado: ${result.errors.map((error) => `${error.message} (${error.code})`).join('; ')}`}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
