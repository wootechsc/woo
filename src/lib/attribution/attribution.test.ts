import { describe, expect, it } from 'vitest'
import {
  MAX_UTM_LENGTH,
  attributionFromUrl,
  normalizeAttribution,
} from './index'

describe('attribution normalization', () => {
  it('lowercases source/medium/campaign and trims values', () => {
    const value = normalizeAttribution({
      source: '  Meta_Ads ',
      medium: ' PAID ',
      campaign: ' Black Friday ',
      content: ' Creative A ',
      term: ' CRM ',
    })
    expect(value).toEqual({
      source: 'meta_ads',
      medium: 'paid',
      campaign: 'black friday',
      content: 'Creative A',
      term: 'CRM',
      clickId: null,
      adId: null,
      adsetId: null,
      campaignId: null,
      referrer: null,
      landingUrl: null,
    })
  })

  it('drops empty and whitespace-only values', () => {
    const value = normalizeAttribution({ source: '   ', campaign: '' })
    expect(value.source).toBeNull()
    expect(value.campaign).toBeNull()
  })

  it('caps long values', () => {
    const value = normalizeAttribution({ campaign: 'x'.repeat(500) })
    expect(value.campaign).toHaveLength(MAX_UTM_LENGTH)
  })

  it('extracts UTMs and click ids from a URL', () => {
    const value = attributionFromUrl(
      'https://woo.test/lp?utm_source=Instagram&utm_campaign=Q4&fbclid=abc123&utm_content=Criativo',
    )
    expect(value.source).toBe('instagram')
    expect(value.campaign).toBe('q4')
    expect(value.content).toBe('Criativo')
    expect(value.clickId).toBe('abc123')
    expect(value.landingUrl).toBe(
      'https://woo.test/lp?utm_source=Instagram&utm_campaign=Q4&fbclid=abc123&utm_content=Criativo',
    )
  })

  it('keeps the raw url when it cannot be parsed', () => {
    const value = attributionFromUrl('not a url')
    expect(value.landingUrl).toBe('not a url')
    expect(value.source).toBeNull()
  })
})
