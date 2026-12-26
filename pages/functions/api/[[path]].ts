// Keep the Pages origin and the original WebSocket upgrade intact.
export const onRequest: PagesFunction<{ GAME: Fetcher }> = ({ env, request }) =>
  env.GAME.fetch(request)
