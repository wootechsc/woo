import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'

import {
  readTenantCookie,
  type TenantClientConfig,
} from '@/lib/tenancy/tenant-propagation'

interface WooRuntimeConfig {
  supabaseUrl?: string
  supabaseAnonKey?: string
}

const browserClients = new Map<string, SupabaseClient>()

function tenantConfig(): TenantClientConfig | null {
  if (typeof document === 'undefined') {
    return null
  }
  return readTenantCookie(document.cookie)
}

function runtimeConfig(): WooRuntimeConfig | null {
  if (typeof window === 'undefined') {
    return null
  }
  const win = window as Window & { __WOOCRM_RUNTIME_CONFIG__?: WooRuntimeConfig }
  return win.__WOOCRM_RUNTIME_CONFIG__ ?? null
}

export function createClient() {
  const tenant = tenantConfig()
  const runtime = runtimeConfig()

  const clean = (val?: string | null) => (val ?? '').trim().replace(/^["']|["']$/g, '');
  const supabaseUrl = clean(tenant?.u || runtime?.supabaseUrl || process.env.NEXT_PUBLIC_SUPABASE_URL)
  const supabaseAnonKey = clean(tenant?.a || runtime?.supabaseAnonKey || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)

  const cacheKey = `${supabaseUrl}|${supabaseAnonKey}`
  const existing = browserClients.get(cacheKey)
  if (existing) return existing

  const client = createBrowserClient(supabaseUrl, supabaseAnonKey)
  browserClients.set(cacheKey, client)
  return client
}
