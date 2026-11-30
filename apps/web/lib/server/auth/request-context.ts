// Helpers for handlers to read the role / scope that middleware computed
// for the current request. Middleware sets these as request headers via
// `NextResponse.next({ request: { headers } })`; handlers retrieve them
// either from the incoming request (`req.headers`) or from `next/headers`
// for server components.

import 'server-only'

import { type ProjectRef, ProjectRefSchema } from '@memon/core'
import { headers } from 'next/headers'
import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { type AccountLevel, type Capability, levelCan } from './capabilities'

export type IdentityRole = 'owner' | 'viewer' | 'anon'

/** One document a viewer may read through a document-scoped share. */
export interface DocumentScope {
  host?: string
  project: string
  kind: 'experiment' | 'wiki' | 'report'
  id: string
}

export interface RequestIdentity {
  role: IdentityRole
  scopeProjects: Set<string>
  scopeProjectRefs: ProjectRef[]
  /** Document-scoped share grants (their Projects are only in scope per request). */
  scopeDocuments?: DocumentScope[]
  /** This request's Project is visible only through a document grant. */
  documentOnly?: boolean
  /** The signed-in account, when there is one. */
  account?: RequestAccount | null
}

const ROLE_HEADER = 'x-memon-role'
/** base64url JSON `{id, username, level, tokenKey?}` of the signed-in account, or empty. */
export const ACCOUNT_HEADER = 'x-memon-account'

export interface RequestAccount {
  id: number
  username: string
  level: AccountLevel
  /** The API token that authenticated the request (`<token id>.<created ms>`), if any. */
  tokenKey?: string
}

const AccountSchema = z
  .object({
    id: z.number().int().positive(),
    username: z.string().min(1).max(64),
    level: z.enum(['super_admin', 'admin', 'user', 'guest']),
    tokenKey: z
      .string()
      .regex(/^[0-9]{1,15}\.[0-9]{1,15}$/)
      .optional(),
  })
  .strict()

export function encodeAccountHeader(account: RequestAccount | null): string {
  if (!account) return ''
  return Buffer.from(JSON.stringify(AccountSchema.parse(account)), 'utf8').toString('base64url')
}

export function parseAccountHeader(value: string | null | undefined): RequestAccount | null {
  if (!value || value.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(value)) return null
  try {
    const parsed = AccountSchema.safeParse(
      JSON.parse(Buffer.from(value, 'base64url').toString('utf8')),
    )
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Defense in depth for handlers: the request's account holds `capability`. */
export function requestCan(req: NextRequest | Request, capability: Capability): boolean {
  return levelCan(parseAccountHeader(req.headers.get(ACCOUNT_HEADER))?.level, capability)
}

export function readAccountFromRequest(req: NextRequest | Request): RequestAccount | null {
  return parseAccountHeader(req.headers.get(ACCOUNT_HEADER))
}

export async function readAccountFromHeaders(): Promise<RequestAccount | null> {
  return parseAccountHeader((await headers()).get(ACCOUNT_HEADER))
}
const SCOPE_HEADER = 'x-memon-scope'
export const HOST_SCOPE_HEADER = 'x-memon-host-scope'
export const DOCUMENT_SCOPE_HEADER = 'x-memon-doc-scope'
/** `1` when this request's Project was admitted only through a document grant. */
export const DOCUMENT_ONLY_HEADER = 'x-memon-document-only'

const DocumentScopeSchema = z
  .object({
    host: z.string().min(1).optional(),
    project: z.string().min(1),
    kind: z.enum(['experiment', 'wiki', 'report']),
    id: z.string().min(1).max(256),
  })
  .strict()

export function encodeDocumentScopeHeader(scopes: readonly DocumentScope[]): string {
  return Buffer.from(JSON.stringify(scopes), 'utf8').toString('base64url')
}

function parseDocumentScopeHeader(value: string | null | undefined): DocumentScope[] {
  if (!value || value.length > 16384 || !/^[A-Za-z0-9_-]+$/.test(value)) return []
  try {
    const parsed = z
      .array(DocumentScopeSchema)
      .max(64)
      .safeParse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

export function encodeHostScopeHeader(scopes: readonly ProjectRef[]): string {
  const parsed = scopes.map((scope) => ProjectRefSchema.parse(scope))
  return Buffer.from(JSON.stringify(parsed), 'utf8').toString('base64url')
}

function parseHostScopeHeader(value: string | null | undefined): ProjectRef[] {
  if (!value || value.length > 8192 || !/^[A-Za-z0-9_-]+$/.test(value)) return []
  try {
    const decoded = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    if (!Array.isArray(decoded) || decoded.length > 256) return []
    const parsed = decoded.map((scope) => ProjectRefSchema.parse(scope))
    const seen = new Set<string>()
    for (const scope of parsed) {
      const key = `${scope.host}\0${scope.project}`
      if (seen.has(key)) return []
      seen.add(key)
    }
    return parsed
  } catch {
    return []
  }
}

function parseIdentity(
  role: string | null | undefined,
  scopeRaw: string | null | undefined,
  hostScopeRaw: string | null | undefined,
  documentScopeRaw?: string | null,
  documentOnlyRaw?: string | null,
  accountRaw?: string | null,
): RequestIdentity {
  const r: IdentityRole = role === 'owner' || role === 'viewer' || role === 'anon' ? role : 'anon'
  const scopeProjects = new Set<string>()
  if (scopeRaw) {
    for (const part of scopeRaw.split(',')) {
      const trimmed = part.trim()
      if (trimmed) scopeProjects.add(trimmed)
    }
  }
  return {
    role: r,
    scopeProjects,
    scopeProjectRefs: parseHostScopeHeader(hostScopeRaw),
    scopeDocuments: r === 'viewer' ? parseDocumentScopeHeader(documentScopeRaw) : [],
    documentOnly: r === 'viewer' && documentOnlyRaw === '1',
    account: parseAccountHeader(accountRaw) ?? undefined,
  }
}

/** For route-handler files that receive a NextRequest. */
export function readIdentityFromRequest(req: NextRequest | Request): RequestIdentity {
  // Both NextRequest and standard Request expose `.headers`.
  const h = req.headers
  return parseIdentity(
    h.get(ROLE_HEADER),
    h.get(SCOPE_HEADER),
    h.get(HOST_SCOPE_HEADER),
    h.get(DOCUMENT_SCOPE_HEADER),
    h.get(DOCUMENT_ONLY_HEADER),
    h.get(ACCOUNT_HEADER),
  )
}

/** For server components / actions. */
export async function readIdentityFromHeaders(): Promise<RequestIdentity> {
  const h = await headers()
  return parseIdentity(
    h.get(ROLE_HEADER),
    h.get(SCOPE_HEADER),
    h.get(HOST_SCOPE_HEADER),
    h.get(DOCUMENT_SCOPE_HEADER),
    h.get(DOCUMENT_ONLY_HEADER),
    h.get(ACCOUNT_HEADER),
  )
}
