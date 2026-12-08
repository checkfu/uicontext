import { existsSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { catalog } from "../scripts/catalog.ts"
import { nativeOnly } from "../scripts/hosts.ts"
import { api } from "../www/src/generated/api.ts"
import { pieceOf, pieceSlugs } from "../www/src/pieces/all.ts"
import { kitPages } from "../www/src/pieces/Piece.ts"

// Every piece has one record, www/src/pieces/<slug>.ts, and its docs page renders from it. A piece
// missing a part it needs fails here, so a gap can't appear quietly as pieces are added.

const items = [
	...Object.entries(catalog).flatMap(([category, entries]) => Object.entries(entries).map(([slug, [, , ...sources]]) => ({ category, slug, sources }))),
	// a native-only piece with a page of its own
	...Object.entries(nativeOnly).flatMap(([slug, piece]) => (piece.page === undefined ? [] : [{ category: "Native only", slug, sources: [...piece.views] }])),
]
const pieces = items.filter((item) => !kitPages.has(item.slug))

const sourceText = (sources: ReadonlyArray<string>) =>
	sources.filter((path) => path.endsWith(".ts") && existsSync(new URL(`../${path}`, import.meta.url))).map((path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")).join("\n")

describe("pieces", () => {
	it("each have one record, named for their page", () => {
		const slugs = pieces.map((item) => item.slug)
		expect(slugs.filter((slug) => pieceOf(slug) === undefined)).toEqual([])
		expect(pieceSlugs.filter((slug) => !slugs.includes(slug))).toEqual([])
	})

	it("say what keyboard, screen reader and agent users meet", () => {
		expect(pieces.filter(({ slug }) => (pieceOf(slug)?.accessibility.length ?? 0) === 0).map(({ slug }) => slug)).toEqual([])
	})

	it("show their demo under the worst realistic data, or say why there's none to strain", () => {
		const missing = pieces.filter(({ slug }) => {
			const worst = pieceOf(slug)?.worstCase
			if (worst === "worst-case.ts") return !existsSync(new URL(`../www/src/examples/${slug}/worst-case.ts`, import.meta.url))
			return worst === undefined || worst.none.trim() === ""
		})
		expect(missing.map(({ slug }) => slug)).toEqual([])
		// and a worst-case file always shows behind the demo's switch
		const unlisted = pieces.filter(({ slug }) => existsSync(new URL(`../www/src/examples/${slug}/worst-case.ts`, import.meta.url)) && pieceOf(slug)?.worstCase !== "worst-case.ts")
		expect(unlisted.map(({ slug }) => slug)).toEqual([])
	})

	it("list what agents may do wherever the source declares a contract", () => {
		const declares = pieces.filter(({ sources }) => /\bAgent\.contract\(\{/u.test(sourceText(sources)))
		const unlisted = declares.filter(({ slug }) => !(api[slug]?.entries ?? []).some((entry) => entry.agent.length > 0))
		expect(unlisted.map(({ slug }) => slug)).toEqual([])
	})
})
