import { expect } from 'chai'
import { watchControllerUpdates } from '../src/utils/pwa-controller.js'

describe('PWA controller changes', () => {
  for (const alreadyControlled of [false, true]) {
    it(`reloads only on replacement (already controlled: ${alreadyControlled})`, () => {
      let listener, reloads = 0
      const first = {}, second = {}
      const workers = { controller: alreadyControlled ? first : null, addEventListener(name, fn) { expect(name).to.equal('controllerchange'); listener = fn } }
      watchControllerUpdates(workers, () => reloads++)
      workers.controller = first; listener(); expect(reloads).to.equal(0)
      workers.controller = second; listener(); listener(); expect(reloads).to.equal(1)
    })
  }
})
