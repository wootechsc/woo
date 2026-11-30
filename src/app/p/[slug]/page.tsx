import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { randomUUID } from 'node:crypto'

export default async function PublicWooPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const supabase = await createClient()
  const { data: page } = await supabase.from('woomaps_pages').select('title, description, content').eq('slug', slug).eq('status', 'published').maybeSingle()
  if (!page) notFound()
  const blocks = Array.isArray((page.content as { blocks?: unknown[] } | null)?.blocks) ? (page.content as { blocks: Array<{ type?: string; title?: string; subtitle?: string }> }).blocks : []
  return <main className="min-h-screen bg-white text-slate-900"><section className="mx-auto max-w-4xl px-6 py-24 text-center"><h1 className="text-4xl font-bold tracking-tight">{page.title}</h1><p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600">{page.description}</p>{blocks.filter(block => block.type === 'hero').map((block, index) => <p key={index} className="mt-4 text-slate-600">{block.subtitle}</p>)}<form action="/api/woomaps/capture" method="post" className="mx-auto mt-10 grid max-w-md gap-3 text-left"><input type="hidden" name="page_slug" value={slug} /><input type="hidden" name="idempotency_key" value={randomUUID()} /><label className="text-sm">Nome<input name="name" required className="mt-1 w-full rounded-md border px-3 py-2" /></label><label className="text-sm">WhatsApp<input name="phone" required className="mt-1 w-full rounded-md border px-3 py-2" /></label><label className="text-sm">E-mail<input name="email" type="email" className="mt-1 w-full rounded-md border px-3 py-2" /></label><button className="rounded-md bg-orange-600 px-4 py-3 font-medium text-white" type="submit">Quero saber mais</button></form></section></main>
}
