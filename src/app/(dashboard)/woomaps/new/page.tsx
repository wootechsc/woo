'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'

export default function NewWooMapsProjectPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [product, setProduct] = useState<'woopages' | 'woosites'>('woopages')
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('')
    const response = await fetch('/api/woomaps/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, product }) })
    const data = await response.json()
    if (!response.ok) { setError(data.error ?? 'Não foi possível criar o projeto.'); return }
    router.push('/woomaps')
  }
  return <main className="mx-auto max-w-2xl p-6"><h1 className="text-2xl font-semibold">Novo projeto WooMaps</h1><p className="mt-2 text-muted-foreground">Escolha se o projeto será uma landing page ou um site institucional.</p><form onSubmit={submit} className="mt-8 space-y-5 rounded-xl border bg-card p-6"><label className="block"><span className="text-sm font-medium">Nome</span><input required value={name} onChange={e => setName(e.target.value)} className="mt-2 w-full rounded-md border bg-background px-3 py-2" placeholder="Campanha de limpeza pós-obra" /></label><label className="block"><span className="text-sm font-medium">Produto</span><select value={product} onChange={e => setProduct(e.target.value as typeof product)} className="mt-2 w-full rounded-md border bg-background px-3 py-2"><option value="woopages">WooPages — landing pages</option><option value="woosites">WooSites — sites institucionais</option></select></label>{error && <p className="text-sm text-red-600">{error}</p>}<button className="rounded-md bg-orange-600 px-4 py-2 font-medium text-white" type="submit">Criar projeto</button></form></main>
}
