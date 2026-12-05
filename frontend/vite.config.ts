import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

// Tesseract requests both dictionaries by language code from the same directory.
const dictionaries = ['chi_sim', 'eng'].map((language) => ({
  url: '/ocr/' + language + '.traineddata.gz',
  file: './node_modules/@tesseract.js-data/' + language + '/4.0.0_best_int/' + language + '.traineddata.gz',
}))

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-ocr-dictionaries',
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          const dict = dictionaries.find((d) => d.url === request.url?.split('?')[0])
          if (dict) request.url = dict.file.slice(1)
          next()
        })
      },
      generateBundle() {
        for (const dict of dictionaries) {
          this.emitFile({
            type: 'asset',
            fileName: dict.url.slice(1),
            source: readFileSync(new URL(dict.file, import.meta.url)),
          })
        }
      },
    },
  ],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
