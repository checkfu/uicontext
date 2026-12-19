import { execFileSync } from "node:child_process"
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { itemUrl } from "./catalog.ts"
import packageJson from "../package.json" with { type: "json" }

// The site serves the built items, and the site deploys only after every check passes. So an item
// installed from it names its dependencies on the site too, and the whole install comes from one
// verified build. commit.txt says which commit that build is, for the lock.

type Item = { registryDependencies?: Array<string> }

const out = "www/public/r"
const onSite = (item: Item) => {
	item.registryDependencies &&= item.registryDependencies.map((address) => itemUrl(address.slice(address.lastIndexOf("/") + 1).replace(/\.json$/u, "")))
}

for (const file of readdirSync(out)) {
	if (!file.endsWith(".json")) continue
	const path = join(out, file)
	const json = JSON.parse(readFileSync(path, "utf8")) as Item & { items?: Array<Item> }
	onSite(json)
	json.items?.forEach(onSite)
	writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`)
}
const commit = process.env["GITHUB_SHA"] ?? execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim()
writeFileSync(join(out, "commit.txt"), `${commit}\n`)
// version.txt names the release this build belongs to, as the package.json says it: a lock recorded
// by a tag's name (`v0.0.1`) and this say the same thing
writeFileSync(join(out, "version.txt"), `${packageJson.version}\n`)
