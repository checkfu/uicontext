import { Effect, Layer, Option } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { hydrationState, launchFromLink, launchWithFixture, SampleLatency, sampleFixture } from "../src/templates/shared/sample.ts"
import { emptySeed, worstSeed } from "../src/templates/bot-console/services/worst.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { Design } from "../src/templates/design-tool/services/Design.ts"
import { hugeFile } from "../src/templates/design-tool/services/huge.ts"
import { Boards } from "../src/templates/whiteboard/services/Boards.ts"

// The development server renders the plain sample: a page asked for a fixture loads its own data
// instead of hydrating that. `?fixture=` also picks the edge cases, an empty start, and slow services.

afterEach(() => vi.unstubAllGlobals())

describe("sample fixtures", () => {
	it("drops the server's state for a fixture in development, and keeps it otherwise", () => {
		const state = '{"queries":{"x":1}}'
		expect(hydrationState(state, "?fixture=huge", true)).toBe("{}")
		expect(hydrationState(state, "?m=fh-100&fixture=worst", true)).toBe("{}")
		expect(hydrationState(state, "?m=fh-100", true)).toBe(state)
		expect(hydrationState(state, "?fixture=huge", false)).toBe(state)
	})

	// a reference's default is read once, as a page reads its URL once: this reads it first
	it("answers slowly with ?fixture=slow", () => {
		vi.stubGlobal("location", { search: "?fixture=slow" })
		expect(Effect.runSync(Effect.service(SampleLatency))).toBe(2_500)
	})

	// a phone has no URL: the capture app passes the fixture from its launch settings
	it("starts from the fixture a device was launched with", () => {
		expect(sampleFixture()).toBeUndefined()
		launchWithFixture("huge")
		expect(sampleFixture()).toBe("huge")
		launchWithFixture(null)
		expect(sampleFixture()).toBeUndefined()
	})

	// React Native's URLSearchParams throws on get(): the capture app's link is read without it
	it("opens a template from a link, with the fixture it names", () => {
		vi.stubGlobal("URLSearchParams", class { get(): never { throw new Error("URLSearchParams.get is not implemented") } })
		expect(launchFromLink("uicapture://team-chat?fixture=huge")).toBe("team-chat")
		expect(sampleFixture()).toBe("huge")
		expect(launchFromLink("issue-tracker?fixture=")).toBe("issue-tracker")
		expect(sampleFixture()).toBeUndefined()
		expect(launchFromLink("uicapture://email/mail#top")).toBe("email")
	})

	it("bots: the edge cases have long, emoji and right-to-left names; the empty team is the primary bot alone", () => {
		const now = Date.parse("2026-11-30T14:00:00.000Z")
		const names = worstSeed(now).bots.map((b) => b.name)
		expect(names).toContain("رين")
		expect(names.some((n) => n.includes("👩‍👩‍👧‍👦"))).toBe(true)
		expect(Math.max(...names.map((n) => n.length))).toBeGreaterThan(40)
		const empty = emptySeed(now)
		expect(empty.bots.map((b) => b.primary)).toEqual([true])
		expect(Object.values(empty.sessions).flatMap((s) => s.entries)).toEqual([])
		expect([empty.routines, empty.reports, empty.activity, empty.memory[empty.bots[0]!.id]]).toEqual([[], [], [], []])
	})

	it("workflows: the edge cases' titles, and nothing built in the empty start", async () => {
		const list = (search: string) => {
			vi.stubGlobal("location", { search })
			return Effect.runPromise(Effect.scoped(Effect.flatMap(Workflows, (w) => w.list).pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0)))), Effect.provideService(SampleLatency, 0))))
		}
		const worst = await list("?fixture=worst")
		expect(worst.map((w) => w.title)).toContain("طلبات الجملة إلى جدول البيانات")
		expect(await list("?fixture=empty")).toEqual([])
	})
	it("design files: the edge cases (also ?fixture=edge) have long, emoji and right-to-left names; the empty start has no files", async () => {
		const library = (search: string) => {
			vi.stubGlobal("location", { search })
			return Effect.runPromise(Effect.flatMap(Design, (d) => d.library()).pipe(Effect.provide(Design.sample), Effect.provideService(SampleLatency, 0)))
		}
		for (const search of ["?fixture=worst", "?fixture=edge"]) {
			const worst = await library(search)
			expect(worst.files.map((f) => f.name)).toContain("تطبيق العادات — الشاشة الرئيسية والإعدادات")
			expect(worst.files.find((f) => f.id === "w-long")?.pages).toBe(24)
			expect(worst.folders.some((f) => f.name.length > 100)).toBe(true)
		}
		expect(await library("?fixture=empty")).toEqual({ files: [], folders: [] })
	})

	it("whiteboard: ?fixture=edge adds a board of every hard case, listed first; the plain sample has none", async () => {
		const open = (search: string) => {
			vi.stubGlobal("location", { search })
			return Effect.runPromise(Effect.flatMap(Boards, (b) => Effect.all({ library: b.library, edge: Effect.option(b.board("edge")) })).pipe(Effect.provide(Boards.sample), Effect.provideService(SampleLatency, 0)))
		}
		for (const search of ["?fixture=worst", "?fixture=edge"]) {
			const { library, edge } = await open(search)
			expect(library.files[0]?.name.length).toBeGreaterThan(100)
			expect(library.folders.some((f) => f.name.length > 100)).toBe(true)
			const board = Option.getOrThrow(edge)
			const texts = board.shapes.flatMap((s) => (s.text === undefined ? [] : [s.text]))
			expect(texts).toContain("")
			expect(texts.some((t) => t.includes("👨‍👩‍👧‍👦"))).toBe(true)
			expect(texts.some((t) => /[\u0590-\u05FF]/.test(t)) && texts.some((t) => /[\u0600-\u06FF]/.test(t))).toBe(true)
			expect(Math.max(...texts.map((t) => t.length))).toBeGreaterThan(2_000)
			expect(board.shapes.length).toBeGreaterThan(200)
			expect(Math.max(...board.threads.map((t) => t.comments.length))).toBeGreaterThanOrEqual(40)
			expect(board.members.length).toBeGreaterThan(10)
		}
		const plain = await open("")
		expect(plain.library.files.map((f) => f.id)).not.toContain("edge")
		expect(Option.isNone(plain.edge)).toBe(true)
	})

	it("design files: the huge file's rows of screens sit as far apart as its columns, with room for the names above", () => {
		const frames = hugeFile.pages[0]!.shapes.filter((s) => s.kind === "frame")
		const first = frames[0]!, beside = frames[1]!, below = frames[8]!
		const across = beside.x - (first.x + first.w)
		const down = below.y - (first.y + first.h)
		// a frame's name is drawn about 20 above it
		expect(down).toBeGreaterThanOrEqual(across + 40)
	})
})
