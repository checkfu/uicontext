import { describe, expect, it } from "vitest"
import { type Block, paragraph } from "../../src/Blocks.ts"
import { issueKeysOf, issueOfHref, linkIssueRefs, mentionOptionsOf } from "../../src/templates/issue-tracker/rich-text.ts"
import { issueHref } from "../../src/templates/issue-tracker/routes.ts"

// Rich text in the tracker: one editor for descriptions, new issues and documents, which links an
// issue's key as it's typed and offers people and issues to @-mention.

const line = (text: string, more: Partial<Block> = {}): Block => ({ ...paragraph("b1"), content: [{ text }], ...more })

describe("issue tracker: rich text", () => {
	it("links a key once it's finished, keeping the text as typed", () => {
		const [typing] = linkIssueRefs([line("see WEB-12")], ["WEB"])
		expect(typing!.content).toEqual([{ text: "see WEB-12" }])
		const [done] = linkIssueRefs([line("see WEB-12, then PLT-3.")], ["WEB", "PLT"])
		expect(done!.content).toEqual([
			{ text: "see " },
			{ text: "WEB-12", href: issueHref("WEB-12") },
			{ text: ", then " },
			{ text: "PLT-3", href: issueHref("PLT-3") },
			{ text: "." },
		])
		expect(linkIssueRefs([line("see WEB-12")], ["WEB"], true)[0]!.content[1]).toEqual({ text: "WEB-12", href: issueHref("WEB-12") })
	})

	it("leaves code, other teams' keys and longer words alone, and keeps an unchanged block as it was", () => {
		const code = line("WEB-12 ", { type: "code" })
		const plain = line("XWEB-12 and ABC-4 ")
		const out = linkIssueRefs([code, plain], ["WEB"])
		expect(out[0]).toBe(code)
		expect(out[1]).toBe(plain)
	})

	it("drops a link whose text no longer names its issue", () => {
		const edited = { ...paragraph("b1"), content: [{ text: "WEB-1", href: issueHref("WEB-12") }] }
		expect(linkIssueRefs([edited], ["WEB"])[0]!.content).toEqual([{ text: "WEB-1" }])
		expect(issueOfHref(issueHref("WEB-12"))).toBe("WEB-12")
		expect(issueOfHref("https://example.com")).toBeNull()
	})

	it("offers people and issues to @, and knows every team's key", () => {
		const options = mentionOptionsOf([{ id: "ada", name: "Ada" }], [{ id: "WEB-12", title: "Undo" }])
		expect(options.map((o) => [o.kind, o.label])).toEqual([["person", "Ada"], ["issue", "WEB-12"]])
		expect(issueKeysOf([{ id: "OPS-4" }])).toEqual(expect.arrayContaining(["WEB", "OPS"]))
	})
})
