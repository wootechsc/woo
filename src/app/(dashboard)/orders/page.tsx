export default function OrdersPage() {
  return (
    <main className="p-6">
      <h1 className="text-2xl font-bold mb-4">Meus Pedidos</h1>
      <p className="text-muted-foreground">Lista de pedidos realizados.</p>
      <ul className="mt-4 space-y-2">
        <li className="p-3 rounded-md border">Pedido #101 - Pago - R$ 350,00</li>
        <li className="p-3 rounded-md border">Pedido #102 - Pendente - R$ 120,00</li>
      </ul>
    </main>
  )
}