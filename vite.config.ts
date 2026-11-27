import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

import { reticle } from "@reticlehq/vite-plugin";
export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 3000,
    strictPort: true,
    // Password changes persist here; authentication reads them without restarting sessions.
    // Database configuration changes still require an explicit server restart.
    watch: { ignored: ["**/.env", "**/.env.*.tmp"] },
  },
  resolve: { tsconfigPaths: true },
  plugins: [
    reticle({ inject: false }),
    tailwindcss(),
    tanstackStart({ srcDirectory: "src", server: { entry: "server" } }),
    viteReact(),
    nitro(),
  ],
});
