import { existsSync, readdirSync, readFileSync } from "node:fs"
import { expect, it } from "vitest"

// scripts/phones.ts draws each template's native app, and the Native tab runs it
// (www/src/phone/live.ts), from its entry's imports: the app from ./App.ts and the routes from
// ../routes.ts. A template whose entry says otherwise would lose its Native tab without a word,
// so each entry keeps the shape.

it("every native template entry names its app and routes as the drawings read them", () => {
	const entries = readdirSync("src/templates").map((dir) => `src/templates/${dir}/native/main.ts`).filter((file) => existsSync(file))
	expect(entries.length).toBeGreaterThan(0)
	for (const file of entries) {
		const source = readFileSync(file, "utf8")
		expect(source, file).toMatch(/import \{ \w+ \} from "\.\/App\.ts"/u)
		expect(source, file).toMatch(/import \{ \w+ \} from "\.\.\/routes\.ts"/u)
	}
})
