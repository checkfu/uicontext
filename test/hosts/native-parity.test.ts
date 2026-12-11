import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
// every core imports these: loaded with the file, the first case doesn't pay for them in its own time
import "effect"
import "effect/ui"
import { catalog } from "../../scripts/catalog.ts"
import { blocks } from "../../scripts/blocks.ts"
import { blockNative, multiHost, nativeOnly, nativeShared, webOnly } from "../../scripts/hosts.ts"

// Native views stay in step with the browser's. Every file in src/native is a piece's view the
// manifest (scripts/hosts.ts) names, or the theme they share; a piece is native, web-only or still to
// come, never two of those; and a native view of a stateful piece uses every prop its core takes,
// or says why it skips one, so a prop added to a core can't go unnoticed on a phone.

const root = join(import.meta.dirname, "../..")
const catalogNames = new Set(Object.values(catalog).flatMap((group) => Object.keys(group)))
const nativeFiles = readdirSync(join(root, "src/native"), { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts")).map((file) => `src/native/${file}`).sort()
const nativeViews = Object.entries(multiHost).flatMap(([name, piece]) => (piece.views.native ?? []).map((file) => [name, file] as const))

const BROWSER = [/^effect\/ui\/html/u, /^effect\/ui\/kit/u, /^@stylexjs\//u, /^@opentui\//u, /^@effect\/ui-opentui/u]
const importsOf = (source: string) => [...source.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/gu)].map((m) => m[1]!)

describe("native parity", () => {
	it("names every native file in the manifest", () => {
		const named = new Set([...nativeViews.map(([, file]) => file), ...Object.values(nativeOnly).flatMap((piece) => piece.views), ...Object.values(blockNative).flatMap((block) => block.views), ...nativeShared, "src/native/Starter.ts"])
		expect(nativeFiles.filter((file) => !named.has(file))).toEqual([])
	})

	it("keys native pieces and web-only pieces by catalog name, never both", () => {
		expect(nativeViews.map(([name]) => name).filter((name) => !catalogNames.has(name))).toEqual([])
		expect(Object.keys(webOnly).filter((name) => !catalogNames.has(name))).toEqual([])
		expect(nativeViews.map(([name]) => name).filter((name) => name in webOnly)).toEqual([])
		// a piece only a phone has takes a name no browser piece uses
		expect(Object.keys(nativeOnly).filter((name) => catalogNames.has(name) || name in multiHost)).toEqual([])
		// a block's phone counterpart is keyed by the block, and by nothing a piece uses
		expect(Object.keys(blockNative).filter((name) => !(name in blocks) || catalogNames.has(name) || name in nativeOnly)).toEqual([])
	})

	it("checks that each stateless native piece takes its web piece's options", () => {
		// a piece with no core takes the browser one's options, less what only a browser has: a
		// `parity<Accepts<...>>` line in these tests holds one of its exports to that
		const tests = readdirSync(join(root, "test/hosts")).filter((f) => f.endsWith(".test.ts")).map((f) => readFileSync(join(root, "test/hosts", f), "utf8")).join("\n")
		const checked = new Set(tests.split("\n").filter((line) => line.startsWith("parity<Accepts<")).flatMap((line) => line.match(/\b[A-Z]\w*/gu) ?? []))
		// a phone's shell is the screen's regions, laid out by the device; the browser's is a component
		// that keeps widths and keyboard shortcuts, so the two take different options. Themes have no
		// web piece: `createAppTheme` takes the same `ThemeOptions` (test/shared-theme.test.ts)
		const differ = new Set(["app-shell", "themes"])
		const unchecked = Object.entries(multiHost)
			.filter(([name, piece]) => piece.core === undefined && piece.views.native !== undefined && !differ.has(name))
			.filter(([, piece]) => {
				const options = piece.views.native!.flatMap((file) => [...readFileSync(join(root, file), "utf8").matchAll(/^export (?:interface|type|const) (\w+)\b/gmu)].map((m) => m[1]!))
				return !options.some((name) => checked.has(name))
			})
			.map(([name]) => name)
		expect(unchecked).toEqual([])
	})

	it("keeps native views off the browser and the terminal", () => {
		for (const file of nativeFiles) {
			const reached = importsOf(readFileSync(join(root, file), "utf8")).filter((s) => BROWSER.some((host) => host.test(s)))
			expect(reached, file).toEqual([])
		}
	})

	it.each(Object.entries(multiHost).filter(([, piece]) => piece.core !== undefined && piece.props !== undefined && piece.views.native !== undefined))(
		"%s: the native view uses every prop of its core, or says why not",
		async (_name, piece) => {
			const core = (await import(join(root, piece.core!))) as Record<string, { readonly fields?: Record<string, unknown> }>
			const keys = Object.keys(core[piece.props!]?.fields ?? {})
			expect(keys.length).toBeGreaterThan(0)
			const source = piece.views.native!.map((file) => readFileSync(join(root, file), "utf8")).join("\n")
			const skips = piece.skips?.native ?? {}
			// a prop counts as used when the view reads it, or hands the props to a core helper that does
			const used = (key: string) => new RegExp(`props\\.${key}\\b`, "u").test(source)
			const helpers: Readonly<Record<string, RegExp>> = {
				tools: /\bcan(?:Read|Done)\(props\)/u,
				records: /\b(?:shownRecords\(|(?:layoutOf|rowsOf)\(props\b)/u,
				links: /\bshownLinks\(props\b/u,
				cardFields: /\bshownFields\(props\)/u,
				// which decisions show: the core's list reads it
				noDuplicate: /\btriageActions\(props\)/u,
				// the cores' rules read the range and the step
				min: /\b(?:rulesOf|slotsOf|problemOf|boundsOf)\(props\b/u,
				max: /\b(?:rulesOf|slotsOf|problemOf|boundsOf)\(props\b/u,
				unavailable: /\b(?:rulesOf\(props|dateProblem\(\w+, props)\b/u,
				// the period's presets are the core's
				presets: /\bpresetsOf\(props\)/u,
				// the New menu's Start from choices are the core's
				startFrom: /\bcreateEntries\(props\b/u,
				step: /\bslotsOf\(props\b/u,
				// the feed's page size is the core's
				shown: /\b(?:pageSize|newestWindow)\(props\b/u,
				// the board's columns and moves come from its core
				hiddenColumns: /\blayoutOf\([^)]*props\)/u,
				showEmptyGroup: /\blayoutOf\([^)]*props\)/u,
				reorderable: /\bplanMove\(/u,
				// what the reader may do is the comments core's rule
				can: /\b(?:may|canReact|canReply|canSave|showsRestore|showsFork|canEdit|acceptable|can)\(props\b/u,
				// who has read up to a message is the channel core's rule
				readers: /\breadersAt\(props\b/u,
				// who may be removed is the core's rule
				removable: /\bremoveProblem\(props\b/u,
				// the composer's typeahead reads what "@", "#", ":" and "/" offer
				mentionables: /\btypeahead\(model, props\)/u,
				// each attached file's upload is the composer core's rule
				uploads: /\bfileUpload\(file, props\)/u,
				paths: /\btypeahead\(model, props\)/u,
				commands: /\b(?:typeahead\(model, props\)|fieldMenuItems\(props\b)/u,
				// the editor's block menu offers the kinds the app allows
				blockTypes: /\bfieldMenuItems\(props\b/u,
				// a record chart's settings, made safe for its properties, are the core's
				config: /\bconfigOf\(props\)/u,
				// a library card's quiet line says what's happening to it: the core's
				// a ring's line, buttons and whether it waits are the call core's
				video: /\bringActions\(props\)/u,
				status: /\b(?:ringLine|ringActions|isWaiting)\(props\b/u,
				reason: /\bringLine\(props\b/u,
				// a sample email's lines and labelled values are its core's
				subject: /\b(?:linesOf|labelledOf|selectedOf)\(props\b/u,
				body: /\b(?:linesOf|labelledOf|selectedOf)\(props\b/u,
				marked: /\blabelledOf\(props\b/u,
				copying: /\bcardMeta\([^)]*props\)/u,
				opening: /\bcardMeta\([^)]*props\)/u,
				// whether a connector catalog searches, with its default
				searchable: /\bsearchableOf\(props\)/u,
				// a run policy's turning-off choices, with their defaults
				pauseChoices: /\bpauseChoicesOf\(props\)/u,
				// a trigger address can be replaced only when there is one
				rotatable: /\bcanRotate\(props\)/u,
				channels: /\b(?:typeahead\(model, props\)|shownChannels\(props\b)/u,
				emoji: /\btypeahead\(model, props\)/u,
				// Stop shows while the agent runs
				running: /\bshowsStop\(model, props\)/u,
				// a record's detail lists its fields, and says which can change, through its core's rules
				fields: /\b(?:panelOf|propertyOf|lockedReason|layoutOf)\(props\b/u,
				// a record list lays out its rows from the view and the columns
				view: /\b(?:layoutOf|rowsOf|chipFields|toolbarView)\(props\b/u,
				// a view toolbar reads its view and layouts through the core
				layouts: /\bofferedLayouts\(props\b/u,
				// a file library shows the files its search and place pick
				files: /\bshownFiles\(props\b/u,
				// a search lists recent searches before anything is typed
				recent: /\brecentOf\(props\b/u,
				// a calendar record's marks come from its core
				chip: /\bchipFields\(props\b/u,
				columns: /\blayoutOf\(props\b/u,
				// a list's and a board's layout applies the finished window, so the native view reads them there
				completion: /\blayoutOf\(/u,
				today: /\blayoutOf\(/u,
				// whether the display differs from the default is the toolbar core's rule
				defaultView: /\bdisplayChanged\(props\b/u,
				panel: /\bpanelOf\(props\)/u,
				titleEditable: /\blockedReason\(props\b/u,
				readOnly: /\blockedReason\(props\b/u,
				// whether rules may change is the core's rule
				editable: /\beditableOf\(props\)/u,
				// which nav items are open is the core's rule, and its shared logic seeds the folded sections
				expanded: /\bopenItems\(props\b/u,
				closed: /\bNative\.component\(NavLogic\b/u,
				// the canvas's rules read the mode, the snapping, the reveal and the rest
				mode: /\bcanEdit\(props\)/u,
				snap: /\bNative\.component\(CanvasViewportLogic\b/u,
				reveal: /\bNative\.component\(CanvasViewportLogic\b/u,
				show: /\bNative\.component\(CanvasViewportLogic\b/u,
				clipboardBehind: /\bNative\.component\(CanvasViewportLogic\b/u,
				follow: /\bNative\.component\(CanvasViewportLogic\b/u,
				idPrefix: /\bNative\.component\(CanvasViewportLogic\b/u,
				image: /\bNative\.component\(CanvasViewportLogic\b/u,
				reportPointer: /\bNative\.component\(CanvasViewportLogic\b/u,
				insets: /\bNative\.component\(CanvasViewportLogic\b/u,
				// the core decides when the text bar shows
				textBar: /\bshowsTextBar\(props\b/u,
				// an approval's answer in flight, or refused, is its core's rule
				// as is a delegation's request in flight, or refused
				// as is a branch rule's save in flight, or refused
				outcome: /\b(?:sending|refusalOf|pendingRequest)\(props\)|\b(?:inFlight|refusal)\(props, model\)|\b(?:busyOf|refusedOf)\(props, /u,
				// the access picked at first is the core's rule
				defaultRole: /\bpickedRole\(props, model\)/u,
				// a request on its way, by either name, is the core's rule
				busy: /\bisBusy\(props\)/u,
				pending: /\bisBusy\(props\)/u,
				// what `@` can pick, the app's options and dates alike, is the core's rule
				mentionOptions: /\bmentionChoicesOf\(props\b/u,
				dates: /\bmentionChoicesOf\(props\b/u,
				// open as the person left it is the core's rule
				open: /\bisOpen\(model, props\)/u,
				// a workflow's draft and its description seed the core's model, which the view reads
				draft: /\bNative\.component\(WorkflowEditorLogic\b/u,
				description: /\bNative\.component\(WorkflowEditorLogic\b/u,
				// a list's own noun words its new button and its empty state through the core
				noun: /\bnounWords\(props\b/u,
				nouns: /\bnounWords\(props\b/u,
				// a pick closes the menu in the shared logic
				closeOnPick: /\bNative\.component\(MenuLogic\b/u,
				// an empty field's prompt words its button through the core
				prompts: /\bpickerWords\(props\b/u,
			}
			const reads = (key: string) => used(key) || (helpers[key]?.test(source) ?? false)
			expect(keys.filter((key) => !reads(key) && !(key in skips)), "props the native view ignores without a reason").toEqual([])
			expect(Object.keys(skips).filter((key) => !keys.includes(key)), "skips for props the core no longer has").toEqual([])
			expect(Object.keys(skips).filter((key) => used(key)), "skips for props the view now uses").toEqual([])
		},
	)
})
