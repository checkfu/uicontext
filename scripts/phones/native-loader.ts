import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"

// Lets Bun load the React Native sources a few kit views import (Image's asset registry): picks the
// phone's file variant and strips Flow types, as NativeVitest does for the tests.

const native = /[\\/]node_modules[\\/](?:react-native|@react-native[\\/][^\\/]+)[\\/](?!node_modules[\\/])/
const variants = [".ios.js", ".native.js"]
const pick = (base: string, suffixes: ReadonlyArray<string>) => suffixes.map((s) => base + s).find((file) => existsSync(file))
const removeTypes = createRequire(import.meta.url)("flow-remove-types") as (source: string, options: { all: boolean }) => { toString(): string }

const g = globalThis as Record<string, unknown>
g["__DEV__"] ??= false
g["nativeModuleProxy"] ??= {}
g["__turboModuleProxy"] ??= (name: string) => (name === "PlatformConstants" ? { getConstants: () => ({}) } : null)

// Bun's plugin API, typed here as the repository has no Bun types
interface Args { readonly path: string; readonly importer: string }
interface Build {
	onResolve: (options: { filter: RegExp }, resolve: (args: Args) => { path: string } | undefined) => void
	onLoad: (options: { filter: RegExp }, load: (args: Args) => { contents: string; loader: "js" }) => void
}
const bun = (globalThis as unknown as { readonly Bun: { plugin: (plugin: unknown) => void; resolveSync: (path: string, from: string) => string } }).Bun

bun.plugin({
	name: "react-native-sources",
	setup(build: Build) {
		build.onResolve({ filter: /.*/ }, (args) => {
			const fromNative = native.test(args.importer)
			if (fromNative && args.path.startsWith(".")) {
				const file = pick(resolve(dirname(args.importer), args.path), [...variants, ".js", "", "/index.js"])
				return file === undefined ? undefined : { path: file }
			}
			if (!fromNative && !/^(?:react-native|@react-native\/)/u.test(args.path)) return undefined
			const found = bun.resolveSync(args.path, dirname(args.importer))
			if (!native.test(found) || !found.endsWith(".js")) return { path: found }
			return { path: pick(found.slice(0, -3), variants) ?? found }
		})
		// the registry's entry is CommonJS the kit imports by name, which Bun can't see through a plugin
		build.onLoad({ filter: /[\\/]react-native[\\/]src[\\/]asset-registry\.js$/ }, () => ({
			contents: `import { AssetRegistry } from "./private/assets/AssetRegistry"\nexport const registerAsset = AssetRegistry.registerAsset\nexport const getAssetByID = AssetRegistry.getAssetByID\n`,
			loader: "js",
		}))
		build.onLoad({ filter: /[\\/]node_modules[\\/](?:react-native|@react-native[\\/][^\\/]+)[\\/].*\.js$/ }, (args) => ({
			contents: removeTypes(readFileSync(args.path, "utf8"), { all: true }).toString(),
			loader: "js",
		}))
	},
})
