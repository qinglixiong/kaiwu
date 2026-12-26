export interface Env { readonly APP_NAME?: string }

export async function handle(request: Request, env: Env = {}): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/health') {
    return Response.json({ ok: true, name: env.APP_NAME ?? '{{id}}' });
  }
  return Response.json({ error: 'not_found' }, { status: 404 });
}

export default {
  async fetch(request: Request, env: Env = {}): Promise<Response> {
    return handle(request, env);
  },
};
