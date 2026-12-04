export default function ProposalsPage() {
  return (
    <main className="p-6">
      <h1 className="text-2xl font-bold mb-4">Minhas Propostas</h1>
      <p className="text-muted-foreground">Lista de propostas enviadas.</p>
      <ul className="mt-4 space-y-2">
        <li className="p-3 rounded-md border">Proposta #1 - Cliente X - R$ 1.200,00</li>
        <li className="p-3 rounded-md border">Proposta #2 - Cliente Y - R$ 850,00</li>
      </ul>
    </main>
  )
}