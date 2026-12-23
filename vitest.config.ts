import { NativeVitest } from "@effect/ui-native/node"
import stylex from "@stylexjs/unplugin"
import { defineConfig } from "vitest/config"
import { exampleMeta } from "./www/examples.plugin.ts"
import { templatePieces } from "./www/templates.plugin.ts"

// Components call stylex.create and defineVars, which must be compiled: run the same StyleX plugin
// the apps build with. Native pieces that draw pictures load React Native's own Flow sources, which
// NativeVitest compiles.
export default defineConfig({
	plugins: [NativeVitest.plugin(), stylex.vite({ devMode: "full", useCSSLayers: true }), exampleMeta(), templatePieces()],
	// some tests run git or a whole page: the default 5 s fails them on a busy machine
	test: { include: ["test/**/*.test.ts"], testTimeout: 20_000 },
})
