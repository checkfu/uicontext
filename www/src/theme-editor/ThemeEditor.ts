import { Command, Component, Mount, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Option, Queue, Schema, Stream } from "effect"
import { Badge } from "../../../src/Badge.ts"
import { Button, buttonStyle } from "../../../src/Button.ts"
import { ColorPicker } from "../../../src/canvas/ColorPicker.ts"
import { NumberScrubber } from "../../../src/canvas/NumberScrubber.ts"
import { Dialog } from "../../../src/Dialog.ts"
import { Select } from "../../../src/FormControls.ts"
import { Tabs } from "../../../src/Tabs.ts"
import { SegmentedControl } from "../../../src/SegmentedControl.ts"
import { Sheet } from "../../../src/Sheet.ts"
import { Slider } from "../../../src/Slider.ts"
import { sx } from "../../../src/Sx.ts"
import { scheme } from "../../../src/themes.stylex.ts"
import { tint } from "../../../src/tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, family, stroke, tracking } from "../../../src/tokens.stylex.ts"
import { CodeBlock } from "../CodeBlock.ts"
import { Icon } from "../icons.ts"
import { formatRatio, level, normalizeHex } from "./color.ts"
import { accentScale, type CheckResult, contrastReport, customProperties, deriveTokens, themeValuesOf, type Tokens, ownGrays, withGray } from "./derive.ts"
import { changedGroups, cssVariables, installCommand, registryFileName, sharedFile, sharedFileName, sharedRegistryItem, sourceEntry, styleXFile, themeFileName } from "./exports.ts"
import { languageOf, languagePresets } from "./languages.ts"
import { ThemeSignature } from "../../../src/ThemeSignature.ts"
import { ThemeSpec as SpecSheet } from "../../../src/ThemeSpec.ts"
import { ThemeGallery } from "./Gallery.ts"
import {
	ColorToken, CurveChoice, curves, decodeSpec, defaultSpec, ElevationStyle, elevationLabels, encodeSpec, FontChoice, fonts, GrayFamily, grays,
	Language, Mode, PresetId, presetOf, presets, sameSpec, SerifChoice, serifLabels, StatusKey, statusLabels, ThemeSpec, withOverride,
} from "./spec.ts"

// The theme editor: choices on one side, real screens in light and dark on the other. The screens
// never re-render for a choice. The editor works the tokens out in its view and a mount writes them
// as custom properties on the element around each screen, so a drag only changes CSS variables.

const STORAGE_KEY = "uicontext-theme"
/** The contrast summary: focus lands here after a fix, whose button goes away once its pair passes. */
const ContrastSummary = Html.ref("ThemeEditor.contrastSummary", "p")
const focusSummary = HtmlCommand.focus(ContrastSummary, () => Component.noop)
const NARROW = "(max-width: 900px)"

// ---- schemas ---------------------------------------------------------------------------------------

const NumberField = Schema.Literals(["baseSize", "scale", "density", "radius", "shadow", "border", "row", "sidebar", "content", "hairline", "iconStroke", "speed"])
type NumberField = typeof NumberField.Type
const ranges: Readonly<Record<NumberField, { readonly min: number; readonly max: number; readonly step: number }>> = {
	baseSize: { min: 12, max: 18, step: 1 },
	scale: { min: 70, max: 150, step: 5 },
	density: { min: 70, max: 130, step: 5 },
	radius: { min: 0, max: 24, step: 1 },
	shadow: { min: 0, max: 200, step: 10 },
	border: { min: 40, max: 250, step: 10 },
	row: { min: 28, max: 48, step: 1 },
	sidebar: { min: 200, max: 300, step: 4 },
	content: { min: 600, max: 1440, step: 20 },
	hairline: { min: 5, max: 20, step: 5 },
	iconStroke: { min: 100, max: 300, step: 25 },
	speed: { min: 50, max: 150, step: 5 },
}
const clampField = (field: NumberField, value: number) => Math.min(ranges[field].max, Math.max(ranges[field].min, Math.round(value)))

/** Which color a picker edits: the accent, dark mode's accent, a status color, or one token in one mode. */
const ColorTarget = Schema.Union([
	Schema.TaggedStruct("Accent", {}),
	Schema.TaggedStruct("AccentDark", {}),
	Schema.TaggedStruct("Status", { key: StatusKey }),
	Schema.TaggedStruct("Token", { token: ColorToken, mode: Mode }),
])
type ColorTarget = typeof ColorTarget.Type
const targetId = (t: ColorTarget) =>
	t._tag === "Status" ? `status-${t.key}` : t._tag === "Token" ? `token-${t.token}-${t.mode}` : t._tag === "Accent" ? "accent" : "accent-dark"
const sameTarget = (a: ColorTarget | null, b: ColorTarget) => a !== null && targetId(a) === targetId(b)

const PreviewView = Schema.Literals(["both", "light", "dark"])
/** What the stages show: real screens, a whole app, or the spec sheet the design language makes. */
const StageShow = Schema.Literals(["screens", "app", "sheet"])
type StageShow = typeof StageShow.Type
const ChoiceField = Schema.Literals(["serif", "elevation", "curve"])
const ExportTab = Schema.Literals(["theme", "stylex", "css", "source", "install"])
type ExportTab = typeof ExportTab.Type

const Notice = Schema.Struct({ id: Schema.Number, text: Schema.String })

/** The apps a stage can show whole, drawn at a desktop width and scaled to fit: one theme, every app. */
const apps = {
	"issue-tracker": "Issue tracker",
	"team-chat": "Team chat",
	"design-tool": "Design tool",
	"doc-workspace": "Doc workspace",
	"bot-console": "Bot console",
	"agent-studio": "Agent studio",
	"automation-builder": "Automation builder",
} as const
const AppChoice = Schema.Literals(Object.keys(apps) as unknown as readonly [keyof typeof apps, ...Array<keyof typeof apps>])
type AppChoice = typeof AppChoice.Type
const isApp = (value: string): value is AppChoice => value in apps

const ThemeEditorModel = Schema.Struct({
	spec: ThemeSpec,
	/** the spec when a drag or a picker's live change began, so the whole gesture undoes at once */
	before: Schema.NullOr(ThemeSpec),
	undo: Schema.Array(ThemeSpec),
	redo: Schema.Array(ThemeSpec),
	editing: Schema.NullOr(ColorTarget),
	view: PreviewView,
	show: StageShow,
	/** the app the App view shows; only that one loads */
	app: AppChoice,
	narrow: Schema.Boolean,
	sheet: Schema.Boolean,
	exporting: Schema.Boolean,
	exportTab: ExportTab,
	allChecks: Schema.Boolean,
	modes: Schema.Boolean,
	notice: Schema.NullOr(Notice),
})
type ThemeEditorModel = typeof ThemeEditorModel.Type

const ThemeEditorMessage = UiSchema.TaggedEnum({
	PickedPreset: { preset: PresetId },
	PickedLanguage: { language: Language },
	PickedChoice: { field: ChoiceField, value: Schema.String },
	PickedShow: { show: StageShow },
	PickedApp: { app: AppChoice },
	PickedGray: { gray: GrayFamily },
	PickedFont: { font: Schema.String },
	ClickedColor: { target: ColorTarget },
	RequestedPickerColor: { target: ColorTarget, color: Schema.String, live: Schema.Boolean },
	ClickedAutoDarkAccent: {},
	ClickedResetStatus: { key: StatusKey },
	ClickedResetToken: { token: ColorToken, mode: Mode },
	MovedSlider: { field: NumberField, value: Schema.Number },
	CommittedSlider: { field: NumberField, value: Schema.Number },
	RequestedScrubberValue: { field: NumberField, value: Schema.Number, live: Schema.Boolean },
	ClickedFix: { token: ColorToken, mode: Mode, value: Schema.String },
	ClickedFixAll: {},
	ToggledAllChecks: {},
	ToggledModes: {},
	RequestedUndo: {},
	RequestedRedo: {},
	ClickedReset: {},
	PickedView: { view: PreviewView },
	ChangedLayout: { narrow: Schema.Boolean },
	RequestedOpenSheet: {},
	RequestedCloseSheet: {},
	ClickedExport: {},
	RequestedCloseExport: {},
	PickedExportTab: { tab: ExportTab },
	ClickedCopyLink: {},
	CompletedCopyLink: { copied: Schema.Boolean },
	ClickedDownload: { name: Schema.String, text: Schema.String, kind: Schema.String },
	LoadedSavedTheme: { code: Schema.String, from: Schema.Literals(["link", "storage"]) },
	CompletedNoticeDelay: { id: Schema.Number },
})
type ThemeEditorMessage = typeof ThemeEditorMessage.Type
const M = ThemeEditorMessage

// ---- effects ---------------------------------------------------------------------------------------

/** Writes each token as a custom property on the element, changing only what changed. */
const ApplyTheme = Mount.make(
	"ThemeEditor.ApplyTheme",
	{ args: { vars: Schema.Record(Schema.String, Schema.String), href: Schema.NullOr(Schema.String) } },
	(node: HTMLElement, initial, changes) => {
		let written: Readonly<Record<string, string>> = {}
		const apply = ({ vars, href }: typeof initial) => {
			for (const [name, value] of Object.entries(vars)) if (written[name] !== value) node.style.setProperty(name, value)
			for (const name of Object.keys(written)) if (!(name in vars)) node.style.removeProperty(name)
			written = vars
			// an open font's stylesheet loads once, the first time it's picked
			if (href !== null && document.head.querySelector(`link[data-theme-font="${CSS.escape(href)}"]`) === null) {
				const link = document.createElement("link")
				link.rel = "stylesheet"
				link.href = href
				link.dataset["themeFont"] = href
				document.head.append(link)
			}
		}
		return Effect.sync(() => apply(initial)).pipe(
			Effect.andThen(Stream.runForEach(changes, (next) => Effect.sync(() => apply(next)))),
			Effect.as(Component.noop),
		)
	},
)

const APP_WIDTH = 1280
const APP_HEIGHT = 800

/**
 * Themes the app in a stage's frame: writes each token on the frame's root, where the token set
 * declares them, so every value that reads another follows too; sets the frame's light or dark; and
 * scales the desktop-width frame to the stage.
 */
const ApplyThemeToApp = Mount.make(
	"ThemeEditor.ApplyThemeToApp",
	{ args: { vars: Schema.Record(Schema.String, Schema.String), href: Schema.NullOr(Schema.String), mode: Schema.Literals(["light", "dark"]) } },
	(frame: HTMLIFrameElement, initial, changes) => {
		let latest = initial
		let written: Readonly<Record<string, string>> = {}
		const apply = () => {
			const doc = frame.contentDocument
			if (doc === null || doc.readyState === "loading") return
			const root = doc.documentElement
			root.dataset["appearance"] = latest.mode
			for (const [name, value] of Object.entries(latest.vars)) if (written[name] !== value) root.style.setProperty(name, value)
			for (const name of Object.keys(written)) if (!(name in latest.vars)) root.style.removeProperty(name)
			written = latest.vars
			const href = latest.href
			if (href !== null && doc.head.querySelector(`link[data-theme-font="${CSS.escape(href)}"]`) === null) {
				const link = doc.createElement("link")
				link.rel = "stylesheet"
				link.href = href
				link.dataset["themeFont"] = href
				doc.head.append(link)
			}
		}
		const onLoad = () => {
			written = {}
			apply()
		}
		const box = frame.parentElement!
		const fit = () => {
			const scale = Math.min(1, box.clientWidth / APP_WIDTH)
			frame.style.transform = `scale(${scale})`
			box.style.height = `${Math.round(APP_HEIGHT * scale)}px`
		}
		return Effect.acquireRelease(
			Effect.sync(() => {
				frame.addEventListener("load", onLoad)
				const observer = new ResizeObserver(fit)
				observer.observe(box)
				fit()
				apply()
				return observer
			}),
			(observer) => Effect.sync(() => {
				observer.disconnect()
				frame.removeEventListener("load", onLoad)
			}),
		).pipe(
			Effect.andThen(Stream.runForEach(changes, (next) => Effect.sync(() => {
				latest = next
				apply()
			}))),
			Effect.as(Component.noop),
		)
	},
)

/** Reports whether the window is narrow enough for the controls to move into a sheet. */
const WatchLayout = Mount.makeStream("ThemeEditor.WatchLayout", {}, () =>
	Stream.callback<boolean>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const query = window.matchMedia(NARROW)
				const report = () => Queue.offerUnsafe(queue, query.matches)
				report()
				query.addEventListener("change", report)
				return () => query.removeEventListener("change", report)
			}),
			(stop) => Effect.sync(stop),
		),
	).pipe(Stream.map((narrow) => M.ChangedLayout({ narrow }))),
)

/** The theme a link carries, or else the one saved on this device. */
const ReadSavedTheme = Mount.make("ThemeEditor.ReadSavedTheme", {}, () =>
	Effect.sync(() => {
		const linked = new URLSearchParams(location.search).get("theme")
		if (linked !== null && linked !== "") return M.LoadedSavedTheme({ code: linked, from: "link" })
		try {
			const saved = localStorage.getItem(STORAGE_KEY)
			if (saved !== null) return M.LoadedSavedTheme({ code: saved, from: "storage" })
		} catch {
			// storage blocked: start from the default
		}
		return Component.noop
	}),
)

/** Puts the theme's code in the address and on this device, so a reload or a shared link restores it. */
const SaveTheme = Command.make("ThemeEditor.SaveTheme", { args: { code: Schema.NullOr(Schema.String) }, mode: "switch" }, ({ code }) =>
	Effect.sync(() => {
		const url = new URL(location.href)
		if (code === null) url.searchParams.delete("theme")
		else url.searchParams.set("theme", code)
		history.replaceState(history.state, "", url)
		try {
			if (code === null) localStorage.removeItem(STORAGE_KEY)
			else localStorage.setItem(STORAGE_KEY, code)
		} catch {
			// private browsing: the link still carries it
		}
	}),
)

const CopyLink = Command.make("ThemeEditor.CopyLink", { args: { code: Schema.String }, mode: "switch" }, ({ code }) =>
	Effect.tryPromise({
		try: () => navigator.clipboard.writeText(`${location.origin}/themes/editor?theme=${code}`),
		catch: () => "ClipboardUnavailable" as const,
	}).pipe(
		Effect.match({
			onSuccess: () => M.CompletedCopyLink({ copied: true }),
			onFailure: () => M.CompletedCopyLink({ copied: false }),
		}),
	),
)

const DownloadFile = Command.make("ThemeEditor.DownloadFile", { args: { name: Schema.String, text: Schema.String, kind: Schema.String } }, ({ name, text, kind }) =>
	Effect.sync(() => {
		const url = URL.createObjectURL(new Blob([text], { type: kind }))
		const anchor = document.createElement("a")
		anchor.href = url
		anchor.download = name
		anchor.click()
		setTimeout(() => URL.revokeObjectURL(url), 40_000)
	}),
)

const WaitBeforeClearNotice = Command.make("ThemeEditor.WaitBeforeClearNotice", { args: { id: Schema.Number }, mode: "switch" }, ({ id }) =>
	Effect.sleep(3200).pipe(Effect.as(M.CompletedNoticeDelay({ id }))),
)

// ---- update ----------------------------------------------------------------------------------------

const ThemeEditorDef = Html.component({
	name: "ThemeEditor",
	model: ThemeEditorModel,
	message: ThemeEditorMessage,
	// a reload reads the link, so history keeps only what the person was looking at
	restore: (model) => ({ ...model, before: null, editing: null, sheet: false, exporting: false, notice: null }),
})

const codeOf = (spec: ThemeSpec) => (sameSpec(spec, defaultSpec) ? null : encodeSpec(spec))
const save = (spec: ThemeSpec) => SaveTheme.make({ code: codeOf(spec) }).pipe(Command.asNoop)

/** A finished change: one undo step back to where the gesture began. `saved` says the link needs writing. */
const committed = (model: ThemeEditorModel, next: ThemeSpec): { readonly model: ThemeEditorModel; readonly saved: boolean } => {
	const from = model.before ?? model.spec
	if (sameSpec(from, next)) return { model: { ...model, spec: next, before: null }, saved: false }
	return { model: { ...model, spec: next, before: null, undo: [...model.undo.slice(-49), from], redo: [] }, saved: true }
}
/** A change in the middle of a drag: shown at once, saved and undoable as one step when the drag ends. */
const moved = (model: ThemeEditorModel, next: ThemeSpec): ThemeEditorModel => ({ ...model, spec: next, before: model.before ?? model.spec })

/** The Model with a notice, and the id its timer clears. */
const noticed = (model: ThemeEditorModel, text: string) => {
	const id = (model.notice?.id ?? 0) + 1
	return { model: { ...model, notice: { id, text } }, id }
}

const withoutOverride = (spec: ThemeSpec, token: ColorToken, mode: Mode) => withOverride(spec, token, mode, null)

const applyColor = (spec: ThemeSpec, target: ColorTarget, hex: string): ThemeSpec => {
	switch (target._tag) {
		case "Accent": return { ...withoutOverride(spec, "accent", "light"), accent: hex }
		case "AccentDark": return { ...withoutOverride(spec, "accent", "dark"), accentDark: hex }
		case "Status": return { ...spec, status: { ...spec.status, [target.key]: hex } }
		case "Token":
			if (target.token === "accent") return applyColor(spec, target.mode === "light" ? { _tag: "Accent" } : { _tag: "AccentDark" }, hex)
			return withOverride(spec, target.token, target.mode, hex)
	}
}

/** Every fixable pair fixed, one at a time: a fix can change what the next pair measures against. */
const fixedAll = (spec: ThemeSpec) => {
	let next = spec
	for (let round = 0; round < 16; round++) {
		const fix = contrastReport(deriveTokens(next)).find((r) => r.fix !== null)?.fix
		if (fix == null) break
		next = applyColor(next, { _tag: "Token", token: fix.token, mode: fix.mode }, fix.value)
	}
	return next
}

const initialModel: ThemeEditorModel = {
	spec: defaultSpec,
	before: null,
	undo: [],
	redo: [],
	editing: null,
	view: "both",
	show: "screens",
	app: "issue-tracker",
	narrow: false,
	sheet: false,
	exporting: false,
	exportTab: "theme",
	allChecks: false,
	modes: false,
	notice: null,
}

// ---- styles ----------------------------------------------------------------------------------------

const styles = stylex.create({
	page: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@media (min-width: 901px)": "minmax(300px, 340px) minmax(0, 1fr)" },
		alignItems: "start",
		minHeight: "calc(100dvh - var(--header-height))",
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	aside: {
		display: { default: "none", "@media (min-width: 901px)": "flex" },
		flexDirection: "column",
		position: "sticky",
		top: "var(--header-height)",
		height: "calc(100dvh - var(--header-height))",
		borderRightWidth: 1,
		borderRightStyle: "solid",
		borderRightColor: color.line,
		minWidth: 0,
	},
	scroll: { flex: "1", minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", scrollbarGutter: "stable" },
	controls: { display: "grid", gap: space.xxl, padding: space.xl, paddingBottom: space.xxl },
	controlsInSheet: { padding: 0, paddingTop: space.lg },
	asideHead: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		paddingBlock: space.md,
		paddingInline: space.xl,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	asideTitle: { margin: 0, fontSize: font.base, fontWeight: 600, color: color.fg },
	history: { display: "flex", gap: space.xxs },
	footer: {
		display: "grid",
		gridTemplateColumns: "1fr 1fr",
		gap: space.md,
		padding: space.lg,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		backgroundColor: color.panel,
	},
	section: { display: "grid", gap: space.lg, minWidth: 0, margin: 0, padding: 0, borderWidth: 0 },
	sectionTitle: { margin: 0, padding: 0, fontSize: font.sm, fontWeight: 600, color: color.fg },
	group: { display: "grid", gap: space.sm, minWidth: 0 },
	groupLabel: { margin: 0, fontSize: font.xs, fontWeight: 500, color: color.muted },
	row: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	between: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, minWidth: 0 },
	presets: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: space.sm },
	preset: {
		display: "grid",
		justifyItems: "center",
		gap: space.xs,
		minWidth: 0,
		paddingBlock: space.md,
		paddingInline: space.xxs,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		minHeight: { default: 0, "@media (pointer: coarse)": 56 },
		transform: { default: null, ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, border-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	presetOn: { borderColor: color.fg, boxShadow: `inset 0 0 0 1px ${color.fg}` },
	presetName: { maxWidth: "100%", lineHeight: leading.title, textAlign: "center", textWrap: "balance" },
	presetDots: { display: "flex" },
	// an inner edge, so a dark dot still shows on a dark tile
	dot: { width: 14, height: 14, borderRadius: corner.pill, boxShadow: `0 0 0 1.5px ${color.panel}, inset 0 0 0 1px ${tint.fgSoft}`, flexShrink: 0 },
	dotLeft: { marginInlineEnd: -4 },
	grays: { display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: space.xs },
	grayChip: {
		display: "grid",
		placeItems: "center",
		aspectRatio: "1",
		minWidth: 0,
		padding: 0,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		cursor: "pointer",
		transform: { default: null, ":active": `scale(${motion.press})` },
		transitionProperty: "transform, box-shadow",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	grayOn: { boxShadow: `0 0 0 2px ${color.panel}, 0 0 0 3.5px ${color.fg}` },
	grayFill: (from: string, to: string) => ({ backgroundImage: `linear-gradient(135deg, ${from} 0 50%, ${to} 50% 100%)` }),
	swatchButton: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minWidth: 0,
		flex: "1",
		minHeight: { default: 32, "@media (pointer: coarse)": density.control },
		paddingBlock: space.xs,
		paddingInline: space.sm,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		transitionProperty: "background-color, border-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	swatchButtonOpen: { borderColor: color.focusRing },
	swatch: { width: 20, height: 20, borderRadius: corner.tag, boxShadow: `inset 0 0 0 1px ${tint.fgSoft}`, flexShrink: 0 },
	fill: (value: string) => ({ backgroundColor: value }),
	hex: { fontFamily: family.mono, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	grow: { flex: "1", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	small: { fontSize: font.xs, color: color.muted },
	scale: { display: "grid", gridTemplateColumns: "repeat(11, minmax(0, 1fr))", gap: 2, borderRadius: corner.tag, overflow: "hidden" },
	scaleStep: { height: 18, display: "grid", placeItems: "center", boxShadow: `inset 0 0 0 1px ${tint.fgWash}` },
	badges: { display: "grid", gridTemplateColumns: "auto 1fr auto", alignItems: "center", columnGap: space.md, rowGap: space.xs, fontSize: font.xs, color: color.muted },
	ratio: { fontVariantNumeric: "tabular-nums", color: color.fg, textAlign: "end" },
	picker: { padding: space.sm, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.raised },
	link: {
		justifySelf: "start",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		cursor: "pointer",
		flexShrink: 0,
		minHeight: { default: 0, "@media (pointer: coarse)": density.control },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	modesTable: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", alignItems: "center", columnGap: space.sm, rowGap: space.xs, fontSize: font.sm },
	modeHead: { fontSize: font.xs, color: color.muted, textAlign: "center", width: 56 },
	modeCell: {
		position: "relative",
		width: 56,
		height: { default: 28, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.tag,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: null, ":active": `scale(${motion.press})` },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
	},
	modeCellOpen: { boxShadow: `0 0 0 2px ${color.panel}, 0 0 0 3.5px ${color.focusRing}` },
	modeSet: { position: "absolute", top: 3, right: 3, width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.accent, boxShadow: `0 0 0 1.5px ${color.panel}` },
	radii: { display: "flex", gap: space.sm, alignItems: "end" },
	rounded: (value: string) => ({ borderRadius: value }),
	radiusSample: { width: 22, height: 22, borderWidth: 1.5, borderStyle: "solid", borderColor: color.lineStrong, backgroundColor: color.raised },
	report: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	check: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "center", gap: space.md, minWidth: 0 },
	sample: { display: "grid", placeItems: "center", width: 32, height: 24, borderRadius: corner.tag, fontSize: font.xs, fontWeight: 600, flexShrink: 0, boxShadow: `inset 0 0 0 1px ${tint.fgWash}` },
	sampleColors: (fg: string, bg: string) => ({ color: fg, backgroundColor: bg }),
	checkText: { display: "grid", minWidth: 0, fontSize: font.sm, color: color.fg },
	checkMeta: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	fix: { gridColumnStart: "2", gridColumnEnd: "-1", justifySelf: "start" },
	summary: { margin: 0, display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.fg, borderRadius: corner.tag, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap },
	notice: {
		gridColumnStart: "1",
		gridColumnEnd: "-1",
		margin: 0,
		fontSize: font.xs,
		color: color.muted,
		minHeight: "1lh",
	},
	main: { display: "grid", gap: space.xl, minWidth: 0, padding: { default: space.xl, "@media (min-width: 901px)": space.xxl }, paddingBottom: { default: "88px", "@media (min-width: 901px)": space.xxl } },
	intro: { display: "flex", flexWrap: "wrap", alignItems: "end", justifyContent: "space-between", gap: space.lg },
	title: { margin: 0, fontSize: font.xxl, fontWeight: 600, letterSpacing: tracking.display, color: color.fg },
	lede: { margin: 0, marginTop: space.xs, maxWidth: "60ch", color: color.muted, fontSize: font.base, lineHeight: leading.body },
	stagesFrame: { containerType: "inline-size", minWidth: 0 },
	stages: {
		display: "grid",
		gap: space.xl,
		minWidth: 0,
	},
	stagesBoth: { gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 760px)": "repeat(2, minmax(0, 1fr))" } },
	stagesOne: { gridTemplateColumns: "minmax(0, 1fr)" },
	stageWrap: { display: "grid", gap: space.sm, minWidth: 0 },
	stageLabel: { margin: 0, fontSize: font.xs, fontWeight: 500, color: color.muted },
	stage: {
		minWidth: 0,
		padding: { default: space.xl, "@media (max-width: 600px)": space.md },
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.modal,
		backgroundColor: color.app,
		color: color.fg,
		fontFamily: family.sans,
		fontSize: font.base,
	},
	// the app's frame keeps its desktop width and scales down to the stage
	appPick: { inlineSize: "auto" },
	appBox: { position: "relative", overflow: "hidden", borderRadius: `calc(${corner.modal} - 4px)` },
	appFrame: { display: "block", width: 1280, height: 800, borderWidth: 0, transformOrigin: "0 0" },
	stageApp: { padding: 0, overflow: "hidden" },
	hidden: { display: "none" },
	bar: {
		display: { default: "grid", "@media (min-width: 901px)": "none" },
		gridTemplateColumns: "1fr auto",
		gap: space.md,
		position: "fixed",
		insetInline: 0,
		bottom: 0,
		zIndex: 20,
		padding: space.lg,
		paddingBottom: `max(${space.lg}, env(safe-area-inset-bottom))`,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		backgroundColor: `color-mix(in srgb, ${color.panel} 92%, transparent)`,
		backdropFilter: "blur(12px)",
	},
	sheet: { maxHeight: "72dvh" },
	exportFrame: { minWidth: 0, paddingInline: space.xxl, paddingTop: space.lg, paddingBottom: space.xxl },
	exportBody: { display: "grid", gap: space.lg, minWidth: 0, maxHeight: "min(62dvh, 600px)", overflowY: "auto", overscrollBehavior: "contain", paddingTop: space.lg },
	exportLead: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body, maxWidth: "60ch" },
	steps: { display: "grid", gap: space.lg, margin: 0, paddingInlineStart: space.xl, color: color.fg, fontSize: font.sm },
	step: { display: "grid", gap: space.sm, minWidth: 0 },
	code: { fontFamily: family.mono, fontSize: "0.92em" },
})

// ---- view ------------------------------------------------------------------------------------------

type H = Html.H<ThemeEditorMessage>

const Section = <C extends View.Input<ThemeEditorMessage, unknown>>(h: H, title: string, children: C) =>
	h.section.attrs({ "aria-label": title, ...sx(styles.section) }).children(h.h2.attrs(sx(styles.sectionTitle)).children(title), children)

const Group = <C extends View.Input<ThemeEditorMessage, unknown>>(h: H, label: string, children: C) =>
	h.div.attrs(sx(styles.group)).children(h.p.attrs(sx(styles.groupLabel)).children(label), children)

const Picker = (h: H, model: ThemeEditorModel, target: ColorTarget, value: string, swatches: ReadonlyArray<{ readonly color: string; readonly name: string }> = []) =>
	sameTarget(model.editing, target)
		? h.div.attrs({ id: `picker-${targetId(target)}`, ...sx(styles.picker) }).children(
			ColorPicker(h, {
				key: targetId(target),
				props: { value, alpha: false, swatches },
				onEmit: {
					RequestedColor: ({ color: picked, live: isLive }) => M.RequestedPickerColor({ target, color: picked, live: isLive }),
					RequestedToken: ({ color: picked }) => M.RequestedPickerColor({ target, color: picked, live: false }),
				},
			}),
		)
		: null

const SwatchButton = (h: H, model: ThemeEditorModel, target: ColorTarget, label: string, value: string, note?: string) => {
	const open = sameTarget(model.editing, target)
	return h.button
		.attrs({
			type: "button",
			"aria-expanded": open ? "true" : "false",
			"aria-controls": open ? `picker-${targetId(target)}` : undefined,
			"aria-label": `${label}: ${value}. Edit`,
			...sx(styles.swatchButton, open && styles.swatchButtonOpen),
		})
		.on("click", M.ClickedColor({ target }))
		.children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatch, styles.fill(value)) }),
			h.span.attrs(sx(styles.grow)).children(label),
			note === undefined ? null : h.span.attrs(sx(styles.small)).children(note),
			h.span.attrs(sx(styles.hex)).children(value),
		)
}

const LevelBadge = (h: H, ratio: number, need: number) => {
	const grade = level(ratio, need)
	return Badge(h, { tone: grade === "Fail" ? "danger" : "success", size: "sm" }).children(grade)
}

const tokenNames: Partial<Record<ColorToken, string>> = {
	fg: "text",
	muted: "secondary text",
	faint: "hints",
	accent: "the accent",
	accentFg: "text on the accent",
	focusRing: "the focus ring",
	controlLine: "input borders",
}
const fixLabel = (r: CheckResult) => (r.fix === null ? "" : `Use ${r.fix.value} for ${tokenNames[r.fix.token] ?? `the ${r.fix.token} color`}`)

const CheckRow = (h: H, r: CheckResult) =>
	h.li.key(`${r.check.id}-${r.mode}`).attrs(sx(styles.check)).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.sample, styles.sampleColors(r.fg, r.bg)) }).children("Aa"),
		h.span.attrs(sx(styles.checkText)).children(
			h.span.children(r.check.label),
			h.span.attrs(sx(styles.checkMeta)).children(`${r.mode === "light" ? "Light" : "Dark"} · ${formatRatio(r.ratio)}, needs ${r.check.need}:1`),
		),
		LevelBadge(h, r.ratio, r.check.need),
		r.fix === null
			? r.pass ? null : h.span.attrs(sx(styles.fix, styles.small)).children("No lightness passes here. Change the background.")
			: h.button
				.attrs({ type: "button", "aria-label": `${fixLabel(r)}, ${r.check.label.toLowerCase()} in ${r.mode} mode (${formatRatio(r.fix.ratio)})`, ...sx(styles.fix, ...buttonStyle({ size: "sm", emphasis: "outline" })) })
				.on("click", M.ClickedFix({ token: r.fix.token, mode: r.fix.mode, value: r.fix.value }))
				.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatch, styles.fill(r.fix.value)) }), `Use ${r.fix.value} · ${formatRatio(r.fix.ratio)}`),
	)

const modeTokens: ReadonlyArray<{ readonly token: ColorToken; readonly label: string }> = [
	{ token: "app", label: "Page" },
	{ token: "panel", label: "Panels" },
	{ token: "raised", label: "Raised" },
	{ token: "line", label: "Lines" },
	{ token: "fg", label: "Text" },
	{ token: "muted", label: "Secondary text" },
	{ token: "faint", label: "Hints" },
	{ token: "accent", label: "Accent" },
	{ token: "accentFg", label: "Text on accent" },
	{ token: "focusRing", label: "Focus ring" },
]

const Controls = (h: H, model: ThemeEditorModel, tokens: Tokens, report: ReadonlyArray<CheckResult>, inSheet = false) => {
	const { spec } = model
	const current = presetOf(spec)
	const failing = report.filter((r) => !r.pass)
	const fixable = failing.filter((r) => r.fix !== null)
	const accentChecks = report.filter((r) => r.check.id === "accentFg-accent" || r.check.id === "accent-panel")
	const scaleSteps = accentScale(spec.accent)
	const overridden = (token: ColorToken, mode: Mode) => spec.overrides.some((o) => o.token === token && o.mode === mode)
	const slider = (field: NumberField, label: string, format: (n: number) => string, marks?: ReadonlyArray<{ readonly value: number; readonly label?: string }>) =>
		Slider(h, {
			key: field,
			label,
			value: spec[field],
			min: ranges[field].min,
			max: ranges[field].max,
			step: ranges[field].step,
			format,
			...(marks === undefined ? {} : { marks }),
			onMove: (value) => M.MovedSlider({ field, value }),
			onCommit: (value) => M.CommittedSlider({ field, value }),
		})
	const scrubber = (field: NumberField, label: string, name: string) =>
		NumberScrubber(h, {
			key: field,
			props: { label, name, value: spec[field], min: ranges[field].min, max: ranges[field].max, step: 1, unit: "px", precision: 0 },
			onEmit: {
				RequestedChange: ({ value, live: isLive }) => M.RequestedScrubberValue({ field, value, live: isLive }),
				RequestedShift: ({ by, live: isLive }) => M.RequestedScrubberValue({ field, value: spec[field] + by, live: isLive }),
			},
		})
	const percent = (n: number) => `${n}%`

	const language = languageOf(spec)
	const choice = <V extends string>(id: string, label: string, field: typeof ChoiceField.Type, value: V, options: ReadonlyArray<V>, labelOf: (v: V) => string) =>
		h.div.attrs(sx(styles.group)).children(
			h.label.attrs({ for: id, ...sx(styles.groupLabel) }).children(label),
			Select(h).attrs({ id, value }).on("change", ({ value: picked }) => M.PickedChoice({ field, value: picked })).children(
				options.map((option) => h.option.key(option).attrs({ value: option, selected: option === value ? "" : undefined }).children(labelOf(option))),
			),
		)
	const px = (n: number) => `${n}px`

	return h.div.attrs(sx(styles.controls, inSheet && styles.controlsInSheet)).children(
		Section(h, "Design language", h.div.attrs({ role: "group", "aria-label": "Design language", ...sx(styles.presets) }).children(
			languagePresets.map((p) => {
				const t = deriveTokens(p.spec)
				return h.button.key(p.id)
					.attrs({ type: "button", "aria-pressed": language === p.id ? "true" : "false", ...sx(styles.preset, language === p.id && styles.presetOn) })
					.on("click", M.PickedLanguage({ language: p.id }))
					.children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.presetDots) }).children(
							h.span.attrs(sx(styles.dot, styles.dotLeft, styles.fill(t.color.app.light))),
							h.span.attrs(sx(styles.dot, styles.dotLeft, styles.fill(t.signal.accent.light))),
							h.span.attrs(sx(styles.dot, styles.fill(t.color.app.dark))),
						),
						h.span.attrs(sx(styles.presetName)).children(p.label),
					)
			}),
		)),
		Section(h, "Presets", h.div.attrs({ role: "group", "aria-label": "Presets", ...sx(styles.presets) }).children(
			presets.map((p) => {
				const t = deriveTokens(p.spec)
				return h.button.key(p.id)
					.attrs({ type: "button", "aria-pressed": current === p.id ? "true" : "false", ...sx(styles.preset, current === p.id && styles.presetOn) })
					.on("click", M.PickedPreset({ preset: p.id }))
					.children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.presetDots) }).children(
							h.span.attrs(sx(styles.dot, styles.dotLeft, styles.fill(t.color.muted.light))),
							h.span.attrs(sx(styles.dot, styles.dotLeft, styles.fill(t.color.accent.light))),
							h.span.attrs(sx(styles.dot, styles.fill(t.color.accent.dark === t.color.app.dark ? t.color.raised.dark : t.color.app.dark))),
						),
						h.span.attrs(sx(styles.presetName)).children(p.label),
					)
			}),
		)),

		Section(h, "Colors", [
			Group(h, `Grays · ${ownGrays(spec) ?? grays[spec.gray].label}`, h.div.attrs({ role: "group", "aria-label": "Gray family", ...sx(styles.grays) }).children(
				GrayFamily.literals.map((gray) => {
					const on = spec.gray === gray && ownGrays(spec) === null
					const t = deriveTokens({ ...defaultSpec, gray })
					return h.button.key(gray)
						.attrs({
							type: "button",
							"aria-pressed": on ? "true" : "false",
							"aria-label": grays[gray].label,
							title: grays[gray].label,
							...sx(styles.grayChip, styles.grayFill(t.color.raised.light, t.color.muted.light), on && styles.grayOn),
						})
						.on("click", M.PickedGray({ gray }))
				}),
			)),
			Group(h, "Accent", [
				SwatchButton(h, model, { _tag: "Accent" }, "Light", spec.accent),
				Picker(h, model, { _tag: "Accent" }, spec.accent, [
					...presets.filter((p) => p.id !== "contrast").map((p) => ({ color: p.spec.accent, name: `${p.label} accent` })),
				]),
				h.div.attrs(sx(styles.row)).children(
					SwatchButton(h, model, { _tag: "AccentDark" }, "Dark", tokens.color.accent.dark, spec.accentDark === null && !overridden("accent", "dark") ? "Auto" : undefined),
					spec.accentDark === null && !overridden("accent", "dark")
						? null
						: h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", M.ClickedAutoDarkAccent()).children("Auto"),
				),
				Picker(h, model, { _tag: "AccentDark" }, tokens.color.accent.dark, scaleSteps.map((s) => ({ color: s.hex, name: `Accent ${s.step}` }))),
				h.div.attrs({ role: "img", "aria-label": "Accent scale, from tint to shade", ...sx(styles.scale) }).children(
					scaleSteps.map((s) => h.span.key(String(s.step)).attrs({ title: `${s.step} · ${s.hex}`, ...sx(styles.scaleStep, styles.fill(s.hex)) })),
				),
				h.div.attrs(sx(styles.badges)).children(
					accentChecks.flatMap((r) => [
						h.span.key(`${r.check.id}-${r.mode}-label`).children(`${r.check.id === "accent-panel" ? "Links" : "Button text"} · ${r.mode}`),
						h.span.key(`${r.check.id}-${r.mode}-ratio`).attrs(sx(styles.ratio)).children(formatRatio(r.ratio)),
						h.span.key(`${r.check.id}-${r.mode}-level`).children(LevelBadge(h, r.ratio, r.check.need)),
					]),
				),
			]),
			Group(h, "Status", StatusKey.literals.map((key) => {
				const target: ColorTarget = { _tag: "Status", key }
				return h.div.key(key).attrs(sx(styles.group)).children(
					h.div.attrs(sx(styles.row)).children(
						SwatchButton(h, model, target, statusLabels[key], spec.status[key] ?? tokens.color[key].light, spec.status[key] === null ? undefined : `dark ${tokens.color[key].dark}`),
						spec.status[key] === null ? null : h.button.attrs({ type: "button", "aria-label": `Reset ${statusLabels[key]}`, ...sx(styles.link) }).on("click", M.ClickedResetStatus({ key })).children("Reset"),
					),
					Picker(h, model, target, spec.status[key] ?? tokens.color[key].light),
				)
			})),
			h.div.attrs(sx(styles.group)).children(
				h.div.attrs(sx(styles.between)).children(
					h.p.attrs(sx(styles.groupLabel)).children("Light and dark separately"),
					h.button.attrs({ type: "button", "aria-expanded": model.modes ? "true" : "false", "aria-controls": "theme-modes", ...sx(styles.link) })
						.on("click", M.ToggledModes())
						.children(model.modes ? "Hide" : spec.overrides.length > 0 ? `Show (${spec.overrides.length} set)` : "Show"),
				),
				model.modes
					? h.div.attrs({ id: "theme-modes", ...sx(styles.group) }).children(
						h.div.attrs(sx(styles.modesTable)).children(
							h.span.attrs({ "aria-hidden": "true" }),
							h.span.attrs(sx(styles.modeHead)).children("Light"),
							h.span.attrs(sx(styles.modeHead)).children("Dark"),
							modeTokens.flatMap(({ token, label }) => [
								h.span.key(`${token}-label`).children(label),
								...Mode.literals.map((mode) => {
									const target: ColorTarget = { _tag: "Token", token, mode }
									const set = overridden(token, mode)
									return h.button.key(`${token}-${mode}`)
										.attrs({
											type: "button",
											"aria-label": `${label}, ${mode}: ${tokens.color[token][mode]}${set ? ", set by hand" : ""}. Edit`,
											"aria-expanded": sameTarget(model.editing, target) ? "true" : "false",
											...sx(styles.modeCell, styles.fill(tokens.color[token][mode]), sameTarget(model.editing, target) && styles.modeCellOpen),
										})
										.on("click", M.ClickedColor({ target }))
										.children(set ? h.span.attrs({ "aria-hidden": "true", ...sx(styles.modeSet) }) : null)
								}),
							]),
						),
						model.editing?._tag === "Token"
							? h.div.attrs(sx(styles.group)).children(
								h.div.attrs(sx(styles.between)).children(
									h.span.attrs(sx(styles.small)).children(`${modeTokens.find((t) => t.token === (model.editing as { token: ColorToken }).token)?.label ?? ""} · ${model.editing.mode}`),
									overridden(model.editing.token, model.editing.mode)
										? h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", M.ClickedResetToken({ token: model.editing.token, mode: model.editing.mode })).children("Reset")
										: null,
								),
								Picker(h, model, model.editing, tokens.color[model.editing.token][model.editing.mode]),
							)
							: null,
					)
					: null,
			),
		]),

		Section(h, "Shape", [
			h.div.attrs(sx(styles.between)).children(
				h.div.attrs(sx(styles.group)).children(
					h.p.attrs(sx(styles.groupLabel)).children("Radius"),
					scrubber("radius", "R", "Radius"),
				),
				h.div.attrs({ "aria-hidden": "true", ...sx(styles.radii) }).children(
					(["tag", "control", "card", "modal"] as const).map((size) =>
						h.span.key(size).attrs(sx(styles.radiusSample, styles.rounded(tokens.corner[size]))),
					),
				),
			),
			slider("border", "Border strength", percent, [{ value: 100 }]),
			slider("shadow", "Shadows", (n) => (n === 0 ? "None" : percent(n)), [{ value: 100 }]),
		]),

		Section(h, "Type", [
			h.div.attrs(sx(styles.group)).children(
				h.label.attrs({ for: "theme-font", ...sx(styles.groupLabel) }).children("Font"),
				Select(h).attrs({ id: "theme-font", value: spec.font }).on("change", ({ value }) => M.PickedFont({ font: value })).children(
					(["System", "Open fonts"] as const).map((group) =>
						h.optgroup.key(group).attrs({ label: group }).children(
							FontChoice.literals.filter((f) => fonts[f].group === group).map((f) =>
								h.option.key(f).attrs({ value: f, selected: spec.font === f ? "" : undefined }).children(fonts[f].label),
							),
						),
					),
				),
			),
			h.div.attrs(sx(styles.between)).children(
				h.div.attrs(sx(styles.group)).children(
					h.p.attrs(sx(styles.groupLabel)).children("Body size"),
					scrubber("baseSize", "T", "Body text size"),
				),
				h.span.attrs(sx(styles.small)).children(`Headings ${tokens.font.xl} and ${tokens.font.xxl}`),
			),
			slider("scale", "Size contrast", percent, [{ value: 100 }]),
			choice("theme-serif", "Serif", "serif", spec.serif, SerifChoice.literals, (v) => serifLabels[v]),
		]),

		Section(h, "Layout", [
			slider("row", "Row height", px, [{ value: 30, label: "Dense" }, { value: 36 }, { value: 44, label: "Roomy" }]),
			slider("sidebar", "Sidebar", px, [{ value: 240 }]),
			slider("content", "Content width", px, [{ value: 708, label: "Page" }, { value: 1200, label: "Wide" }]),
			slider("hairline", "Hairline", (n) => `${n / 10}px`, [{ value: 5 }, { value: 10 }, { value: 15 }, { value: 20 }]),
		]),

		Section(h, "Elevation", choice("theme-elevation", "Style", "elevation", spec.elevation, ElevationStyle.literals, (v) => elevationLabels[v])),

		Section(h, "Icons", slider("iconStroke", "Stroke", (n) => `${n / 100}px`, [{ value: 150 }, { value: 250, label: "Bold" }])),

		Section(h, "Motion", [
			choice("theme-curve", "Curve", "curve", spec.curve, CurveChoice.literals, (v) => (v === "auto" ? `Language’s own · ${tokens.motion.easeOut}` : curves[v].label)),
			slider("speed", "Durations", (n) => `${n}% · menu ${tokens.motion.menu}`, [{ value: 100 }]),
		]),

		Section(h, "Density", slider("density", "Spacing", percent, [{ value: 85, label: "Compact" }, { value: 100 }, { value: 115, label: "Roomy" }])),

		Section(h, "Contrast", [
			h.p.ref(ContrastSummary).attrs({ role: "status", tabindex: "-1", ...sx(styles.summary) }).children(
				failing.length === 0
					? [Badge(h, { tone: "success", size: "sm" }).children("AA"), `All ${report.length} checks pass in light and dark.`]
					: [Badge(h, { tone: "danger", size: "sm" }).children(String(failing.length)), `${failing.length} of ${report.length} checks fail.`],
			),
			fixable.length > 1
				? Button(h, { size: "sm", emphasis: "outline" }).on("click", M.ClickedFixAll()).children(`Fix all ${fixable.length}`)
				: null,
			h.ul.attrs({ "aria-label": model.allChecks ? "Every check" : "Failing checks", ...sx(styles.report) }).children(
				(model.allChecks ? report : failing).map((r) => CheckRow(h, r)),
			),
			h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", M.ToggledAllChecks()).children(model.allChecks ? "Show failing checks only" : `Show all ${report.length} checks`),
		]),
	)
}

const History = (h: H, model: ThemeEditorModel) =>
	h.div.attrs(sx(styles.history)).children(
		h.button.attrs({ type: "button", "aria-label": "Undo", title: "Undo", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
			.disabled(model.undo.length === 0).on("click", M.RequestedUndo()).children(Icon(h, "undo", 15)),
		h.button.attrs({ type: "button", "aria-label": "Redo", title: "Redo", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
			.disabled(model.redo.length === 0).on("click", M.RequestedRedo()).children(Icon(h, "redo", 15)),
		h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
			.disabled(sameSpec(model.spec, defaultSpec)).on("click", M.ClickedReset()).children("Reset"),
	)

const ExportButtons = (h: H) => [
	Button(h, { emphasis: "outline" }).on("click", M.ClickedCopyLink()).children(Icon(h, "link", 15), "Copy link"),
	Button(h, { tone: "primary" }).attrs({ "aria-haspopup": "dialog" }).on("click", M.ClickedExport()).children("Export"),
]

const applyShared = `import { theme } from "./ui/uicontext/components/theme.ts"

// web
h.div.attrs(themeAttrs(createAppTheme(theme))).children(app)

// Native
ThemeProvider(h, { props: { theme }, view: (t) => screens })`

const ExportDialog = (h: H, model: ThemeEditorModel, tokens: Tokens) => {
	const code = encodeSpec(model.spec)
	const link = `https://uicontext.com/themes/editor?theme=${code}`
	const shared = sharedFile(model.spec, tokens, link)
	const file = styleXFile(model.spec, tokens, link)
	const item = sharedRegistryItem(shared)
	const download = (name: string, text: string, kind: string, label: string) =>
		Button(h, { size: "sm", emphasis: "outline" }).on("click", M.ClickedDownload({ name, text, kind })).children(Icon(h, "download", 14), label)
	return Dialog(h, {
		open: model.exporting,
		onOpenChange: () => M.RequestedCloseExport(),
		title: "Export theme",
		description: "Every token in light and dark, ready for your app.",
		size: "lg",
		children: [
			h.div.attrs(sx(styles.exportFrame)).children(Tabs(h, {
				label: "Export as",
				value: model.exportTab,
				items: [
					{ value: "theme", label: "Theme" },
					{ value: "stylex", label: "StyleX theme" },
					{ value: "css", label: "CSS variables" },
					{ value: "source", label: "Token source" },
					{ value: "install", label: "Install" },
				],
				onChange: (tab) => M.PickedExportTab({ tab }),
				panel: (tab) =>
					h.div.attrs(sx(styles.exportBody)).children(
						tab === "theme"
							? [
								h.div.attrs(sx(styles.between)).children(
									changedGroups(tokens).length === 0
										? h.p.attrs(sx(styles.exportLead)).children("This is the default theme, so there’s nothing to override yet. Change something and it shows here.")
										: h.p.attrs(sx(styles.exportLead)).children(
											"One object for the web and Native. Save as ", h.code.attrs(sx(styles.code)).children(sharedFileName), " beside ", h.code.attrs(sx(styles.code)).children("tokens.stylex.ts"), ", then pass ", h.code.attrs(sx(styles.code)).children("theme"), " to ", h.code.attrs(sx(styles.code)).children("createAppTheme"), " or Native’s ", h.code.attrs(sx(styles.code)).children("ThemeProvider"), ".",
										),
									download(sharedFileName, shared, "text/typescript", "Download"),
								),
								CodeBlock(h, { key: "theme", props: { source: shared, label: sharedFileName, numbered: true, fold: 0 } }),
							]
							: tab === "stylex"
							? [
								h.div.attrs(sx(styles.between)).children(
									changedGroups(tokens).length === 0
										? h.p.attrs(sx(styles.exportLead)).children("This is the default theme, so there’s nothing to override yet. Change something and it shows here.")
										: h.p.attrs(sx(styles.exportLead)).children(
										"Web only, set when the app builds. Save as ", h.code.attrs(sx(styles.code)).children(themeFileName), " beside ", h.code.attrs(sx(styles.code)).children("tokens.stylex.ts"), ", then apply ", h.code.attrs(sx(styles.code)).children("theme"), " to your app’s root.",
									),
									download(themeFileName, file, "text/typescript", "Download"),
								),
								CodeBlock(h, { key: "stylex", props: { source: file, label: themeFileName, numbered: true, fold: 0 } }),
							]
							: tab === "css"
							? [
								h.p.attrs(sx(styles.exportLead)).children("Every role as a plain custom property, for a stylesheet or another framework."),
								CodeBlock(h, { key: "css", props: { source: cssVariables(themeValuesOf(tokens, model.spec)), label: "CSS variables", lang: "css", fold: 0 } }),
							]
							: tab === "source"
							? [
								h.p.attrs(sx(styles.exportLead)).children("Maintaining a fork of the token set? Add this to tokens/source.ts and run bun run tokens to regenerate the themes and the design-token JSON."),
								CodeBlock(h, { key: "source", props: { source: sourceEntry(tokens), label: "tokens/source.ts entry", fold: 0 } }),
							]
							: h.ol.attrs(sx(styles.steps)).children(
								h.li.attrs(sx(styles.step)).children(
									h.span.children("Download the theme as a registry item."),
									h.div.children(download(registryFileName, item, "application/json", registryFileName)),
								),
								h.li.attrs(sx(styles.step)).children(
									h.span.children("From your app’s folder, add the token set and the theme. The theme lands beside the tokens."),
									CodeBlock(h, { key: "install", props: { source: installCommand, label: "install command", lang: "sh", fold: 0 } }),
								),
								h.li.attrs(sx(styles.step)).children(
									h.span.children("Apply it where your app renders: the same object on the web and on Native."),
									CodeBlock(h, { key: "apply", props: { source: applyShared, label: "apply the theme", fold: 0 } }),
								),
								h.li.attrs(sx(styles.step)).children(
									h.span.children("Share or reopen it from this link."),
									CodeBlock(h, { key: "link", props: { source: link, label: "theme link", lang: "sh", fold: 0 } }),
								),
							),
					),
			})),
		],
	})
}

export const ThemeEditor = ThemeEditorDef.make({
	init: () => initialModel,
	// ⌘Z and ⌘⇧Z (Ctrl elsewhere) undo and redo, except while typing, where they edit the text
	subscriptions: () => [
		HtmlSubscription.onDocument("keydown", ({ key, meta, ctrl, shift, alt, editable, composing }) => {
			if (editable || composing || alt || !(meta || ctrl)) return undefined
			if (key.toLowerCase() === "z") return shift ? M.RequestedRedo() : M.RequestedUndo()
			return ctrl && !meta && key.toLowerCase() === "y" ? M.RequestedRedo() : undefined
		}),
	],
	update: ($, message: ThemeEditorMessage) => {
		const model = $.model
		const commit = (next: ThemeSpec, extra: Partial<ThemeEditorModel> = {}) => {
			const result = committed(model, next)
			const step = $.set({ ...result.model, ...extra })
			return result.saved ? step.run(save(next)) : step
		}
		const change = (next: ThemeSpec, isLive: boolean) => (isLive ? moved(model, next) : commit(next))
		const notify = (base: ThemeEditorModel, text: string) => {
			const { model: next, id } = noticed(base, text)
			return $.set(next).run(WaitBeforeClearNotice.make({ id }))
		}
		switch (message._tag) {
			case "PickedPreset": {
				const found = presets.find((p) => p.id === message.preset)
				if (found === undefined || sameSpec(found.spec, model.spec)) return model
				const result = committed(model, found.spec)
				const { model: next, id } = noticed({ ...result.model, editing: null }, `${found.label} applied. Undo to go back.`)
				return $.set(next).run(save(found.spec)).run(WaitBeforeClearNotice.make({ id }))
			}
			case "PickedLanguage": {
				const found = languagePresets.find((p) => p.id === message.language)
				if (found === undefined || sameSpec(found.spec, model.spec)) return model
				const result = committed(model, found.spec)
				const { model: next, id } = noticed({ ...result.model, editing: null }, `${found.label} applied. Undo to go back.`)
				return $.set(next).run(save(found.spec)).run(WaitBeforeClearNotice.make({ id }))
			}
			case "PickedChoice": {
				const decoded = message.field === "serif" ? Schema.decodeUnknownOption(SerifChoice)(message.value)
					: message.field === "elevation" ? Schema.decodeUnknownOption(ElevationStyle)(message.value)
					: Schema.decodeUnknownOption(CurveChoice)(message.value)
				return Option.match(decoded, { onNone: () => model, onSome: (value) => commit({ ...model.spec, [message.field]: value }) })
			}
			case "PickedShow": return { ...model, show: message.show }
			case "PickedApp": return { ...model, app: message.app }
			case "PickedGray": return commit(withGray(model.spec, message.gray))
			case "PickedFont":
				return Option.match(Schema.decodeUnknownOption(FontChoice)(message.font), {
					onNone: () => model,
					onSome: (choice) => commit({ ...model.spec, font: choice }),
				})
			case "ClickedColor": return { ...model, editing: sameTarget(model.editing, message.target) ? null : message.target }
			case "RequestedPickerColor": {
				const hex = normalizeHex(message.color.slice(0, 7))
				return hex === null ? model : change(applyColor(model.spec, message.target, hex), message.live)
			}
			case "ClickedAutoDarkAccent": return commit({ ...withoutOverride(model.spec, "accent", "dark"), accentDark: null })
			case "ClickedResetStatus": return commit({ ...model.spec, status: { ...model.spec.status, [message.key]: null } })
			case "ClickedResetToken": return commit(withoutOverride(model.spec, message.token, message.mode))
			case "MovedSlider": return moved(model, { ...model.spec, [message.field]: clampField(message.field, message.value) })
			case "CommittedSlider": return commit({ ...model.spec, [message.field]: clampField(message.field, message.value) })
			case "RequestedScrubberValue": return change({ ...model.spec, [message.field]: clampField(message.field, message.value) }, message.live)
			case "ClickedFix": return commit(applyColor(model.spec, { _tag: "Token", token: message.token, mode: message.mode }, message.value)).run(focusSummary)
			case "ClickedFixAll": return commit(fixedAll(model.spec)).run(focusSummary)
			case "ToggledAllChecks": return { ...model, allChecks: !model.allChecks }
			case "ToggledModes": return { ...model, modes: !model.modes, editing: model.editing?._tag === "Token" ? null : model.editing }
			case "RequestedUndo": {
				const previous = model.undo.at(-1)
				if (previous === undefined) return model
				return $.set({ ...model, spec: previous, before: null, undo: model.undo.slice(0, -1), redo: [...model.redo, model.spec] }).run(save(previous))
			}
			case "RequestedRedo": {
				const next = model.redo.at(-1)
				if (next === undefined) return model
				return $.set({ ...model, spec: next, before: null, redo: model.redo.slice(0, -1), undo: [...model.undo, model.spec] }).run(save(next))
			}
			case "ClickedReset": return commit(defaultSpec, { editing: null })
			case "PickedView": return { ...model, view: message.view }
			case "ChangedLayout": return { ...model, narrow: message.narrow, sheet: message.narrow && model.sheet }
			case "RequestedOpenSheet": return { ...model, sheet: true }
			case "RequestedCloseSheet": return { ...model, sheet: false, editing: null }
			case "ClickedExport": return { ...model, exporting: true, sheet: false }
			case "RequestedCloseExport": return { ...model, exporting: false }
			case "PickedExportTab": return { ...model, exportTab: message.tab }
			case "ClickedCopyLink": return $.run(CopyLink.make({ code: encodeSpec(model.spec) }))
			case "CompletedCopyLink":
				return notify(model, message.copied ? "Link copied. It opens this theme." : "Couldn’t copy. Copy the address bar instead.")
			case "ClickedDownload": return $.run(DownloadFile.make({ name: message.name, text: message.text, kind: message.kind }).pipe(Command.asNoop))
			case "LoadedSavedTheme":
				return Option.match(decodeSpec(message.code), {
					onNone: () => (message.from === "link" ? notify(model, "That theme link is broken. Showing the default theme.") : model),
					onSome: (spec) => $.set({ ...model, spec, undo: [], redo: [], before: null }).run(save(spec)),
				})
			case "CompletedNoticeDelay": return model.notice?.id === message.id ? { ...model, notice: null } : model
		}
	},
	view: (h, model) => {
		const tokens = deriveTokens(model.spec)
		const report = contrastReport(tokens)
		const vars = customProperties(tokens)
		const language = languagePresets.find((p) => p.id === languageOf(model.spec))
		const sheetValues = themeValuesOf(tokens, model.spec, language === undefined || language.id === "default" ? "Your theme" : language.label)
		const href = fonts[model.spec.font].href
		const notice = h.p.attrs({ role: "status", "aria-live": "polite", ...sx(styles.notice) }).children(model.notice?.text ?? "")
		const stage = (mode: "light" | "dark") =>
			h.div.key(mode).attrs(sx(styles.stageWrap, model.view !== "both" && model.view !== mode && styles.hidden)).children(
				h.h2.attrs(sx(styles.stageLabel)).children(mode === "light" ? "Light" : "Dark"),
				model.show === "app"
					? h.div.attrs({ "data-theme-stage": mode, ...sx(scheme[mode], styles.stage, styles.stageApp) }).children(
						h.div.attrs(sx(styles.appBox)).children(
							h.iframe
								.key(`app-${model.app}-${mode}`)
								.attrs({ src: `/blocks/${model.app}/preview`, title: `${apps[model.app]}, ${mode}`, loading: "lazy", tabindex: "-1", ...sx(styles.appFrame) })
								.onMount(ApplyThemeToApp({ vars, href, mode })),
						),
					)
					: h.div
					.attrs({ "data-theme-stage": mode, ...sx(scheme[mode], styles.stage) })
					.onMount(ApplyTheme({ vars, href }))
					.children(
						model.show === "sheet"
							? SpecSheet(h, {
								values: sheetValues,
								mode,
								signature: ThemeSignature(h, { key: `${mode}:${sheetValues.signature}`, props: { signature: sheetValues.signature } }),
							})
							: ThemeGallery(h, { key: mode, props: { scheme: mode } }),
					),
			)
		return h.div.attrs(sx(styles.page)).onMount(WatchLayout({})).children(
			model.narrow
				? null
				: h.aside.attrs({ "aria-label": "Theme controls", ...sx(styles.aside) }).children(
					h.div.attrs(sx(styles.asideHead)).children(h.h2.attrs(sx(styles.asideTitle)).children("Customize"), History(h, model)),
					h.div.attrs(sx(styles.scroll)).children(Controls(h, model, tokens, report)),
					h.div.attrs(sx(styles.footer)).children(ExportButtons(h), notice),
				),
			h.div.attrs(sx(styles.main)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.div.onMount(ReadSavedTheme({})).children(
						h.h1.attrs(sx(styles.title)).children("Themes"),
						h.p.attrs(sx(styles.lede)).children("Start from a design language, then set your brand’s colors, type, shape, density and motion. Every screen and the spec sheet follow, in light and dark. Export one theme for the web and Native when it looks right."),
					),
					SegmentedControl(h, {
						key: "show",
						label: "Show",
						size: "sm",
						value: model.show,
						options: [
							{ value: "screens", label: "Screens" },
							{ value: "app", label: "App" },
							{ value: "sheet", label: "Spec sheet" },
						],
						onChange: (value) => M.PickedShow({ show: value === "sheet" || value === "app" ? value : "screens" }),
					}),
					model.show === "app"
						? Select(h, { size: "sm", style: styles.appPick }).attrs({ "aria-label": "App", value: model.app }).on("change", ({ value }) => (isApp(value) ? M.PickedApp({ app: value }) : undefined)).children(
							Object.entries(apps).map(([value, label]) => h.option.key(value).attrs({ value, selected: value === model.app ? "" : undefined }).children(label)),
						)
						: null,
					SegmentedControl(h, {
						key: "view",
						label: "Preview",
						size: "sm",
						value: model.view,
						options: [
							{ value: "both", label: "Both" },
							{ value: "light", label: "Light" },
							{ value: "dark", label: "Dark" },
						],
						onChange: (value) => M.PickedView({ view: value === "light" || value === "dark" ? value : "both" }),
					}),
				),
				h.div.attrs(sx(styles.stagesFrame)).children(
					h.div.attrs(sx(styles.stages, model.view === "both" && model.show === "screens" ? styles.stagesBoth : styles.stagesOne)).children(stage("light"), stage("dark")),
				),
			),
			h.div.attrs(sx(styles.bar)).children(
				model.narrow
					? Sheet(h, {
						key: "controls",
						open: model.sheet,
						side: "bottom",
						title: "Customize theme",
						onOpenChange: (open) => (open ? M.RequestedOpenSheet() : M.RequestedCloseSheet()),
						trigger: (sheet) => sheet.trigger(h.button).attrs(sx(...buttonStyle({ tone: "primary" }))).children("Customize"),
						children: [History(h, model), Controls(h, model, tokens, report, true), notice],
						footer: ExportButtons(h),
						style: styles.sheet,
					})
					: Button(h, { tone: "primary" }).disabled(true).children("Customize"),
				Button(h, { emphasis: "outline" }).attrs({ "aria-haspopup": "dialog" }).on("click", M.ClickedExport()).children("Export"),
				// always in the bar (which only shows on a narrow window), so the server-rendered bar has its height
				model.sheet ? null : notice,
			),
			ExportDialog(h, model, tokens),
		)
	},
})
