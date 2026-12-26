import { createClient } from '@supabase/supabase-js'

// Both values are public. They are set in .env.local, and in the deploy workflow for the live site.
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
