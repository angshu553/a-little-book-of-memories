import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/a-little-book-of-memories/",
  plugins: [react()],
});
