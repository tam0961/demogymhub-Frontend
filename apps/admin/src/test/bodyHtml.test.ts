import { describe, expect, it } from 'vitest'
import { bodyHtml } from '../lib/printDoc'

describe('bodyHtml', () => {
  it('keeps empty paragraphs as visible blank lines', () => {
    expect(bodyHtml('<p>a</p><p></p><p style="text-align:center"></p><p>{{x}}</p>', { x: 'b' })).toBe('<p>a</p><p><br></p><p style="text-align:center"><br></p><p>b</p>')
  })
})
