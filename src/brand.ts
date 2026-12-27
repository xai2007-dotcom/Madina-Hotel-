/**
 * Everything that names this restaurant. A new restaurant starts here, then src/lib/menu.ts, the colours at the
 * top of src/styles.css, the images in public/ and the seed migration. See BLUEPRINT.md.
 */
export const brand = {
  /** Prefix for data kept on the phone. Must differ for every app on the same web address. */
  id: 'madina-hotel',
  name: 'Madina Hotel',
  shortName: 'Madina',
  /** The name in the local script, and its language code. */
  localName: 'मदिना हॉटेल',
  localLang: 'mr',
  area: 'Vasai West',
  address: 'Shop No. 1, 2 & 3, Kumud Apartment, Near Jama Masjid, Din Dayal Nagar, Vasai West, Palghar - 401202, Maharashtra',
  /** Swiggy and Zomato orders typed in by a waiter. Needs the online_orders migration. */
  onlineOrders: false,
  /** Browser bar and splash screen. Same as --deep in styles.css. */
  themeColor: '#073b32',
}
