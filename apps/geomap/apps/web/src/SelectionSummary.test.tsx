import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SelectionSummary } from './SelectionSummary'

describe('SelectionSummary', () => {
  afterEach(() => cleanup())

  const selection = {
    color: '#167c80',
    featureId: '62000000-0000-4000-8000-000000000001',
    networkId: '61000000-0000-4000-8000-000000000001',
    networkName: 'Rede de drenagem',
    networkType: 'stormwater',
  }

  it('shows basic metadata and variable properties without editing controls', () => {
    const onClear = vi.fn()
    render(
      <SelectionSummary
        selection={selection}
        detailsState={{
          kind: 'ready',
          details: {
            projectId: '60000000-0000-4000-8000-000000000001',
            id: selection.featureId,
            networkId: selection.networkId,
            networkName: selection.networkName,
            networkType: selection.networkType,
            sourceId: 'DREN-001',
            sourceLayer: 'DRENAGEM',
            sourceType: 'Polyline',
            createdAt: '2026-09-08T12:00:00Z',
            properties: {
              material: 'PVC',
              diameter: 300,
              inspected: true,
              profundidadesM: [1, 0.9, 0.68],
            },
          },
        }}
        onClear={onClear}
        onRetry={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('Elemento selecionado')).toHaveTextContent(
      'Rede de drenagem',
    )
    expect(screen.getByText('stormwater')).toBeInTheDocument()
    expect(
      screen.getByText('62000000-0000-4000-8000-000000000001'),
    ).toBeInTheDocument()
    expect(screen.getByText('PVC')).toBeInTheDocument()
    expect(screen.getByText('300')).toBeInTheDocument()
    expect(screen.getByText('Sim')).toBeInTheDocument()
    expect(screen.getByText('3 pontos')).toBeInTheDocument()
    expect(screen.getByText('1,00 m · 0,90 m · 0,68 m')).toBeInTheDocument()
    expect(screen.getByText('Dados técnicos')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Limpar seleção' }))
    expect(onClear).toHaveBeenCalledOnce()
  })

  it('handles loading, empty, missing and retryable error states', () => {
    const { rerender } = render(
      <SelectionSummary
        selection={selection}
        detailsState={{ kind: 'loading' }}
        onClear={vi.fn()}
        onRetry={vi.fn()}
      />,
    )
    expect(screen.getByText('Carregando dados do elemento')).toBeInTheDocument()

    rerender(
      <SelectionSummary
        selection={selection}
        detailsState={{
          kind: 'ready',
          details: {
            projectId: '60000000-0000-4000-8000-000000000001',
            id: selection.featureId,
            networkId: selection.networkId,
            networkName: selection.networkName,
            networkType: selection.networkType,
            sourceId: null,
            sourceLayer: null,
            sourceType: 'Polyline',
            createdAt: '2026-09-08T12:00:00Z',
            properties: {},
          },
        }}
        onClear={vi.fn()}
        onRetry={vi.fn()}
      />,
    )
    expect(screen.getByText('Sem profundidade')).toBeInTheDocument()
    expect(screen.getByText('Nenhum')).toBeInTheDocument()

    rerender(
      <SelectionSummary
        selection={selection}
        detailsState={{ kind: 'not-found' }}
        onClear={vi.fn()}
        onRetry={vi.fn()}
      />,
    )
    expect(screen.getByText('A feição não foi encontrada.')).toBeInTheDocument()

    const onRetry = vi.fn()
    rerender(
      <SelectionSummary
        selection={selection}
        detailsState={{ kind: 'error', message: 'Serviço indisponível' }}
        onClear={vi.fn()}
        onRetry={onRetry}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
  it('shows only client-friendly information in presentation mode', () => {
    const onClear = vi.fn()
    render(
      <SelectionSummary
        selection={{ ...selection, networkName: 'Adutora 110', networkType: 'water' }}
        detailsState={{
          kind: 'ready',
          details: {
            projectId: '60000000-0000-4000-8000-000000000001',
            id: selection.featureId,
            networkId: selection.networkId,
            networkName: 'Adutora 110',
            networkType: 'water',
            sourceId: '2A7F',
            sourceLayer: 'AGUA_110',
            sourceType: 'Polyline',
            createdAt: '2026-09-08T12:00:00Z',
            properties: {
              cadHandle: '2A7F',
              cadEntityType: 'Polyline',
              profundidadeMediaM: 1.45,
              quantidadePontosProfundidade: 3,
            },
          },
        }}
        presentation
        onClear={onClear}
        onRetry={vi.fn()}
      />,
    )

    const panel = screen.getByLabelText('Elemento selecionado')
    expect(panel).toHaveTextContent('Rede de água')
    expect(panel).toHaveTextContent('Adutora 110')
    expect(screen.getByText('Profundidade média')).toBeInTheDocument()
    expect(panel).toHaveTextContent('1,45 m')
    expect(screen.getByText('Pontos medidos')).toBeInTheDocument()
    expect(screen.getByText('3 pontos')).toBeInTheDocument()
    expect(screen.queryByText('Dados técnicos')).not.toBeInTheDocument()
    expect(panel).not.toHaveTextContent('2A7F')
    expect(panel).not.toHaveTextContent('AGUA_110')
    expect(panel).not.toHaveTextContent(selection.featureId)

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClear).toHaveBeenCalledOnce()
  })
  it('summarizes the old depth measurement list instead of showing its JSON', () => {
    render(
      <SelectionSummary
        selection={selection}
        detailsState={{
          kind: 'ready',
          details: {
            projectId: '60000000-0000-4000-8000-000000000001',
            id: selection.featureId,
            networkId: selection.networkId,
            networkName: selection.networkName,
            networkType: selection.networkType,
            sourceId: null,
            sourceLayer: null,
            sourceType: 'Polyline',
            createdAt: '2026-09-08T12:00:00Z',
            properties: {
              medicoesProfundidade: [
                { ponto: '43', valorM: 0.56, distanciaInicioM: 19.055 },
                { ponto: '57', valorM: 0.52, distanciaInicioM: 95.627 },
              ],
            },
          },
        }}
        presentation
        onClear={vi.fn()}
        onRetry={vi.fn()}
      />,
    )

    const panel = screen.getByLabelText('Elemento selecionado')
    expect(screen.getByText('Profundidade média')).toBeInTheDocument()
    expect(panel).toHaveTextContent('0,54 m')
    expect(screen.getByText('0,56 m')).toBeInTheDocument()
    expect(screen.getByText('0,52 m')).toBeInTheDocument()
    expect(panel).not.toHaveTextContent('medicoesProfundidade')
    expect(panel).not.toHaveTextContent('VERTICE')
  })

  it('shows an inspection anomaly with its own panel in both modes', () => {
    const onClear = vi.fn()
    render(
      <SelectionSummary
        selection={{ ...selection, networkName: 'GF-RL-02 (anomalias)', networkType: 'inspection-anomalies' }}
        detailsState={{
          kind: 'ready',
          details: {
            projectId: '60000000-0000-4000-8000-000000000001',
            id: selection.featureId,
            networkId: selection.networkId,
            networkName: 'GF-RL-02 (anomalias)',
            networkType: 'inspection-anomalies',
            sourceId: 'e0f5d025-5fec-4a8b-b9a8-2bb8ad5bbca2',
            sourceLayer: 'F1-HZ-EIXO',
            sourceType: 'InspectionOccurrence',
            createdAt: '2026-12-01T19:56:34Z',
            properties: {
              trecho: 'TRECHO 05',
              descricao: 'Fissura na geratriz superior a 26 metros do inicio da filmagem (grave).',
              anomalias: ['Fissura'],
              localizacao: 'Ponto',
              metragemM: 26,
              grave: true,
              featureId: '6fa7ed60-edfc-43a5-ad09-0da9f1e25e51',
            },
          },
        }}
        onClear={onClear}
        onRetry={vi.fn()}
      />,
    )

    const panel = screen.getByLabelText('Elemento selecionado')
    expect(panel).toHaveTextContent('Anomalia da inspeção')
    expect(panel).toHaveTextContent('Grave')
    expect(screen.getByText('Fissura')).toBeInTheDocument()
    expect(screen.getByText('A 26 m do início da filmagem')).toBeInTheDocument()
    expect(panel).not.toHaveTextContent('6fa7ed60')
    expect(panel).not.toHaveTextContent('InspectionOccurrence')
    fireEvent.click(screen.getByRole('button', { name: 'Limpar seleção' }))
    expect(onClear).toHaveBeenCalledOnce()
  })

  it('puts the pipe inspection first and the pipe data below it in both modes', () => {
    const details = {
      projectId: '60000000-0000-4000-8000-000000000001',
      id: selection.featureId,
      networkId: selection.networkId,
      networkName: selection.networkName,
      networkType: selection.networkType,
      sourceId: '6fa7ed60-edfc-43a5-ad09-0da9f1e25e51',
      sourceLayer: 'GF-REDE PLUVIAL',
      sourceType: 'Polyline',
      createdAt: '2026-12-01T19:56:34Z',
      lengthMetres: 40.2,
      properties: { material: 'PEAD' },
    }
    const inspectionState = {
      kind: 'ready' as const,
      inspection: {
        anomalyNetworkId: '71000000-0000-4000-8000-000000000001',
        anomalyNetworkName: 'GF-RL-02 (anomalias)',
        importedAt: '2026-12-02T10:00:00Z',
        report: 'GF-RL-02-EP01-02-530.26-008',
        section: 'TRECHO 05',
        location: 'RUA RIO DO MORRO',
        investigatedMetres: 40,
        diameterMm: 600,
        occurrences: 5,
        severeOccurrences: 2,
        summary: 'Deslocamento das juntas em todo trecho filmado.',
        mostFrequentAnomaly: 'Fissura',
        mostFrequentAnomalyCount: 2,
      },
    }

    for (const presentation of [false, true]) {
      render(
        <SelectionSummary
          selection={selection}
          detailsState={{ kind: 'ready', details }}
          inspectionState={inspectionState}
          presentation={presentation}
          onClear={vi.fn()}
          onRetry={vi.fn()}
        />,
      )

      const block = screen.getByLabelText('Vídeo inspeção')
      expect(block).toHaveTextContent('Vídeo inspeção robotizada de redes de drenagem pluvial')
      expect(block).toHaveTextContent('TRECHO 05')
      expect(block).toHaveTextContent('Deslocamento das juntas em todo trecho filmado.')
      expect(block).toHaveTextContent('RUA RIO DO MORRO')
      expect(block).toHaveTextContent('40 m')
      expect(block).toHaveTextContent('600 mm')
      expect(screen.getByText('2 graves')).toHaveClass('selection-summary__severe-count')
      expect(block).toHaveTextContent('GF-RL-02-EP01-02-530.26-008')
      const pipeHeading = screen.getByText('Dados do tubo')
      expect(block.compareDocumentPosition(pipeHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      cleanup()
    }
  })

  it('keeps the usual panel when the pipe has no inspection', () => {
    render(
      <SelectionSummary
        selection={selection}
        detailsState={{ kind: 'loading' }}
        inspectionState={{ kind: 'ready', inspection: null }}
        onClear={vi.fn()}
        onRetry={vi.fn()}
      />,
    )

    expect(screen.queryByLabelText('Vídeo inspeção')).not.toBeInTheDocument()
    expect(screen.queryByText('Dados do tubo')).not.toBeInTheDocument()
  })

  it('shows the anomaly photo and warns when the photo was not imported', () => {
    const photoUrl = vi.fn((fileName: string) => `/api/projects/p/inspection-images/${fileName}`)
    render(
      <SelectionSummary
        selection={{ ...selection, networkName: 'GF-RL-02 (anomalias)', networkType: 'inspection-anomalies' }}
        detailsState={{
          kind: 'ready',
          details: {
            projectId: '60000000-0000-4000-8000-000000000001',
            id: selection.featureId,
            networkId: selection.networkId,
            networkName: 'GF-RL-02 (anomalias)',
            networkType: 'inspection-anomalies',
            sourceId: 'e0f5d025-5fec-4a8b-b9a8-2bb8ad5bbca2',
            sourceLayer: 'F1-HZ-EIXO',
            sourceType: 'InspectionOccurrence',
            createdAt: '2026-12-01T19:56:34Z',
            properties: {
              anomalias: ['Fissura'],
              localizacao: 'Ponto',
              metragemM: 26,
              foto: 'imagens/0e0c00000000400080000000000000c1.png',
            },
          },
        }}
        photoUrl={photoUrl}
        onClear={vi.fn()}
        onRetry={vi.fn()}
      />,
    )

    const image = screen.getByRole('img', { name: 'Foto da anomalia' })
    expect(image).toHaveAttribute('src', '/api/projects/p/inspection-images/0e0c00000000400080000000000000c1.png')
    expect(image.closest('a')).toHaveAttribute('target', '_blank')
    expect(photoUrl).toHaveBeenCalledWith('0e0c00000000400080000000000000c1.png')

    fireEvent.error(image)
    expect(screen.queryByRole('img', { name: 'Foto da anomalia' })).not.toBeInTheDocument()
    expect(screen.getByText(/Foto não encontrada/)).toBeInTheDocument()
  })
})
