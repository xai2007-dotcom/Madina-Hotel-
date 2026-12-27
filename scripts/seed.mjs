// Prints the SQL that fills a new, empty database with this restaurant's settings and menu.
// npm run -s seed > supabase/migrations/<version>_menu.sql
import { emptyState } from '../src/lib/engine.ts'

const s = emptyState()
const q = (v) => (v === undefined ? 'null' : typeof v === 'string' ? `'${v.replaceAll("'", "''")}'` : String(v))
console.log(`insert into private.hotel (next_dish, settings) values (${s.nextDish}, ${q(JSON.stringify(s.settings, null, 2))});

insert into private.dishes (id, name, price, half, veg, category, photo) values
${s.menu.map((d) => `  (${[d.id, d.name, d.price, d.half, d.veg, d.category, d.photo].map(q).join(', ')})`).join(',\n')};`)
