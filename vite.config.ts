import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { brand } from './src/brand.ts'

/** Puts the restaurant's name into the page head and writes the install manifest. */
const branding: Plugin = {
  name: 'branding',
  transformIndexHtml: (html) =>
    html.replaceAll('{{name}}', brand.name).replaceAll('{{area}}', brand.area).replaceAll('{{themeColor}}', brand.themeColor),
  generateBundle() {
    const icon = (file: string, size: number, purpose?: string) => ({ src: `./${file}`, sizes: `${size}x${size}`, type: 'image/png', purpose })
    const manifest = {
      id: './',
      name: brand.name,
      short_name: brand.shortName,
      description: `Orders, kitchen and bills for ${brand.name}, ${brand.area}.`,
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: brand.themeColor,
      theme_color: brand.themeColor,
      icons: [icon('icon-192.png', 192), icon('icon-512.png', 512), icon('icon-maskable.png', 512, 'maskable')],
    }
    this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify(manifest, null, 2) })
  },
}

// Relative base, so the build works on any host or sub-folder.
export default defineConfig({ base: './', plugins: [react(), branding] })
