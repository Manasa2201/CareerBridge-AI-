import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'


// Vite is the development server (npm run dev). It has two plugins:
//  react() understands JSX, and tailwindcss() turns class names into real CSS.

// @import "tailwindcss" switches on Tailwind. scroll-behavior: 
// smooth is why clicking "Features" glides down the page instead of jumpin

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
})