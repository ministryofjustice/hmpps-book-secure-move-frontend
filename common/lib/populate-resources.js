const Sentry = require('@sentry/node')
const { pick, uniqWith } = require('lodash')

const findUnpopulatedResources = require('./find-unpopulated-resources')

const populateResources = (obj, req, options, processed = []) => {
  const unpopulated = findUnpopulatedResources(obj, options).filter(
    resource => !processed.includes(resource)
  )

  if (!unpopulated.length) {
    const uniqueProcessed = uniqWith(
      processed,
      (a, b) => a.id === b.id && a.type === b.type
    )
    
    // TODO: Find way to deserialize missing resources properly
    if (uniqueProcessed.length > 1) {
      const unprocessedError = new Error('Missing resource')
      const cleanedObj = obj.map(event => {
        return {
          ...pick(event, ['id', 'type', 'event_type', 'classification']),
          eventable: pick(event.eventable, ['id', 'type']),
        }
      })

      Sentry.withScope(scope => {
        scope.setLevel('warning')
        scope.setContext('Events', {
          'All events': JSON.stringify(cleanedObj),
          'Unpopulated resources': JSON.stringify(uniqueProcessed),
        })
        Sentry.captureException(unprocessedError)
      })
    }

    return
  }

  return populateResources(obj, req, options, unpopulated)
}

module.exports = populateResources
