import { build, preview } from "vite";

// The game has a production fallback if the URL is empty. Always supply an explicit loopback origin.
process.env.VITE_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.VITE_SUPABASE_ANON_KEY = process.env.QA_ONLINE === "1"
  ? process.env.QA_LOCAL_ANON_KEY ?? ""
  : "YOUR_OFFLINE_QA_KEY";
if (!process.env.VITE_SUPABASE_ANON_KEY) throw new Error("Set QA_LOCAL_ANON_KEY for disposable local Supabase.");
const buildOptions = { outDir: "dist-qa", emptyOutDir: true };
await build({ mode: "qa", build: buildOptions });
await preview({ mode: "qa", build: buildOptions, preview: { host: "127.0.0.1", port: 4175, strictPort: true } });
