import { describe, expect, it } from "vitest"
import { environmentEntries, environmentLabel, environmentPicked } from "../src/EnvironmentPicker.core.ts"
import type { Device, Environment } from "../src/domain/Environment.ts"
import { environmentPickerLabels } from "../src/locale/en/environmentPicker.ts"

// The Environment Picker lists where a session can run, says why one can't, and never picks it.

const devices: ReadonlyArray<Device> = [{ id: "mini", name: "Desk mini", online: true }, { id: "laptop", name: "Laptop", online: false }]
const environments: ReadonlyArray<Environment> = [
	{ id: "web", name: "acme/web", repo: "acme/web", location: "cloud" },
	{ id: "api", name: "API with data", repo: "acme/api", location: "device", device: "mini" },
	{ id: "docs", name: "acme/docs", repo: "acme/docs", location: "cloud", state: "setting_up" },
	{ id: "app", name: "acme/app", repo: "acme/app", location: "device", device: "laptop" },
]
const say = (key: keyof typeof environmentPickerLabels, vars?: Readonly<Record<string, string>>): string =>
	Object.entries(vars ?? {}).reduce<string>((text, [k, v]) => text.replace(`{${k}}`, v), environmentPickerLabels[key])

describe("environment picker", () => {
	it("names the environment, or says there's none", () => {
		expect(environmentLabel(environments, "api", say)).toBe("API with data")
		expect(environmentLabel(environments, null, say)).toBe("No environment")
		expect(environmentLabel(environments, "gone", say)).toBe("No environment")
	})

	it("says each one's repository, where it runs and why it can't start", () => {
		const entries = environmentEntries({ environments, devices, value: "web", allowNone: true, canCreate: true }, say)
		const radio = entries[0]
		expect(radio?._tag).toBe("Radio")
		const options = radio?._tag === "Radio" ? radio.options : []
		expect(options.map((o) => [o.value, o.description ?? "", o.disabled === true])).toEqual([
			["none", "Talk only: no code, nothing runs", false],
			["web", "Cloud", false],
			["api", "acme/api · On Desk mini", false],
			["docs", "Cloud · Setting up", true],
			["app", "On Laptop · Device offline", true],
		])
		expect(entries.at(-1)).toEqual({ _tag: "Item", value: "new", label: "New environment…" })
		expect(environmentEntries({ environments, value: null }, say)).toHaveLength(1)
	})

	it("picks one that can start, or none; never one that can't", () => {
		expect(environmentPicked({ environments, devices }, "api")).toBe("api")
		expect(environmentPicked({ environments, devices }, "none")).toBeNull()
		expect(environmentPicked({ environments, devices }, "docs")).toBeUndefined()
		expect(environmentPicked({ environments, devices }, "app")).toBeUndefined()
	})
})
