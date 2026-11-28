import 'server-only'
import type { BackendStreamServiceError } from '@memon/backend'

/** HTTP status of a stream-service error; a cluster-only Run file offline is 503. */
export function streamErrorStatus(code: BackendStreamServiceError['code']): number {
  switch (code) {
    case 'INVALID_RESOURCE':
      return 400
    case 'AMBIGUOUS_RESOURCE':
      return 409
    case 'SOURCE_UNAVAILABLE':
      return 503
    default:
      return 404
  }
}
