import { fileURLToPath } from "node:url"
import type { Plugin } from "vite"

// What the docs' live native preview (src/phone/live.ts) needs to load in a page: the native kit's
// development hooks swapped for the quiet ones a release build uses, and React Native's registry of
// bundled pictures for an empty one. Aliases, so the dev server's prebundling follows them too. The
// site and its browser tests both load the preview.

const devOff = fileURLToPath(new URL("../node_modules/@effect/ui-native/dist/internal/devOff.js", import.meta.url))
const assets = fileURLToPath(new URL("./src/phone/asset-registry.ts", import.meta.url))

export const nativePreview = (): Plugin => ({
	name: "uicontext-native-preview",
	config: () => ({
		resolve: {
			alias: [
				{ find: /^#dev$/u, replacement: devOff },
				{ find: /^react-native\/asset-registry$/u, replacement: assets },
			],
		},
	}),
})
