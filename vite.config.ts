import {defineConfig} from 'vite'
import {copyFileSync, cpSync} from 'node:fs'

// Use relative URLs for GitHub Pages project paths and local previews.
export default defineConfig({
  base: './',
  plugins: [{
    name: 'home-screen-assets',
    closeBundle() {
      cpSync('icons', 'dist/icons', {recursive:true})
      copyFileSync('service-worker.js', 'dist/service-worker.js')
    },
    apply: 'build',
  }],
  build: {
    rollupOptions: {
      output: {
        // Scope, launch URL and icons are relative to the manifest's directory.
        assetFileNames: asset => asset.names.includes('manifest.webmanifest')
          ? 'manifest.webmanifest' : 'assets/[name]-[hash][extname]',
        manualChunks(id) {
          if (id.includes('/@firebase/firestore/')) return 'firestore'
          if (id.includes('/@firebase/auth/')) return 'auth'
          if (id.includes('/react-dom/')) return 'react-dom'
        }
      }
    }
  }
})
