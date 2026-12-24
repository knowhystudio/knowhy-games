import { onRequest } from './functions/api/leaderboard';

type Env = Parameters<typeof onRequest>[0]['env'] & {
  ASSETS: { fetch(request: Request): Promise<Response> };
};

export default {
  fetch(request: Request, env: Env) {
    if (new URL(request.url).pathname === '/api/leaderboard') {
      return onRequest({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};
