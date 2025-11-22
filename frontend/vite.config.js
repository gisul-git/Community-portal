import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  const apiPort = env.VITE_API_PORT || "8000";
  const proxyTarget =
    env.VITE_API_BASE_URL ||
    env.VITE_API_BASE ||
    env.VITE_BACKEND_URL ||
    `http://localhost:${apiPort}`;

  return {
    plugins: [react()],
    server: {
      host: env.VITE_DEV_SERVER_HOST || "0.0.0.0",
      port: Number(env.VITE_DEV_SERVER_PORT || 5173),
      proxy: {
        "/api": {
          target: proxyTarget,
          changeOrigin: true,
        },
      },
    },
    build: {
      // Optimize esbuild for better performance and compatibility
      target: "es2015",
      minify: "esbuild",
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: undefined,
        },
      },
    },
    optimizeDeps: {
      // Ensure esbuild handles dependencies correctly
      esbuildOptions: {
        target: "es2015",
      },
    },
  };
});
