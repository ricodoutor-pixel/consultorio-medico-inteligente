/**
 * GA4 é inicializado uma vez em index.html e conta as navegações pelo histórico.
 * O proprietário confirmou essa opção ativa no fluxo de dados do Google.
 * Mantemos este ponto de montagem sem disparos manuais para evitar page_view duplicado.
 * Eventos de conversão permanecem nos seus próprios emissores.
 */
export function GoogleAnalyticsProvider() {
  return null;
}
