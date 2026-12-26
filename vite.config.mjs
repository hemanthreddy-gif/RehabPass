import { defineConfig } from "vite";
const origin = process.env.REHABPASS_PUBLIC_ORIGIN || (process.env.VERCEL === "1" ? "https://rehabpass.vercel.app" : "https://127.0.0.1:47231");
if (new URL(origin).origin !== origin || !origin.startsWith("https://"))
  throw Error("Set a canonical HTTPS origin for RehabPass");
export default defineConfig({
  define: { __REHABPASS_ORIGIN__: JSON.stringify(origin) },
  plugins: [{
    name: "release-origin",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "release-origin.txt", source: origin });
    },
  }],
  build: {
    sourcemap: false,
    rollupOptions: { input: { app: "index.html", viewer: "viewer.html" } },
  },
});
