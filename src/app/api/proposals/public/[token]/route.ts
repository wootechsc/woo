import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import {
  createOrderPix,
  getProposalByToken,
  publicProposalView,
} from '@/lib/commerce'

function errorStatus(message: string): number {
  if (message.includes('proposal_not_found')) return 404
  if (message.includes('proposal_expired')) return 410
  return 409
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params
    const db = supabaseAdmin()
    const data = await getProposalByToken(db, token)
    if (!data) {
      return NextResponse.json({ error: 'Proposta não encontrada.' }, { status: 404 })
    }

    const p = data.proposal
    if (
      p.status !== 'accepted' &&
      p.valid_until &&
      new Date(String(p.valid_until)).getTime() < Date.now()
    ) {
      await db.from('proposals').update({ status: 'expired' }).eq('id', p.id)
      p.status = 'expired'
    }

    return NextResponse.json(publicProposalView(data))
  } catch {
    return NextResponse.json({ error: 'internal_error' }, { status: 500 })
  }
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params
    const db = supabaseAdmin()
    const data = await getProposalByToken(db, token)
    if (!data) {
      return NextResponse.json({ error: 'Proposta não encontrada.' }, { status: 404 })
    }

    const proposal = data.proposal
    const { data: orderId, error } = await db.rpc('accept_proposal', {
      p_proposal_id: proposal.id,
      p_account_id: proposal.account_id,
    })
    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: errorStatus(error.message) },
      )
    }

    let pix = null
    let warning: string | undefined
    try {
      const result = await createOrderPix(
        db,
        String(orderId),
        String(proposal.account_id),
      )
      pix = result
      warning = result.warning
    } catch (pixErr) {
      warning =
        pixErr instanceof Error
          ? pixErr.message
          : 'Não foi possível gerar o Pix agora.'
    }

    const { data: order } = await db
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle()

    return NextResponse.json({
      success: true,
      order,
      pix,
      warning,
    })
  } catch {
    return NextResponse.json({ error: 'internal_error' }, { status: 500 })
  }
}
