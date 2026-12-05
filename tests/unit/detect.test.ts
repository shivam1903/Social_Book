import { describe, expect, it } from 'vitest'
import { classifyLink, firstUrl, fitLabel } from '@/features/imports/detect'
import { youtubeId } from '../../supabase/functions/_shared/youtube-id.ts'

describe('import link helpers', () => {
  it('classifies links', () => {
    expect(classifyLink('https://www.youtube.com/shorts/abc123XYZ')).toBe('youtube')
    expect(classifyLink('https://youtu.be/abc123XYZ')).toBe('youtube')
    expect(classifyLink('https://www.instagram.com/reel/Cxyz/')).toBe('instagram')
    expect(classifyLink('https://vm.tiktok.com/ZM/')).toBe('tiktok')
    expect(classifyLink('not a link')).toBe('invalid')
  })
  it('extracts video ids', () => {
    expect(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=3')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://www.instagram.com/reel/x')).toBeNull()
  })
  it('finds a url in shared text', () => {
    expect(firstUrl('Look at this https://youtu.be/abc). wow')).toBe('https://youtu.be/abc')
    expect(firstUrl('no link')).toBeNull()
  })
  it('labels fit', () => {
    expect(fitLabel(80)).toBe('Fits you')
    expect(fitLabel(40)).toBe('Maybe')
    expect(fitLabel(10)).toBe('Not your style')
  })
})
