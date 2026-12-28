import type { Category, Dish } from './types.ts'

// The hotel's printed card. Each line is a dish and its price, or its half and full price.
// Masala Rice and Ice Cream are on the card without a price, so they are left out.
const RESTAURANT = `# Chicken Gravy (Bone)
Chicken Masala Fry 120 200
Chicken Angaare 130 230
Chicken Daal Gosht 120 200
Chicken Kadhai 200 300
Chicken Handi 200 300
Chicken Mughlai 200 300
Chicken Rasheeda 200 300
Chicken Kolhapuri 250 350
Chicken Afghani 250 350
Chicken Nawabi 250 350
Chicken Korma 150 250
Chicken Dabba Gosht 200 300
Chicken Tawa Masala 200 300
Chicken 2 Pyaza 130 230
Chicken Raajma Masala 170 270
Chicken Masoor Masala 170 270
Chicken Palak 180 280
# Chicken Gravy (Boneless)
Chicken Keema Fry 120 200
Chicken Keema Ghotala 130 230
Butter Chicken 200 300
Chicken Tikka Masala 200 300
Chicken Lazeez 200 350
Chicken Mumtaz 200 350
Chicken Bhuna 200 300
Chicken Lahori 200 300
Chicken Hyderabadi 200 300
Chicken Chatpata 200 350
Chicken Baalti 200 300
# Chicken Gravy
Chicken Madina Special 550
Chicken Patiyala 450
Chicken Tiranga 450
Chicken Lapeta 400
Chicken Metro 450
Chicken Panjabi 550
Chicken Yaadgaar 550
Chicken Tufaani 500
Chicken Chingari 500
Chicken Arbian 600
Chicken Lucknowi 600
Chicken Albela 450
Chicken Banjara 500
Chicken Hariyaali 500
Chicken Murgh Musalam 400 700
# Mutton Gravy
Mutton Masala 200 300
Mutton Angaare 230 330
Mutton Daal Gosht 200 300
Mutton Moghlai 250 350
Mutton Rasheeda 250 350
Mutton Kolhapuri 300 400
Mutton Kadhai 250 350
Mutton Handi 250 350
Mutton 2 Pyaza 200 300
Mutton Dabba Gosht 250 350
Mutton Roghan Jush 250 350
Mutton Afghani 300 400
Mutton Korma 200 300
Mutton Palak 200 300
Mutton Rangeela 550
Mutton Madina Special 700
Mutton Tawa Masala 250 350
Mutton Sukkha 600
Mutton Lucknowi 700
# Egg
Anda Masala Fry 90 160
Anda Tod Fod 100 180
Anda Bhurji 40 60
Anda Omlette 30 40
# Tandoori / Tikka / Kabab
Leg Tandoori 120
Half Chicken Tandoori 200
Full Chicken Tandoori 350
Chicken Tikka 120
Chicken Pahadi Tikka 120
Chicken Malai Tikka 120
Chicken Seekh Kabab 70
Chicken Cheese Kabab 40
Chicken Schezwan Kabab 40
Chicken Myonis Kabab 40
Chicken Hara Bhara Kabab 40
Chicken Cutlet 40
Chicken Cutlet Pav 45
Chicken Roll 50
Chicken Kaandi 60
Chicken Baida Roti 70
Chicken Lakhnawi Kabab 15
Chicken Lakhnawi Kabab Pav 20
Chicken Russian Kabab 30
Chicken Russian Kabab Pav 35
# Biryani / Pulao
Chicken Tandoori Biryani 80 140
Chicken Tikka Biryani 120 180
Chicken Bhuna Biryani 120 180
Chicken Moradabadi Pulao 80 140
Chicken Tawa Pulao 100 160
Mutton Biryani 180 300
Mutton Tawa Pulao 180 300
Anda Biryani 80 140
# Veg Biryani
Veg Biryani 80 140
Veg Tawa Pulao 80 140
Paneer Biryani 100 150
Paneer Tawa Pulao 100 150
# Rice
Saada Rice 40 60
Jeera Rice 60 100
Basmati Rice 60 100
Daal Rice 60 100
# Daal
Saada Daal 60 100
Daal Fry 90 160
Daal Fry Tadka 120 200
Daal Ghotala 100 180
Daal Khichdi 120 200
Daal Khichdi Tadka 140 240
# Vegetable
Sabji 60 100
Sabji Fry 70 120
Mix Veg 120 200
Chana Masala 120 200
Mutter Paneer 120 200
Veg Kolhapuri 130 230
Veg Keema Kasturi 150 250
Veg Handi 150 250
Veg Tawa Masala 150 250
Aalu Mutter 100 150
Aalu Palak 100 150
# Paneer
Paneer Bhurji 130 230
Paneer Masala 130 230
Paneer Handi 200 300
Paneer Kolhapuri 200 300
Paneer Kadhai 200 300
Paneer Tikka Masala 200 300
Paneer Butter Masala 200 300
Shahi Paneer 200 300
Tufaani Paneer 250 350
Palak Paneer 150 250
# Roti / Paratha
Chapati 10
Butter Chapati 15
Tandoori Roti 15
Butter Tandoori Roti 20
Butter Tandoori Paratha 30
Tandoori Naan 35
Butter Tandoori Naan 40
Laccha Paratha 25
Butter Laccha Paratha 30
# Cold Drinks
Campa (150 ml) 10
Campa (500 ml) 20
Campa (1 litre) 40
Campa (2.25 litre) 90
Campa Energy (180 ml) 30
Lahori Zeera (160 ml) 10
Lahori Zeera (300 ml) 20
Appy Fizz (250 ml) 20
Mango Drink (250 ml) 20
Water Bottle (500 ml) 10
Water Bottle (1 litre) 20`

// After the | is what one price buys. It becomes part of the name.
const CATERING = `# Mutton Rice | 1 kg
Mutton Dum Biryani 1800
Mutton Malai Biryani 1800
Mutton Cocktail Biryani 1800
Mutton Cocktail Pulav 1600
Mutton Dal Gosht Rice Kolam 1700
Mutton Akhni Pulav Kolam 1600
Mutton Akhni Pulav Basmati 1700
Mutton Pulav With Sheekh 1700
# Chicken Rice | 1 kg
Chicken Dum Biryani 1050
Chicken Tandoori Biryani 1100
Chicken Tandoori Pulav 1000
Chicken Cocktail Pulav 1000
Chicken Malai Biryani 1100
Chicken Zamzam Pulav With Sheekh 1100
Chicken Tikka Biryani Boneless 1250
Chicken Malai Tikka Biryani Boneless 1300
Chicken Malai Sheekh Biryani Boneless 1300
Chicken Akhni Pulav 900
Chicken Moradabadi Biryani 900
Chicken Hyderabadi Biryani 1300
# Veg Rice | 1 kg
Veg Paneer Biryani 900
Paneer Tikka Biryani 1000
Veg Biryani 800
Paneer Biryani 1000
Veg Pulav 700
Jeera Rice 300
Green Peas Pulav 400
Veg Masala Pulav 600
# Mutton Gravy | 1 kg
Mutton Kaju 1300
Mutton Kurma 1300
Mutton Moghlai 1300
Mutton Green Masala 1300
Mutton Keema Dry 1300
Mutton Roast Gravy 1400
Mutton Dal Gosht 1600
Mutton Nahari 1500
Mutton Khichda 1800
# Chicken Gravy | 1 kg
Chicken Moghlai 900
Chicken Kurma 850
Chicken Kadhai 900
Chicken Angara 850
Chicken Kolhapuri 900
Chicken Green Masala 900
Chicken Tikka Masala Boneless 1000
Butter Chicken Boneless 1000
Chicken Tandoori Masala 900
Chicken Nahari Masala 850
# Veg Gravy | 1 kg
Veg Kolhapuri 850
Veg Kadhai 700
Paneer Masala 1000
Navratan Kurma 800
Dal Fry Tadka 700
Mutter Paneer 800
Chana Masala 700
# Starters | 1 kg
Chicken Lollypop 700
Chicken 65 Fry 600
Chicken Drumstick (1 pc) 80
# Veg Starter | 1 dozen
Veg Hara Bhara Kabab 500
Veg Cutlet 450
Veg Kabab 400
Veg Samosa 300
# Sweet Items | 1 kg
Labsi / Rava Sooji 700
Dudhi / Pav Ka Halwa 700
Pineapple 800
Gajar Halwa 800
Gulab Jamun (1 pc) 25`

const PREFIX = 'Catering: '
/** Sold by weight for functions, not by the plate. Guests cannot send these from a table. */
export const isCatering = (c: Category) => c.startsWith(PREFIX)

function read(text: string, prefix = ''): Omit<Dish, 'id'>[] {
  let category = ''
  let unit: string | undefined
  return text.split('\n').flatMap((line) => {
    if (line.startsWith('# ')) {
      const [title, per] = line.slice(2).split(' | ')
      category = prefix + title
      unit = per
      return []
    }
    const [, name, half, price] = line.match(/^(.+?)(?: (\d+))? (\d+)$/)!
    return {
      name: unit && !name.endsWith(')') ? `${name} (${unit})` : name,
      price: Number(price),
      ...(half && { half: Number(half) }),
      veg: !/Chicken|Mutton|Anda|^Leg/.test(name),
      category,
      soldOut: false,
    }
  })
}
const DISHES = [...read(RESTAURANT), ...read(CATERING, PREFIX)]

export const CATEGORIES: readonly Category[] = [...new Set(DISHES.map((d) => d.category))]
/** The menu a new, empty database starts with. */
export const seedMenu = (): Dish[] => DISHES.map((d, id) => ({ id, ...d }))
