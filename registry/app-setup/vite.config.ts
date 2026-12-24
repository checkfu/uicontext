import { DevToolsVite } from "@effect/ui-devtools/node"
import stylex from "@stylexjs/unplugin"
import { defineConfig } from "vite"

// StyleX compiles every `stylex.create`, in the app and in the UiContext source under src/ui, to
// atomic CSS at build time. `useCSSLayers` puts those rules in layers above the reset in base.css,
// and empty lightningcss targets keep `light-dark()` as written, so tokens follow the nearest
// `color-scheme`.
//
// The Effect UI DevTools run under `vite dev` only: an overlay with every message and what it changed,
// edits that keep a component's state, and an MCP server agents read the app through.
export default defineConfig({
	// Serve optimized modules while Vite is still discovering the rest of the app graph.
	optimizeDeps: { holdUntilCrawlEnd: false },
	plugins: [stylex.vite({ devMode: "full", useCSSLayers: true, lightningcssOptions: { targets: {} } }), DevToolsVite.plugin()],
})
