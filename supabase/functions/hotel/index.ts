import { handle } from './server.ts'

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void }

const keys = Deno.env.get('SUPABASE_SECRET_KEYS')
const secret = (keys && JSON.parse(keys).default) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
Deno.serve((req) => handle(req, { url: Deno.env.get('SUPABASE_URL')!, secret }))
