import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// base './' keeps the build portable (Cloudflare Pages, GitHub Pages, any static host)
export default defineConfig({ base: './', plugins: [react()] });
