'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'

interface ProposalItem {
  id: string
  description: string
  quantity: number
  unit_price_cents: number
  total_cents: number
}

interface ProposalView {
  id: string
  title: string
  notes: string | null
  status: string
  currency: string
  subtotal_cents: number
  discount_cents: number
  total_cents: number
  valid_until: string | null
  accepted_at: string | null
}

interface PixResult {
  checkoutUrl?: string | null
  qrCodeText?: string | null
  qrCodeUrl?: string | null
  configured?: boolean
}

function money(cents: number, currency = 'BRL') {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency,
  }).format((cents || 0) / 100)
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Rascunho',
  sent: 'Aguardando sua aprovação',
  accepted: 'Aprovada',
  declined: 'Recusada',
  expired: 'Expirada',
}

export default function PublicProposalPage() {
  const params = useParams<{ token: string }>()
  const token = params?.token
  const [proposal, setProposal] = useState<ProposalView | null>(null)
  const [items, setItems] = useState<ProposalItem[]>([])
  const [loading, setLoading] = useState(true)
  const [accepting, setAccepting] = useState(false)
  const [error, setError] = useState('')
  const [pix, setPix] = useState<PixResult | null>(null)

  const load = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const res = await fetch(`/api/proposals/public/${token}`, {
        cache: 'no-store',
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Proposta não encontrada.')
      setProposal(data.proposal)
      setItems(data.items ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  const accept = async () => {
    if (!token) return
    setAccepting(true)
    setError('')
    try {
      const res = await fetch(`/api/proposals/public/${token}`, {
        method: 'POST',
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Não foi possível aceitar.')
      setPix(data.pix ?? null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao aceitar.')
    } finally {
      setAccepting(false)
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl p-8 text-sm text-muted-foreground">
        Carregando proposta...
      </main>
    )
  }

  if (!proposal) {
    return (
      <main className="mx-auto max-w-2xl p-8">
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {error || 'Proposta não encontrada.'}
        </p>
      </main>
    )
  }

  const canAccept = proposal.status === 'sent' || proposal.status === 'draft'

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6 sm:p-10">
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          Proposta comercial
        </p>
        <h1 className="text-2xl font-semibold">{proposal.title}</h1>
        <p className="text-sm text-muted-foreground">
          {STATUS_LABEL[proposal.status] ?? proposal.status}
          {proposal.valid_until
            ? ` · válida até ${new Date(proposal.valid_until).toLocaleDateString('pt-BR')}`
            : ''}
        </p>
      </header>

      {proposal.notes ? (
        <p className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-4 text-sm">
          {proposal.notes}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-3 font-medium">Item</th>
              <th className="p-3 text-right font-medium">Qtd.</th>
              <th className="p-3 text-right font-medium">Valor</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t">
                <td className="p-3">{item.description}</td>
                <td className="p-3 text-right">{item.quantity}</td>
                <td className="p-3 text-right">
                  {money(item.total_cents, proposal.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-1 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Subtotal</span>
          <span>{money(proposal.subtotal_cents, proposal.currency)}</span>
        </div>
        {proposal.discount_cents > 0 ? (
          <div className="flex justify-between">
            <span className="text-muted-foreground">Desconto</span>
            <span>- {money(proposal.discount_cents, proposal.currency)}</span>
          </div>
        ) : null}
        <div className="flex justify-between border-t pt-2 text-base font-semibold">
          <span>Total</span>
          <span>{money(proposal.total_cents, proposal.currency)}</span>
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {pix ? (
        <section className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm">
          <p className="font-medium">Proposta aceita!</p>
          {pix.checkoutUrl ? (
            <a
              className="inline-block rounded-md bg-emerald-600 px-4 py-2 font-medium text-white"
              href={pix.checkoutUrl}
              rel="noreferrer noopener"
              target="_blank"
            >
              Pagar com Pix
            </a>
          ) : pix.qrCodeText ? (
            <p className="break-all font-mono text-xs">{pix.qrCodeText}</p>
          ) : (
            <p className="text-muted-foreground">
              O pagamento será combinado com a equipe.
            </p>
          )}
        </section>
      ) : canAccept ? (
        <button
          className="w-full rounded-md bg-primary px-4 py-3 font-medium text-primary-foreground disabled:opacity-60"
          disabled={accepting}
          onClick={() => void accept()}
          type="button"
        >
          {accepting ? 'Aceitando...' : 'Aceitar proposta'}
        </button>
      ) : null}
    </main>
  )
}
