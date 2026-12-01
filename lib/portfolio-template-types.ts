export const portfolioLayouts = ['editorial', 'modern', 'minimal'] as const

export type PortfolioLayout = (typeof portfolioLayouts)[number]

export type PortfolioTemplateOption = {
  code: string
  name: string
  description: string
  layout: PortfolioLayout
  isActive: boolean
}

export const portfolioLayoutLabels: Record<PortfolioLayout, string> = {
  editorial: 'Editorial',
  modern: 'Modern',
  minimal: 'Minimal',
}
