import { execFileSync } from "node:child_process"
import { describe, expect, it } from "vitest"

// The repository ships product only. Rules for contributors live in the typecheck, lint and tests,
// where they are enforced, not in prose an agent or person may skip. README.md is the one page of
// prose: how to install, develop and deploy. AGENTS.md is the one agent file: the few facts no
// check can report, loaded by every coding agent.
const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n").filter(Boolean)

describe("repository text", () => {
	it("keeps README.md and AGENTS.md as the only markdown pages", () => {
		// the page an app installs beside the kit is a file the registry ships, not a page of this repository
		const shipped = "registry/app-setup/README.md"
		expect(tracked.filter((file) => file !== shipped && /\.(md|mdx|mdc)$/i.test(file))).toEqual(["AGENTS.md", "README.md"])
	})

	it("ships no agent instruction file other than the root AGENTS.md", () => {
		const instructions = /(^|\/)(AGENTS|CLAUDE|GEMINI)(\.\w+)?$|(^|\/)\.(cursor|claude|windsurf)\/|(^|\/)\.cursorrules$|copilot-instructions/
		expect(tracked.filter((file) => instructions.test(file))).toEqual(["AGENTS.md"])
	})

	it("names no real company or product in sample data, examples or copy", () => {
		// made-up hosts and names instead: code.example, design.example, acme.test. The site's own repository
		// link is the one real code host, and generated files only echo the source.
		const names = "(github\\.com|gitlab\\.com|bitbucket\\.org|figma\\.com|slack\\.com|notion\\.so|gmail|openrouter|anthropic|openai|atlassian|dropbox|salesforce|hubspot|zendesk)"
		const allowed = ["www/src/pages.ts", "www/src/components.ts", "test/repo-text.test.ts"]
		let found = ""
		try {
			found = execFileSync("git", ["grep", "-n", "-I", "-i", "-E", names, "--", "src", "www/src", "test", "scripts", ":!**/generated/**", ...allowed.map((f) => `:!${f}`)], { encoding: "utf8" })
		} catch {
			// git grep exits 1 when nothing matches
		}
		const offenders = found.split("\n").filter(Boolean).map((line) => line.slice(0, 120))
		expect(offenders).toEqual([])
	})
})
