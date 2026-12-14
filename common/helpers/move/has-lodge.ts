import { Move } from '../../types/move'

export function hasLodge(move: Move): boolean {
  // Cancelling a move does not cancel its lodgings in the API
  if (move.status === 'cancelled') {
    return false
  }

  const importantEvents = move.important_events || []

  const hasLodgingResource = !!move.lodgings?.some(
    lodging => lodging.status !== 'cancelled'
  )
  const hasLodgingStart = importantEvents
    .flatMap(e => e.event_type)
    .includes('MoveLodgingStart')

  return hasLodgingStart || hasLodgingResource
}
