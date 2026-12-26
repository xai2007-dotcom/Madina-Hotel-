import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/** Undefined when the app is built without a project, so it can still run on one device. */
export const supabase = url && key ? createClient(url, key) : undefined
