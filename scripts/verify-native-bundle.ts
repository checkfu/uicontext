import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { entryOf, makeNativeApp, run } from "./native-app.ts"

// Whether the native apps still bundle: the starter and every template's native app, as a release
// bundle for iOS and for Android. One entry imports them all, so one bundle covers each platform.
// No device: it catches a broken import or a package Metro can't take, not how a screen looks.

const work = await realpath(await mkdtemp(join(tmpdir(), "uicontext-native-")))
try {
	const { app, templates } = await makeNativeApp(work)
	const setup = await readFile(join(app, "index.js"), "utf8")
	await writeFile(join(app, "index.js"), [setup, ...templates.map((name) => `import "./${entryOf(name)}"`), ""].join("\n"))
	for (const platform of ["ios", "android"]) {
		run(app, "npx", ["expo", "export", "--platform", platform, "--output-dir", `dist-${platform}`])
	}
	console.log(`Bundled the starter and ${templates.length} templates (${templates.join(", ")}) for iOS and Android`)
} finally {
	await rm(work, { recursive: true, force: true })
}
