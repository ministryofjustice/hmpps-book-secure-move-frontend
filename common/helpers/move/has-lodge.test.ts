import { expect } from 'chai'

import { LodgingFactory } from '../../../factories/lodging'
import { MoveFactory } from '../../../factories/move'
import { GenericEvent } from '../../types/generic_event'

import { hasLodge } from './has-lodge'

const mlsEvent: GenericEvent = {
  id: '',
  occurred_at: '',
  details: {},
  event_type: 'MoveLodgingStart',
}

describe('Move', function () {
  context('with no events', function () {
    it('should not be marked as a lodging', function () {
      const move = MoveFactory.build({ important_events: [], lodgings: [] })
      expect(hasLodge(move)).to.equal(false)
    })
  })

  context('with a MoveLodgingStart event', function () {
    it('should be marked as a lodging', function () {
      const move = MoveFactory.build({
        important_events: [mlsEvent],
        lodgings: [],
      })
      expect(hasLodge(move)).to.equal(true)
    })
  })

  context('when the move has Lodgings', function () {
    it('should be marked as a lodging', function () {
      const move = MoveFactory.build({
        important_events: [],
        lodgings: [LodgingFactory.build()],
      })
      expect(hasLodge(move)).to.equal(true)
    })
  })

  context('when all of the move Lodgings are cancelled', function () {
    it('should not be marked as a lodging', function () {
      const move = MoveFactory.build({
        important_events: [],
        lodgings: [
          LodgingFactory.build({ status: 'cancelled' }),
          LodgingFactory.build({ status: 'cancelled' }),
        ],
      })
      expect(hasLodge(move)).to.equal(false)
    })
  })

  context('when the move is cancelled', function () {
    it('should not be marked as a lodging', function () {
      const move = MoveFactory.build({
        status: 'cancelled',
        important_events: [mlsEvent],
        lodgings: [LodgingFactory.build({ status: 'proposed' })],
      })
      expect(hasLodge(move)).to.equal(false)
    })
  })

  context('when only some of the move Lodgings are cancelled', function () {
    it('should be marked as a lodging', function () {
      const move = MoveFactory.build({
        important_events: [],
        lodgings: [
          LodgingFactory.build({ status: 'cancelled' }),
          LodgingFactory.build({ status: 'proposed' }),
        ],
      })
      expect(hasLodge(move)).to.equal(true)
    })
  })
})
