import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function PATCH() {
  return NextResponse.json(
    { error: 'A concessão e a revogação de módulos são exclusivas do Mega Admin.' },
    { status: 403 },
  );
}
