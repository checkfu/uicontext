import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { starters } from "../../scripts/starters.ts"
import { Tabs } from "../../src/Tabs.ts"
import { SegmentedControl } from "../../src/SegmentedControl.ts"
import { sx } from "../../src/Sx.ts"
import { ThemeSignature } from "../../src/ThemeSignature.ts"
import { ThemeSpec, typeStyle } from "../../src/ThemeSpec.ts"
import * as themeStyles from "../../src/themes.stylex.ts"
import { type ThemeName, themeNames, themeValues } from "../../src/themeValues.ts"
import { tint } from "../../src/tints.stylex.ts"
import { color, corner, elevation, font, motion, signal, space, stroke } from "../../src/tokens.stylex.ts"
import { templateThemes } from "../../tokens/source.ts"
import { blockHref } from "./BlockCatalog.ts"
import { CodeBlock } from "./CodeBlock.ts"
import { installCommand } from "./components.ts"
import { CommandBlock } from "./Docs.ts"
import { PageActions } from "./PageActions.ts"
import { SmallPhone } from "./Phone.ts"
import { prose } from "./prose.ts"
import { cssVariables, styleXUsage, tokensJson } from "./theme-editor/exports.ts"
import { languagePresets } from "./theme-editor/languages.ts"
import { encodeSpec } from "./theme-editor/spec.ts"
import { previewThemes } from "./Themes.ts"

// The design languages on the site: a gallery of the eight, and one page per language with its full
// spec sheet, its signature piece working, and its tokens to copy.

export const ThemeSlug = Schema.Literals(themeNames as unknown as readonly [ThemeName, ...Array<ThemeName>])
export const themeHref = (name: ThemeName) => `/themes/${name}`
export const editorHref = "/themes/editor"

/** The templates a language is the default of, by title. */
const templatesOf = (name: ThemeName) =>
	Object.entries(templateThemes).flatMap(([slug, theme]) => (theme === name && starters[slug] !== undefined ? [{ slug, title: starters[slug]!.title }] : []))

const signatureLabels: Readonly<Record<string, string>> = {
	"command-menu": "Command menu",
	"status-row": "Deployment rows",
	"balance-card": "Balance card",
	"slash-menu": "Slash menu",
	"chat-composer": "Chat composer",
	"query-panel": "Query panel",
	launcher: "Launcher",
	"task-card": "Agent task card",
}

const schemeOf = (name: ThemeName) => {
	const value = themeValues[name].scheme
	return value === "dark" ? themeStyles.scheme.dark : value === "light" ? themeStyles.scheme.light : themeStyles.scheme.system
}

const styles = stylex.create({
	page: { display: "grid", gap: space.xxl, maxInlineSize: "1200px", marginInline: "auto", paddingInline: { default: space.xxl, "@media (max-width: 639px)": space.lg }, paddingBlock: space.xxl, minWidth: 0 },
	intro: { display: "grid", gap: space.md, maxInlineSize: "62ch" },
	title: { margin: 0, color: color.fg },
	installs: { display: "grid", gap: space.md, maxInlineSize: "42rem", marginBlockStart: space.sm },
	install: { display: "grid", gap: space.xs },
	installLabel: { margin: 0, color: color.muted, fontSize: font.sm },
	links: { display: "flex", flexWrap: "wrap", gap: space.md, alignItems: "center" },
	link: {
		display: "inline-flex",
		alignItems: "center",
		minBlockSize: "32px",
		paddingInline: space.lg,
		borderRadius: corner.pill,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		color: color.fg,
		textDecoration: "none",
		fontSize: font.sm,
		fontWeight: 500,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transform: { default: null, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: "2px",
	},
	grid: { display: "grid", gap: space.xl, gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))" },
	own: { display: "grid", gap: space.xxl, alignItems: "center", gridTemplateColumns: { default: "minmax(0, 1fr)", "@media (min-width: 900px)": "minmax(0, 1fr) auto" }, marginBlockStart: space.xxl },
	ownPhone: { display: "grid", justifyItems: "center" },
	item: { display: "grid", minWidth: 0 },
	// a card is the language itself: its canvas, its type, its corners and its lift
	card: {
		display: "grid",
		gap: space.lg,
		alignContent: "start",
		padding: space.xl,
		minWidth: 0,
		borderRadius: corner.modal,
		backgroundColor: color.app,
		color: color.fg,
		boxShadow: elevation.card,
		textDecoration: "none",
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "translateY(-2px)" }, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: "3px",
	},
	cardHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.md, minWidth: 0 },
	cardName: { margin: 0 },
	cardSummary: { margin: 0, color: color.muted },
	meta: { color: color.muted, whiteSpace: "nowrap" },
	strip: { display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr)) repeat(4, 12px)", gap: space.xs, alignItems: "stretch", blockSize: "40px" },
	chip: { borderRadius: corner.tag, boxShadow: `inset 0 0 0 1px ${tint.fgSoft}` },
	fill: (value: string) => ({ backgroundColor: value }),
	signal: { borderRadius: corner.pill },
	specimen: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md, minWidth: 0 },
	sample: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	tags: { display: "flex", flexWrap: "wrap", gap: space.xs },
	tag: { paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.hover, color: color.fg },

	detailBar: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: space.lg },
	sheet: { borderRadius: corner.modal, overflow: "hidden", boxShadow: `0 0 0 1px ${color.line}` },
	use: { display: "grid", gap: space.lg, minWidth: 0 },
	sectionTitle: { margin: 0, fontSize: font.xl, fontWeight: 600, color: color.fg },
	paragraph: { margin: 0, color: color.muted, maxInlineSize: "62ch" },
	panel: { display: "grid", gap: space.md, paddingBlockStart: space.md, minWidth: 0 },
	others: { display: "flex", flexWrap: "wrap", gap: space.sm },
	dot: { inlineSize: "10px", blockSize: "10px", borderRadius: "50%", flexShrink: 0 },
	other: { gap: space.sm },
})

const Swatches = <M>(h: Html.H<M>) =>
	h.div.attrs({ "aria-hidden": "true", ...sx(styles.strip) }).children(
		[color.app, color.sidebar, color.panel, signal.accent, color.fg].map((value, i) => h.span.key(String(i)).attrs(sx(styles.chip, styles.fill(value)))),
		[signal.success, signal.warning, signal.danger, signal.info].map((value, i) => h.span.key(`s${i}`).attrs(sx(styles.chip, styles.signal, styles.fill(value)))),
	)

const Card = <M>(h: Html.H<M>, name: ThemeName) => {
	const values = themeValues[name]
	const templates = templatesOf(name)
	return h.a.key(name).attrs({ href: themeHref(name), "data-theme-card": name, ...sx(...previewThemes[name], schemeOf(name), styles.card) }).children(
		h.div.attrs(sx(styles.cardHead)).children(
			h.h2.attrs(sx(styles.cardName, typeStyle("pageTitle"))).children(values.label),
			h.span.attrs(sx(styles.meta, typeStyle("meta"))).children(values.scheme === "dark" ? "Dark first" : values.scheme === "light" ? "Light first" : "Light and dark"),
		),
		h.p.attrs(sx(styles.cardSummary, typeStyle("body"))).children(values.summary),
		Swatches(h),
		h.div.attrs(sx(styles.specimen)).children(
			h.span.attrs(sx(styles.sample, typeStyle("figure"))).children("$48,210"),
			h.span.attrs(sx(styles.meta, typeStyle("meta"))).children(signatureLabels[values.signature] ?? values.signature),
		),
		templates.length === 0 ? h.span.attrs(sx(styles.meta, typeStyle("meta"))).children("For command surfaces") : h.div.attrs(sx(styles.tags)).children(
			templates.map((t) => h.span.key(t.slug).attrs(sx(styles.tag, typeStyle("meta"))).children(t.title)),
		),
	)
}

/** The nine design languages, each card drawn in its own language. */
export const ThemesGallery = Html.component({ name: "ThemesGallery", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.intro)).children(
				h.h1.attrs(sx(prose.title, styles.title)).children("Themes"),
				h.p.attrs(sx(prose.lede)).children(
					"Nine design languages, each with its own type, shape and motion. Every component follows the one you pick.",
				),
				h.div.attrs(sx(styles.links)).children(h.a.attrs({ href: editorHref, ...sx(styles.link) }).children("Make your own in the editor")),
				// the tokens and themes, and the spec sheet that shows one: what used to be their component pages
				h.div.attrs(sx(styles.installs)).children(
					h.div.attrs(sx(styles.install)).children(
						h.p.attrs(sx(styles.installLabel)).children("The tokens and themes"),
						CommandBlock(h, installCommand("themes"), "Copy the themes install command"),
					),
					h.div.attrs(sx(styles.install)).children(
						h.p.attrs(sx(styles.installLabel)).children("A sheet that shows a theme, as on these pages"),
						CommandBlock(h, installCommand("theme-spec"), "Copy the theme spec install command"),
					),
				),
			),
			h.div.attrs({ role: "list", "aria-label": "Design languages", ...sx(styles.grid) }).children(
				themeNames.map((name) => h.div.key(name).attrs({ role: "listitem", ...sx(styles.item) }).children(Card(h, name))),
			),
			h.section.attrs({ "aria-labelledby": "own-theme", ...sx(styles.own) }).children(
				h.div.attrs(sx(styles.intro)).children(
					h.h2.attrs({ id: "own-theme", ...sx(prose.sectionTitle) }).children("Your own accent and feel"),
					h.p.attrs(sx(prose.paragraph)).children(
						"A theme is one object for the web and Native: your accent, and any token you change. Pass it to createAppTheme in the browser and to ThemeProvider on a phone. It lays over the language you pick.",
					),
					CodeBlock(h, { key: "own-theme", props: { source: ownTheme, label: "src/brand.ts", fold: 0 } }),
				),
				h.div.attrs(sx(styles.ownPhone)).children(SmallPhone(h, "themes")),
			),
		),
})

const ownTheme = `export const brand = defineTheme({
  accent: { light: "#0f766e", dark: "#5eead4" },
  corner: { control: "14px", card: "20px" },
})

// web
h.div.attrs(themeAttrs(createAppTheme(brand))).children(app)

// Native
ThemeProvider(h, { props: { theme: brand }, view: (t) => screens })`

const Mode = Schema.Literals(["light", "dark"])
const ExportTab = Schema.Literals(["stylex", "css", "json"])

const ThemePageMessage = UiSchema.TaggedEnum({ PickedMode: { mode: Mode }, PickedTab: { tab: ExportTab } })

/** One design language: its sheet in light or dark, its signature working, and its tokens to copy. */
export const ThemePage = Html.component({
	name: "ThemePage",
	props: Schema.Struct({ name: ThemeSlug }),
	model: Schema.Struct({ mode: Mode, tab: ExportTab }),
	message: ThemePageMessage,
}).make({
	init: ({ props }) => ({ mode: themeValues[props.name].scheme === "dark" ? "dark" : "light", tab: "stylex" }),
	update: {
		PickedMode: ($, { mode }) => $.evolve({ mode }),
		PickedTab: ($, { tab }) => $.evolve({ tab }),
	},
	view: (h, model) => {
		const { name } = h.props
		const values = themeValues[name]
		const templates = templatesOf(name)
		const preset = languagePresets.find((p) => p.id === name)
		const note = templates.length === 0 ? "Every template can wear it." : `The ${templates.map((t) => t.title).join(" and ")} ${templates.length === 1 ? "template starts" : "templates start"} in it.`
		return h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.detailBar)).children(
				h.div.attrs(sx(styles.links)).children(
					h.a.attrs({ href: "/themes", ...sx(styles.link) }).children("← All themes"),
					preset === undefined ? null : h.a.attrs({ href: `${editorHref}?theme=${encodeSpec(preset.spec)}`, ...sx(styles.link) }).children("Edit a copy"),
					...templates.map((t) => h.a.key(t.slug).attrs({ href: blockHref(t.slug), ...sx(styles.link) }).children(`See it in ${t.title}`)),
				),
				h.div.attrs(sx(styles.links)).children(
					PageActions(h, themeHref(name)),
					SegmentedControl(h, {
						key: "mode",
						label: "Scheme",
						size: "sm",
						value: model.mode,
						options: [{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }],
						onChange: (value) => ThemePageMessage.PickedMode({ mode: value === "dark" ? "dark" : "light" }),
					}),
				),
			),
			h.div.attrs(sx(styles.sheet)).children(
				ThemeSpec(h, {
					values,
					mode: model.mode,
					theme: previewThemes[name],
					note,
					headingLevel: 1,
					signature: ThemeSignature(h, { key: name, props: { signature: values.signature } }),
				}),
			),
			h.section.attrs({ "aria-labelledby": "use-theme", ...sx(styles.use) }).children(
				h.h2.attrs({ id: "use-theme", ...sx(styles.sectionTitle) }).children(`Use ${values.label}`),
				h.p.attrs(sx(styles.paragraph)).children("Apply the StyleX themes to your app’s root, or copy the roles as CSS variables or JSON for anything else."),
				Tabs(h, {
					label: "Export as",
					value: model.tab,
					items: [
						{ value: "stylex", label: "StyleX" },
						{ value: "css", label: "CSS variables" },
						{ value: "json", label: "Tokens (JSON)" },
					],
					onChange: (tab) => ThemePageMessage.PickedTab({ tab }),
					panel: (tab) =>
						h.div.attrs(sx(styles.panel)).children(
							tab === "stylex"
								? CodeBlock(h, { key: `stylex-${name}`, props: { source: styleXUsage(name), label: `${values.label} StyleX usage`, fold: 0 } })
								: tab === "css"
								? CodeBlock(h, { key: `css-${name}`, props: { source: cssVariables(values), label: `${values.label} CSS variables`, lang: "css", fold: 24 } })
								: CodeBlock(h, { key: `json-${name}`, props: { source: tokensJson(values), label: `${values.label} tokens`, lang: "json", fold: 24 } }),
						),
				}),
			),
			h.nav.attrs({ "aria-label": "Other themes", ...sx(styles.others) }).children(
				themeNames.filter((other) => other !== name).map((other) =>
					h.a.key(other).attrs({ href: themeHref(other), ...sx(styles.link, styles.other) }).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, styles.fill(themeValues[other].signal.accent.light)) }),
						themeValues[other].label,
					),
				),
			),
		)
	},
})
