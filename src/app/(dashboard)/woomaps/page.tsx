'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

type Project = { id: string; name: string; product: string; status: string; slug: string }
type Page = { id: string; title: string; slug: string; status: string; woomaps_projects?: { name?: string; product?: string } }

export default function WooMapsPage() {
  const [projects, setProjects] = useState<Project[]>([])
  const [pages, setPages] = useState<Page[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => { Promise.all([fetch('/api/woomaps/projects').then(r => r.json()), fetch('/api/woomaps/pages').then(r => r.json())]).then(([a, b]) => { setProjects(a.projects ?? []); setPages(b.pages ?? []) }).finally(() => setLoading(false)) }, [])
  return <main className="mx-auto max-w-6xl space-y-8 p-6">
    <div><p className="text-sm font-medium text-orange-600">WooMaps</p><h1 className="text-3xl font-semibold">Marketing local conectado ao CRM</h1><p className="mt-2 text-muted-foreground">Crie páginas, capture leads e acompanhe a conversão no WACRM.</p></div>
    <div className="grid gap-4 md:grid-cols-3"><Metric label="Projetos" value={projects.length} /><Metric label="Páginas" value={pages.length} /><Metric label="Produtos" value="WooPages · WooSites" /></div>
    <section className="rounded-xl border bg-card p-5"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Projetos</h2><Link className="rounded-md bg-orange-600 px-4 py-2 text-sm font-medium text-white" href="/woomaps/new">Novo projeto</Link></div>{loading ? <p>Carregando…</p> : projects.length === 0 ? <p className="text-muted-foreground">Crie seu primeiro projeto de WooPages ou WooSites.</p> : <div className="grid gap-3 md:grid-cols-2">{projects.map(p => <div key={p.id} className="rounded-lg border p-4"><div className="flex justify-between"><h3 className="font-medium">{p.name}</h3><span className="text-xs uppercase text-orange-600">{p.product}</span></div><p className="mt-2 text-sm text-muted-foreground">/{p.slug} · {p.status}</p></div>)}</div>}</section>
    <section className="rounded-xl border bg-card p-5"><h2 className="mb-4 text-lg font-semibold">Páginas publicáveis</h2>{pages.length === 0 ? <p className="text-muted-foreground">As páginas criadas aparecerão aqui.</p> : <div className="space-y-2">{pages.map(p => <div key={p.id} className="flex items-center justify-between rounded-lg border p-3"><span>{p.title}</span><span className="text-sm text-muted-foreground">/{p.slug} · {p.status}</span></div>)}</div>}</section>
  </main>
}
function Metric({ label, value }: { label: string; value: string | number }) { return <div className="rounded-xl border bg-card p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></div> }
