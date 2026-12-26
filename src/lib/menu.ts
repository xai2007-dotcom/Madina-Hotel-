import type { Category, Dish } from './types.ts'

export const CATEGORIES: readonly Category[] = ['Main course', 'Rice & Biryani', 'Breads']

// A dish's id is its position here. Add new dishes at the end; never reorder.
const LIST = `Chicken Tandoori Biryani 210
Mutton Handi 330
Lachha Paratha 35
Chicken Dabba Gosht 280
Mutton Masala 280
Mutton Dal Gosht 280
Mutton Angara 290
Mutton Mughlai 320
Mutton Kadhai 320
Mutton Rashida 320
Mutton Kolhapuri 350
Mutton Rogan Josh 320
Mutton Dabba Gosht 300
Chana Masala 170
Mix Bhaji 160
Matar Paneer 180
Veg Kolhapuri 190
Paneer Masala 190
Paneer Kolhapuri 280
Paneer Kadhai 280
Paneer Tikka Masala 290
Tufani Paneer 280
Tandoori Roti 20
Butter Tandoori Roti 30
Butter Tandoori Paratha 40
Butter Chapati Roti 20
Butter Tandoori Naan 60
Veg Biryani 190
Paneer Biryani 210
Egg Biryani 190
Chicken Bhunna Biryani 250
Chicken Tikka Biryani 250
Mutton Biryani 390
Chicken Muradabadi Biryani 210
Dal Khichdi 170
Dal Khichdi Tadka 190
Masala Khichdi 200
Jeera Rice 140
Plain Rice 90
Basmati Rice 140
Veg Tawa Pulao 190
Chicken Tawa Pulao 220`

const PHOTOS = new Set([0, 1, 2, 5, 22, 32])

export const seedMenu = (): Dish[] =>
  LIST.split('\n').map((line, id) => {
    const cut = line.lastIndexOf(' ')
    const name = line.slice(0, cut)
    return {
      id,
      name,
      price: Number(line.slice(cut + 1)),
      veg: !/^(Chicken|Egg|Mutton)/.test(name),
      category: /Biryani|Rice|Khichdi|Pulao/.test(name)
        ? 'Rice & Biryani'
        : /Roti|Naan|Paratha/.test(name)
          ? 'Breads'
          : 'Main course',
      soldOut: false,
      ...(PHOTOS.has(id) ? { photo: `./food/${id}.webp` } : {}),
    }
  })
