import { build } from "esbuild";

const common = {
  bundle: true,
  platform: "node",
  target: "node24",
  format: "cjs",
  external: ["electron"],
  logLevel: "info",
  sourcemap: false,
};

await build({ ...common, entryPoints: ["src/main/main.ts"], outfile: "dist-electron/main.cjs" });
await build({ ...common, entryPoints: ["src/main/preload.ts"], outfile: "dist-electron/preload.cjs" });
