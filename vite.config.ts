import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

/**
 * ONNX Runtime Web loads its Emscripten glue .mjs with a runtime dynamic
 * import from wasmPaths. Vite's dev server otherwise tries to transform a file
 * in public/ as source and rejects it. Serve just that glue file raw; the
 * .wasm binary is already handled as an ordinary static asset.
 */
function ortGlueDevServer(): Plugin {
  return {
    name: "selfishgenes-ort-glue-dev-server",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split("?")[0];
        if (pathname === "/ort/ort-wasm-simd-threaded.mjs") {
          response.statusCode = 200;
          response.setHeader("Content-Type", "text/javascript; charset=utf-8");
          response.setHeader("Cache-Control", "no-cache");
          response.end(
            readFileSync(resolve(process.cwd(), "public/ort/ort-wasm-simd-threaded.mjs")),
          );
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), ortGlueDevServer()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // Worker threads also work in confined environments that disallow spawning
    // extra child processes.
    pool: "threads",
  },
});
