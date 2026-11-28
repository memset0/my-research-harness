// Response DTOs: Log file listings (`/api/log-files`).
// Shared by the route handlers that build these bodies and the client
// fetchers in `lib/api.ts`. Types and pure helpers only — no server imports.

export interface LogFileEntry {
  name: string
  path?: string
  resource?: string
  size: number
  mtime: number
}

/** Where a Run's untracked files live when it executed on a GPU cluster. */
export interface RunClusterState {
  name: string
  state: 'available' | 'unavailable' | 'unconfigured'
}

export interface LogFilesResponse {
  files: LogFileEntry[]
  /** Present for a Run that executed on a GPU cluster. */
  cluster?: RunClusterState
}

export interface LogLinesResponse {
  totalLines: number
  lines: { lineNumber: number; text: string }[]
}
