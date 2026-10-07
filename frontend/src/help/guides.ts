import data from './guides.json'

export type GuideSection = {
  title: string
  text?: string
  steps?: string[]
  notes?: string[]
}

export type Guide = {
  slug: string
  audience: 'sensei' | 'familia'
  title: string
  summary: string
  sections: GuideSection[]
}

/** Shared with scripts/seo-pages.mjs, which builds one static page per guide. */
export const GUIDES = data as Guide[]
