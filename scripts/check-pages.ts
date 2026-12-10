// The pages each browser check loads, so the check and the quality report (scripts/quality.ts) agree
// on what was checked.

import { existsSync, statSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { BrowserContext } from "playwright"

/** Every component page and every block and template preview: the accessibility check's pages. */
export const a11yPages = (paths: ReadonlyArray<string>): ReadonlyArray<string> =>
	paths.filter((path) => /^\/docs\/components\/[^/]+$|^\/blocks\/[^/]+\/preview$/u.test(path))

/** This CI job's share of a list, for SHARD=2/3: every third item from the second. The whole list without it. */
/** The origin a check gives the built site when no server runs. */
export const distOrigin = "http://localhost:4173"

const dist = fileURLToPath(new URL("../www/dist", import.meta.url))

/** Whether the site has been built. */
export const distBuilt = () => existsSync(dist)

/**
 * The browser reads the built site straight from www/dist, as the host serves it: `/x` from x.html,
 * x/index.html or x. No local server: Bun's node:http one crashed with "write after end" when a page
 * closed with requests still in flight, and lost the responses in flight with it.
 */
export const serveDist = (context: BrowserContext) =>
	context.route((url) => url.origin === distOrigin, (route) => {
		const file = join(dist, decodeURIComponent(new URL(route.request().url()).pathname))
		const found = [`${file}.html`, join(file, "index.html"), file].find((candidate) => candidate.startsWith(dist) && existsSync(candidate) && statSync(candidate).isFile())
		return found === undefined ? route.fulfill({ status: 404 }) : route.fulfill({ path: found })
	})

export const shard = <T>(items: ReadonlyArray<T>): ReadonlyArray<T> => {
	const match = /^(\d+)\/(\d+)$/u.exec(process.env["SHARD"] ?? "1/1")
	if (match === null) throw new Error(`SHARD is ${process.env["SHARD"]}; write it as 2/3.`)
	const [index, count] = [Number(match[1]), Number(match[2])]
	if (index < 1 || index > count) throw new Error(`SHARD ${index}/${count} is out of range.`)
	return items.filter((_, i) => i % count === index - 1)
}
