// A função ai-gateway usa o "serve" antigo do Deno, que abre a porta 8000 para a rede toda. Nos testes, a mesma função
// atende só neste computador, na porta escolhida por DENO_SERVE_ADDRESS.
export const serve = (handler: (request: Request) => Promise<Response>) => Deno.serve(handler);
