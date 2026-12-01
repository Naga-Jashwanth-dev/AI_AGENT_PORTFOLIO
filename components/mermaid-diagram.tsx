'use client'

import { useEffect, useId, useState } from 'react'

type MermaidDiagramProps = {
  source: string
}

function quoteFlowchartNodeLabels(source: string) {
  if (!/^\s*(?:flowchart|graph)\b/im.test(source)) return source

  return source.replace(/\b([A-Za-z_][A-Za-z0-9_-]*)\[([^\]\n]*)\]/g, (match, nodeId: string, label: string) => {
    if (!/[(){}\[\]<>|]/.test(label) || (label.trim().startsWith('"') && label.trim().endsWith('"'))) return match
    return `${nodeId}["${label.replace(/"/g, '#quot;')}"]`
  })
}

function getSvgWidth(svg: string) {
  const width = svg.match(/viewBox="[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+[-\d.]+"/)?.[1]
  const parsedWidth = Number(width)
  return Number.isFinite(parsedWidth) && parsedWidth > 0 ? Math.ceil(parsedWidth) : null
}

export function MermaidDiagram({ source }: MermaidDiagramProps) {
  const reactId = useId()
  const [svg, setSvg] = useState('')
  const [svgWidth, setSvgWidth] = useState<number | null>(null)
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    let isCurrent = true
    setSvg('')
    setSvgWidth(null)
    setHasError(false)

    void import('mermaid')
      .then(async ({ default: mermaid }) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'dark',
          themeVariables: {
            background: '#09090b',
            primaryColor: '#172554',
            primaryTextColor: '#f8fafc',
            primaryBorderColor: '#3b82f6',
            secondaryColor: '#0f766e',
            secondaryTextColor: '#f8fafc',
            secondaryBorderColor: '#2dd4bf',
            tertiaryColor: '#6d28d9',
            tertiaryTextColor: '#ffffff',
            tertiaryBorderColor: '#a78bfa',
            lineColor: '#cbd5e1',
            textColor: '#f8fafc',
            titleColor: '#f8fafc',
            edgeLabelBackground: '#09090b',
            fontFamily: 'Arial, sans-serif',
            fontSize: '18px',
          },
        })
        const renderId = `chatbot-diagram-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`
        const renderableSource = quoteFlowchartNodeLabels(source)
        return mermaid.render(renderId, renderableSource)
      })
      .then(({ svg: renderedSvg }) => {
        if (isCurrent) {
          setSvgWidth(getSvgWidth(renderedSvg))
          setSvg(renderedSvg)
        }
      })
      .catch(() => {
        if (isCurrent) setHasError(true)
      })

    return () => {
      isCurrent = false
    }
  }, [reactId, source])

  if (hasError) {
    return (
      <div className="chatbot-diagram-error" role="status">
        <p>This diagram could not be rendered. You can still copy its Mermaid source:</p>
        <pre><code>{source}</code></pre>
      </div>
    )
  }

  if (!svg) return <div className="chatbot-diagram-loading" role="status">Rendering diagram…</div>

  return (
    <div className="chatbot-diagram" role="img" aria-label="Rendered diagram">
      <div style={svgWidth ? { width: `${svgWidth}px`, minWidth: '100%' } : undefined} dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  )
}
