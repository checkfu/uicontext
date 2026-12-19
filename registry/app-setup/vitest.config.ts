import { defineConfig, mergeConfig } from "vitest/config"
import vite from "./vite.config.ts"

// Tests run in Node: the kit's own, which scripts/uicontext-tests.ts brings into test/, and yours
// beside them. A piece calls stylex.create and defineVars, which must be compiled as the app builds
// them, so this runs with the app's Vite config and its StyleX plugin.
export default mergeConfig(vite, defineConfig({ test: { include: ["test/**/*.test.ts"] } }))
