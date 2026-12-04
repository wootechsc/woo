export default function CatalogPage() {
  return (
    <main className="p-6">
      <h1 className="text-2xl font-bold mb-4">Catálogo de Produtos</h1>
      <p className="text-muted-foreground">Lista de produtos cadastrados.</p>
      <table className="mt-4 w-full border rounded-md overflow-hidden">
        <thead>
          <tr className="border-b bg-muted/50">
            <th className="p-3">Nome</th>
            <th className="p-3 text-right">Preço (R$)</th>
            <th className="p-3 text-right">SKU</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b">
            <td className="p-3">Produto Exemplo</td>
            <td className="p-3 text-right">199,90</td>
            <td className="p-3 text-right">EXE-001</td>
          </tr>
        </tbody>
      </table>
    </main>
  )
}