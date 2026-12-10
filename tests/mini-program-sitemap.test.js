import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

describe('Juyi Mini Program search sitemap', () => {
  it('allows only the registered public entry, without depending on a specific tool or scene', () => {
    const root = new URL('../miniprogram/juyiting/', import.meta.url)
    const readJson = name => JSON.parse(readFileSync(new URL(name, root), 'utf8'))
    const app = readJson('app.json')
    const sitemap = readJson(app.sitemapLocation)

    assert.equal(app.pages[0], 'pages/index/index')
    assert.deepEqual(sitemap.rules, [
      { action: 'allow', page: app.pages[0] },
      { action: 'disallow', page: '*' }
    ])
  })
})
