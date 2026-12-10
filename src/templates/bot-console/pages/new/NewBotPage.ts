import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import * as Agent_ from "../../../../agent/Agent.ts"
import { Checkbox } from "../../../../Checkbox.ts"
import { Outcome, pending, pendingOf, refusalOf, refused } from "../../../../domain/Outcome.ts"
import { FormField, Input, Textarea } from "../../../../FormControls.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { Persona, PersonaAvatar, personaColors, personaShapes } from "../../../../Persona.ts"
import { scheduleSentence } from "../../../../ScheduledTasks.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, tracking, weight, state } from "../../../../tokens.stylex.ts"
import { FrameIcon } from "../../../../AppFrame.ts"
import { BotDraft, connections, draftFrom, parseSchedule, tools } from "../../domain/Bot.ts"
import { BotsRoute } from "../../routes.ts"
import { BotsLive } from "../../services/Bots.ts"
import { suggestions } from "../../services/seed.ts"
import { localeSource } from "../../../../Locale.ts"
import { CreateBot } from "../../writes.ts"
import { AsyncResult } from "effect/reactivity"
import { EmptyState } from "../../../../States.ts"
import { CREATE_NEXT, createRefusal } from "../../policy.ts"
import { WatchPolicy } from "../../queries/Policy.ts"
import { policyHref } from "../../routes.ts"

// `/new`: make a bot from one sentence. Say what it does, when and where; the page drafts the bot
// (its name, face, role, instructions, schedule, tools, connections and channels) and shows it to
// check and edit before it exists. Tools that act outside ask first. The bot opens into its
// conversation, where it says hello and when it runs first.

export const NewBotPageMessage = UiSchema.TaggedEnum({
	ChangedSentence: { sentence: Schema.String },
	PickedSuggestion: { sentence: Schema.String },
	SubmittedSentence: {},
	/** an agent's shortcut: draft a bot from a sentence */
	RequestedDraft: { sentence: Schema.String },
	ClickedEditSentence: {},
	ChangedName: { name: Schema.String },
	PickedRole: { role: Schema.String },
	ChangedInstructions: { instructions: Schema.String },
	UpdatedSchedule: { schedule: Schema.String },
	ChangedWhere: { where: Schema.String },
	ToggledTool: { tool: Schema.String, on: Schema.Boolean },
	ToggledConnection: { connection: Schema.String, on: Schema.Boolean },
	ClickedNextFace: {},
	SubmittedDraft: {},
	SucceededCreateBot: { bot: Schema.String },
	FailedCreateBot: { reason: Schema.String },
})

const fine = "@media (hover: hover) and (pointer: fine)"
const phone = "@container new-bot (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "new-bot", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	page: { display: "flex", flexDirection: "column", gap: space.xl, width: "100%", maxWidth: 640, marginInline: "auto", boxSizing: "border-box",
		paddingInline: { default: space.xxl, [phone]: space.lg }, paddingBlock: { default: 40, [phone]: space.lg } },
	lead: { display: "flex", flexDirection: "column", gap: space.xs },
	h2: { margin: 0, fontSize: { default: font.xxl, [phone]: font.xl }, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	sentence: { minHeight: 120, fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" }, lineHeight: leading.body },
	suggestions: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	suggestion: {
		display: "flex", flexDirection: "column", gap: space.xxs, width: "100%", padding: space.md, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		backgroundColor: { default: color.panel, [fine]: { default: color.panel, ":hover": color.hover } }, color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	suggestionLabel: { fontSize: font.sm, fontWeight: weight.semibold },
	suggestionText: { fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	label: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	actions: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.sm, flexWrap: "wrap" },
	button: {
		display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 }, paddingInline: space.lg, borderRadius: corner.pill,
		borderWidth: stroke.control, borderStyle: "solid", borderColor: color.line, backgroundColor: { default: color.panel, [fine]: { default: color.panel, ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap, opacity: { default: 1, ":disabled": state.disabled },
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	primary: { borderColor: color.fg, backgroundColor: { default: color.fg, [fine]: { default: color.fg, ":hover": color.fg } }, color: color.panel },
	// the bot as it will look: face, name, role and when it runs
	card: { display: "flex", alignItems: "center", gap: space.lg, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.raised },
	face: { position: "relative", flexShrink: 0, padding: 0, borderWidth: 0, borderRadius: corner.pill, backgroundColor: "transparent", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "transform", transitionDuration: motion.fast, transform: { default: "none", ":active": `scale(${motion.press})` } },
	faceBadge: { position: "absolute", insetBlockEnd: -2, insetInlineEnd: -2, display: "grid", placeItems: "center", width: 20, height: 20, borderRadius: corner.pill,
		backgroundColor: color.panel, color: color.muted, boxShadow: `0 0 0 ${stroke.hairline} ${color.line}` },
	cardText: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	cardName: { fontSize: font.lg, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	cardMeta: { color: color.muted, fontSize: font.sm },
	section: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, borderWidth: 0, minWidth: 0 },
	form: { display: "flex", flexDirection: "column", gap: space.lg },
	legend: { padding: 0, marginBottom: space.sm, color: color.fg, fontSize: font.sm, fontWeight: weight.semibold },
	twoUp: { display: "grid", gridTemplateColumns: { default: "1fr 1fr", [phone]: "1fr" }, gap: space.lg },
	checks: { display: "grid", gridTemplateColumns: { default: "1fr 1fr", [phone]: "1fr" }, gap: space.sm },
	check: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0 },
	asks: { color: color.warning, fontSize: font.xs, fontWeight: weight.medium, whiteSpace: "nowrap" },
	parsed: { margin: 0, display: "flex", alignItems: "center", gap: space.xs, color: color.success, fontSize: font.sm },
	unparsed: { color: color.warning },
	none: { color: color.muted },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

const NewBotPageProps = Schema.Struct({ sidebarId: Schema.String })
const NewBotPageModel = Schema.Struct({
	sentence: Schema.String,
	/** the draft to check, once the sentence is read */
	reviewing: Schema.Boolean,
	name: Schema.String,
	persona: Persona,
	role: Schema.String,
	instructions: Schema.String,
	schedule: Schema.String,
	where: Schema.String,
	tools: Schema.Array(Schema.String),
	connections: Schema.Array(Schema.String),
	outcome: Schema.NullOr(Outcome),
})
type NewBotPageModel = typeof NewBotPageModel.Type

const PageAgent = Agent_.contract({
	component: "NewBotPage",
	message: NewBotPageMessage,
	id: () => "bot-console-new-bot",
	label: () => "New bot",
	snapshot: {
		schema: Schema.Struct({ reviewing: Schema.Boolean, name: Schema.String, role: Schema.String, schedule: Schema.String, tools: Schema.Array(Schema.String) }),
		from: (model: NewBotPageModel) => ({ reviewing: model.reviewing, name: model.name, role: model.role, schedule: model.schedule, tools: model.tools }),
	},
	actions: {
		RequestedDraft: { description: "Draft a bot from one sentence: what it does, when, and where. The person checks the draft." },
		UpdatedSchedule: { description: "Change the draft's schedule in words, such as 'every weekday at 9 AM'; empty for none" },
		SubmittedDraft: { description: "Create the drafted bot", consequential: true },
	},
})

/** The schedule a draft's words ask for, or why they don't make one. */
const readSchedule = (text: string) => {
	if (text.trim() === "") return { _tag: "None" as const }
	const schedule = parseSchedule(text)
	return schedule === undefined ? { _tag: "Unread" as const } : { _tag: "Read" as const, schedule }
}

const fromSentence = (model: NewBotPageModel, sentence: string): NewBotPageModel => {
	const draft = draftFrom(sentence)
	return {
		...model, sentence, reviewing: true, outcome: null,
		name: draft.name, persona: draft.persona, role: draft.role, instructions: draft.instructions,
		schedule: draft.schedule === null ? "" : scheduleSentence(draft.schedule), where: draft.where.join(", "),
		tools: draft.tools, connections: draft.connections,
	}
}

const toggle = (all: ReadonlyArray<string>, id: string, on: boolean) => (on ? [...all.filter((x) => x !== id), id] : all.filter((x) => x !== id))

export const NewBotPageNoDeps = Html.component({
	name: "NewBotPage",
	props: NewBotPageProps,
	model: NewBotPageModel,
	message: NewBotPageMessage,
	reads: { locale: localeSource },
	// a member the workspace's policy keeps from creating bots is told so before they write anything
	queries: { policy: { query: WatchPolicy, args: () => ({}) } },
	restore: (model) => ({ ...model, outcome: null }),
}).make({
	init: () => ({
		sentence: "", reviewing: false, name: "", persona: { shape: "circle", color: "gray" }, role: "", instructions: "", schedule: "", where: "",
		tools: [], connections: [], outcome: null,
	}),
	subscriptions: ($) => [PageAgent($)],
	update: {
		ChangedSentence: ($, { sentence }) => $.evolve({ sentence }),
		PickedSuggestion: ($, { sentence }) => fromSentence($.model, sentence),
		SubmittedSentence: ($) => ($.model.sentence.trim() === "" ? $.model : fromSentence($.model, $.model.sentence)),
		RequestedDraft: ($, { sentence }) => (sentence.trim() === "" ? $.model : fromSentence($.model, sentence)),
		ClickedEditSentence: ($) => $.evolve({ reviewing: false, outcome: null }),
		ChangedName: ($, { name }) => $.evolve({ name }),
		PickedRole: ($, { role }) => $.evolve({ role }),
		ChangedInstructions: ($, { instructions }) => $.evolve({ instructions }),
		UpdatedSchedule: ($, { schedule }) => $.evolve({ schedule }),
		ChangedWhere: ($, { where }) => $.evolve({ where }),
		ToggledTool: ($, { tool, on }) => $.evolve({ tools: (all) => toggle(all, tool, on) }),
		ToggledConnection: ($, { connection, on }) => $.evolve({ connections: (all) => toggle(all, connection, on) }),
		// the next face along: the next color, and every third color a new shape
		ClickedNextFace: ($) => $.evolve({
			persona: (p) => {
				const c = (personaColors.indexOf(p.color) + 1) % personaColors.length
				const s = (personaShapes.indexOf(p.shape) + (c % 3 === 0 ? 1 : 0)) % personaShapes.length
				return { color: personaColors[c]!, shape: personaShapes[s]! }
			},
		}),
		SubmittedDraft: ($) => {
			const m = $.model
			if (pendingOf(m.outcome) !== null) return m
			const schedule = readSchedule(m.schedule)
			if (schedule._tag === "Unread") return $.evolve({ outcome: refused("create", "Give the schedule a time, like \"every weekday at 9 AM\", or leave it empty.") })
			const draft: BotDraft = {
				name: m.name, persona: m.persona, role: m.role, instructions: m.instructions, tools: m.tools, connections: m.connections,
				where: m.where.split(",").map((w) => w.trim()).filter((w) => w !== ""),
				schedule: schedule._tag === "Read" ? schedule.schedule : null,
			}
			return $.evolve({ outcome: pending("create") }).run(CreateBot.make({ draft }).pipe(Command.match({
				onSuccess: ({ id }) => NewBotPageMessage.SucceededCreateBot({ bot: id }),
				onFailure: ({ reason }) => NewBotPageMessage.FailedCreateBot({ reason }),
			})))
		},
		SucceededCreateBot: ($, { bot }) => $.evolve({ outcome: null }).run(Router.push(BotsRoute, BotsRoute.Bot({ params: { bot } })).pipe(Command.asNoop)),
		FailedCreateBot: ($, { reason }) => $.evolve({ outcome: refused("create", reason) }),
	},
	view: (h, model) => {
		const schedule = readSchedule(model.schedule)
		const busy = pendingOf(model.outcome) !== null
		const refusal = refusalOf(model.outcome)
		const write = () => [
			h.div.key("lead").attrs(sx(styles.lead)).children(
				h.h2.attrs(sx(styles.h2)).children("Describe your bot"),
				h.p.attrs(sx(styles.hint)).children("One sentence: what it does, when, and where it reports. You can change everything before it starts."),
			),
			h.form.key("sentence").attrs({ novalidate: "" }).on("submit", NewBotPageMessage.SubmittedSentence(), { preventDefault: true }).children(
				h.div.attrs(sx(styles.section)).children(
					Textarea(h, { style: styles.sentence }).attrs({
						"aria-label": "What should your bot do?", autofocus: "",
						placeholder: "Every weekday at 9, check new support tickets, tag them, and post the urgent ones in #support",
					}).value(model.sentence)
						.on("input", ({ value }) => NewBotPageMessage.ChangedSentence({ sentence: value }))
						.on("keydown", ({ key, meta, ctrl }) => (key === "Enter" && (meta || ctrl) ? NewBotPageMessage.SubmittedSentence() : undefined)),
					h.div.attrs(sx(styles.actions)).children(
						h.button.attrs({ type: "submit", disabled: model.sentence.trim() === "" ? "" : undefined, ...sx(styles.button, styles.primary) }).children(FrameIcon(h, "spark", 14), "Draft the bot"),
					),
				),
			),
			h.section.key("ideas").attrs({ "aria-labelledby": "new-bot-ideas", ...sx(styles.section) }).children(
				h.h3.attrs({ id: "new-bot-ideas", ...sx(styles.label) }).children("Or start from one of these"),
				h.ul.attrs(sx(styles.suggestions)).children(suggestions.map((s) => h.li.key(s.id).children(
					h.button.attrs({ type: "button", ...sx(styles.suggestion) }).on("click", NewBotPageMessage.PickedSuggestion({ sentence: s.sentence })).children(
						h.span.attrs(sx(styles.suggestionLabel)).children(s.label),
						h.span.attrs(sx(styles.suggestionText)).children(s.sentence),
					),
				))),
			),
		]
		const review = () => [
			h.div.key("lead").attrs(sx(styles.lead)).children(
				h.h2.attrs(sx(styles.h2)).children("Check your bot"),
				h.p.attrs(sx(styles.hint)).children(`From: "${model.sentence.trim()}"`),
			),
			h.div.key("card").attrs(sx(styles.card)).children(
				h.button.attrs({ type: "button", "aria-label": "Try another face", title: "Try another face", ...sx(styles.face) }).on("click", NewBotPageMessage.ClickedNextFace()).children(
					PersonaAvatar(h, { persona: model.persona, size: "lg" }),
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.faceBadge) }).children(FrameIcon(h, "spark", 12)),
				),
				h.div.attrs(sx(styles.cardText)).children(
					h.span.attrs(sx(styles.cardName)).children(model.name.trim() === "" ? "Unnamed bot" : model.name),
					h.span.attrs(sx(styles.cardMeta)).children(`${model.role.trim() === "" ? "Assistant" : model.role} · ${schedule._tag === "Read" ? scheduleSentence(schedule.schedule) : "When you message it"}`),
				),
			),
			h.form.key("draft").attrs({ novalidate: "", "aria-label": "Your bot", ...sx(styles.form) }).on("submit", NewBotPageMessage.SubmittedDraft(), { preventDefault: true }).children(
				h.div.attrs(sx(styles.twoUp)).children(
					FormField(h, { id: "bot-name", label: "Name" }, (attrs) =>
						Input(h).attrs({ ...attrs, autocomplete: "off" }).value(model.name).on("input", ({ value }) => NewBotPageMessage.ChangedName({ name: value }))),
					FormField(h, { id: "bot-role", label: "Role" }, (attrs) =>
						Input(h).attrs({ ...attrs, autocomplete: "off", placeholder: "Research" }).value(model.role).on("input", ({ value }) => NewBotPageMessage.PickedRole({ role: value }))),
				),
				FormField(h, { id: "bot-instructions", label: "What it does", description: "Its instructions, in your words." }, (attrs) =>
					Textarea(h).attrs(attrs).value(model.instructions).on("input", ({ value }) => NewBotPageMessage.ChangedInstructions({ instructions: value }))),
				FormField(h, { id: "bot-schedule", label: "Schedule", optional: true, description: "In words, such as \"every weekday at 9 AM\". Leave it empty to run it only when you ask." }, (attrs) =>
					Input(h, { invalid: schedule._tag === "Unread" }).attrs({ ...attrs, autocomplete: "off", placeholder: "Every weekday at 9 AM" }).value(model.schedule)
						.on("input", ({ value }) => NewBotPageMessage.UpdatedSchedule({ schedule: value }))),
				h.p.attrs({ "aria-live": "polite", ...sx(styles.parsed, schedule._tag === "Unread" && styles.unparsed, schedule._tag === "None" && styles.none) }).children(
					schedule._tag === "Read" ? [FrameIcon(h, "clock", 14), scheduleSentence(schedule.schedule)]
						: schedule._tag === "Unread" ? "Add a time, like \"at 9 AM\" or \"each morning\"."
						: "Runs when you message it.",
				),
				FormField(h, { id: "bot-where", label: "Works in", description: "Channels it reads and posts in, split by commas." }, (attrs) =>
					Input(h).attrs({ ...attrs, autocomplete: "off", placeholder: "#ops, Direct messages" }).value(model.where).on("input", ({ value }) => NewBotPageMessage.ChangedWhere({ where: value }))),
				h.fieldset.attrs(sx(styles.section)).children(
					h.legend.attrs(sx(styles.legend)).children("Tools"),
					h.div.attrs(sx(styles.checks)).children(tools.map((t) => h.div.key(t.id).attrs({ title: t.description, ...sx(styles.check) }).children(
						Checkbox(h, { key: `tool-${t.id}`, checked: model.tools.includes(t.id), label: t.name, onToggle: (on) => NewBotPageMessage.ToggledTool({ tool: t.id, on }) }),
						t.asks && h.span.attrs(sx(styles.asks)).children("Asks first"),
					))),
				),
				h.fieldset.attrs(sx(styles.section)).children(
					h.legend.attrs(sx(styles.legend)).children("Connections"),
					h.div.attrs(sx(styles.checks)).children(connections.map((c) => h.div.key(c.id).attrs({ title: c.description, ...sx(styles.check) }).children(
						Checkbox(h, { key: `connection-${c.id}`, checked: model.connections.includes(c.id), label: c.name, onToggle: (on) => NewBotPageMessage.ToggledConnection({ connection: c.id, on }) }),
					))),
				),
				refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusal),
				h.div.attrs(sx(styles.actions)).children(
					h.button.attrs({ type: "button", ...sx(styles.button) }).on("click", NewBotPageMessage.ClickedEditSentence()).children("Edit the sentence"),
					h.button.attrs({ type: "submit", disabled: busy ? "" : undefined, ...sx(styles.button, styles.primary) }).children(busy ? "Creating…" : `Create ${model.name.trim() === "" ? "bot" : model.name.trim()}`),
				),
			),
		]
		const held = AsyncResult.isSuccess(h.queries.policy) ? createRefusal(h.queries.policy.value) : null
		return h.section.attrs({ "aria-labelledby": "new-bot-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "new-bot-title", ...sx(styles.title) }).children("New bot"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.page)).children(
				held !== null
					? EmptyState(h, { title: held, hint: CREATE_NEXT, headingLevel: 2, actions: h.a.attrs({ href: policyHref(), ...sx(styles.button) }).children("See the policy") })
					: model.reviewing ? review() : write(),
			)),
		)
	},
})

export const NewBotPage = NewBotPageNoDeps.pipe(Component.provide(Layer.mergeAll(CreateBot.layer, WatchPolicy.layer).pipe(Layer.provide(BotsLive))))
