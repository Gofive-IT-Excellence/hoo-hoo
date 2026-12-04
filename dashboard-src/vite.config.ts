import { defineConfig } from 'vite';
export default defineConfig({base:'/dashboard/',esbuild:{jsx:'automatic'},build:{outDir:'../dashboard',emptyOutDir:true}});
