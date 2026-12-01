import { Command, Component, Subscription, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { Duration } from "effect"
import { Context, Deferred, Effect, Layer, Schema, Stream, SubscriptionRef } from "effect"
import { Button } from "../Button.ts"
import { Dialog, DialogFooter } from "../Dialog.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, space } from "../tokens.stylex.ts"
import type { Json } from "./Agent.ts"
import { AgentPolicy, type AgentPolicyShape, type Step } from "./AgentPage.ts"

// AgentConfirm: a person answers before a consequential agent step runs. `AgentConfirm.layer`
// provides an AgentPolicy that holds each consequential step until someone answers, and the
// `AgentConfirm` component shows the step in a native modal <dialog>: what the agent wants to do,
// on which component, and the exact state it applies to, with Deny (focused first, and Escape) and
// Allow. Plain steps run without asking.
//
//   BrowserHost.mount(App, {}, root).pipe(
//     Layer.provide(AgentPage.layer({ allow, tasks })),
//     Layer.provide(AgentConfirm.layer()),
//   )
//   // and somewhere in App's view, once: AgentConfirm(h, {})
//
// It has no agent contract on purpose: an agent must never answer its own question. With no
// AgentConfirm mounted, nobody can answer, so consequential steps are refused at once.

/** One line of what a step applies to: "status: In Progress". */
export const ConfirmField = Schema.Struct({ name: Schema.String, value: Schema.String })
export type ConfirmField = typeof ConfirmField.Type

/** A consequential step waiting for a person, as the dialog shows it. */
export const ConfirmRequest = Schema.Struct({
	id: Schema.String,
	/** the component's label: "ENG-12 status" */
	label: Schema.String,
	/** its kind: "Picker" */
	component: Schema.String,
	action: Schema.String,
	/** what the action does, in the component's words */
	description: Schema.String,
	/** the exact state it applies to, which the agent named */
	target: Schema.Array(ConfirmField),
	/** what the agent passed */
	input: Schema.Array(ConfirmField),
	/** how many more steps wait behind this one */
	more: Schema.Number,
	/** it can be undone, so the person may allow this action for the rest of the session */
	reversible: Schema.Boolean,
})
export type ConfirmRequest = typeof ConfirmRequest.Type

/** The steps waiting for a person, shared by the policy and the dialog. */
export interface AgentConfirmQueueShape {
	/** the step to show now (null when none waits); counts its watchers, so the policy knows someone can answer */
	readonly current: Stream.Stream<ConfirmRequest | null>
	/** `remember`: allow this component's action without asking for the rest of the session (reversible actions only) */
	readonly answer: (id: string, allow: boolean, remember?: boolean) => Effect.Effect<void>
	/** the actions allowed for the session, as "Component.Action" */
	readonly remembered: () => ReadonlyArray<string>
	/** stop allowing them: every step asks again */
	readonly forget: () => Effect.Effect<void>
}

export const AgentConfirmQueue: Context.Reference<AgentConfirmQueueShape> = Context.Reference<AgentConfirmQueueShape>(
	"@checkfu/ui/AgentConfirmQueue",
	{
		defaultValue: () => ({
			current: Stream.make(null),
			answer: () => Effect.void,
			remembered: () => [],
			forget: () => Effect.void,
		}),
	},
)

const MAX_VALUE = 160

const text = (value: Json | undefined): string => typeof value === "string" ? value : JSON.stringify(value ?? null)

/** A JSON value as named lines: an object's keys, or one "value" line. */
export const fieldsOf = (value: Json | undefined): ReadonlyArray<ConfirmField> => {
	if (value === undefined || value === null) return []
	if (typeof value === "object" && !Array.isArray(value)) {
		return Object.entries(value as { readonly [key: string]: Json }).map(([name, v]) => ({ name, value: text(v) }))
	}
	return [{ name: "value", value: text(value) }]
}

interface Waiting {
	readonly request: Omit<ConfirmRequest, "more">
	readonly answer: Deferred.Deferred<boolean>
	/** "Component.Action", the key a session-long allow is kept under */
	readonly key: string
}

/** The queue and the policy over it. Exposed for tests; `layer` provides both. */
export const make = (options: { readonly timeout?: Duration.Input } = {}) =>
	Effect.gen(function* () {
		const waiting = yield* SubscriptionRef.make<ReadonlyArray<Waiting>>([])
		let watchers = 0
		let next = 0
		// actions a person allowed for the session; kept in memory only, so a reload asks again
		const remembered = new Set<string>()

		const queue: AgentConfirmQueueShape = {
			current: Stream.suspend(() => {
				watchers += 1
				return SubscriptionRef.changes(waiting).pipe(
					Stream.map((all) => {
						const first = all[0]
						return first === undefined ? null : { ...first.request, more: all.length - 1 }
					}),
				)
			}).pipe(
				Stream.ensuring(
					Effect.sync(() => {
						watchers -= 1
					}),
				),
			),
			answer: (id, allow, remember) =>
				Effect.flatMap(SubscriptionRef.get(waiting), (all) => {
					const found = all.find((w) => w.request.id === id)
					if (found === undefined) return Effect.void
					if (allow && remember === true && found.request.reversible) remembered.add(found.key)
					return Deferred.succeed(found.answer, allow).pipe(Effect.asVoid)
				}),
			remembered: () => [...remembered],
			forget: () =>
				Effect.sync(() => {
					remembered.clear()
				}),
		}

		const ask = (step: Step) =>
			Effect.gen(function* () {
				next += 1
				const answer = yield* Deferred.make<boolean>()
				const entry: Waiting = {
					request: {
						id: String(next),
						label: step.label,
						component: step.component,
						action: step.action,
						description: step.confirmationTitle ?? step.description,
						target: fieldsOf(step.target),
						input: fieldsOf(step.input as Json | undefined),
						reversible: step.reversible,
					},
					answer,
					key: `${step.component}.${step.action}`,
				}
				yield* SubscriptionRef.update(waiting, (all) => [...all, entry])
				return yield* Deferred.await(answer).pipe(
					Effect.timeoutOrElse({ duration: options.timeout ?? "2 minutes", orElse: () => Effect.succeed(false) }),
					Effect.ensuring(SubscriptionRef.update(waiting, (all) => all.filter((w) => w !== entry))),
				)
			})

		const policy: AgentPolicyShape = {
			decide: (step) => {
				if (!step.consequential) return Effect.succeed("allow")
				// allowed for the session; never a step that can't be undone
				if (step.reversible && remembered.has(`${step.component}.${step.action}`)) return Effect.succeed("allow")
				// nobody is here to answer: refuse now rather than wait out the timeout
				if (watchers === 0) return Effect.succeed("refuse")
				return Effect.map(ask(step), (allowed) => (allowed ? "allow" : "refuse"))
			},
		}
		return { queue, policy }
	})

/**
 * The policy that asks a person, and the queue the dialog reads. Provide it below AgentPage.layer
 * (AgentPage reads the policy when it starts). A step nobody answers within `timeout` is refused.
 */
export const layer = (options: { readonly timeout?: Duration.Input } = {}) =>
	Layer.unwrap(
		Effect.map(make(options), ({ queue, policy }) =>
			Layer.mergeAll(Layer.succeed(AgentPolicy, policy), Layer.succeed(AgentConfirmQueue, queue)),
		),
	)

const AgentConfirmMessage = UiSchema.TaggedEnum({
	ReceivedRequest: { request: Schema.NullOr(ConfirmRequest) },
	ClickedAllow: {},
	ClickedDeny: {},
	ToggledRemember: { remember: Schema.Boolean },
	/** Escape, or a click on the backdrop */
	CancelledDialog: {},
})

const AnswerAgentStep = Command.make(
	"AnswerAgentStep",
	{ args: { id: Schema.String, allow: Schema.Boolean, remember: Schema.Boolean } },
	({ id, allow, remember }) =>
		Effect.gen(function* () {
			const queue = yield* AgentConfirmQueue
			yield* queue.answer(id, allow, remember)
			return Component.noop
		}),
)

const requests = Subscription.make(
	"agent-confirm",
	Stream.unwrap(
		Effect.gen(function* () {
			const queue = yield* AgentConfirmQueue
			return queue.current.pipe(Stream.map((request) => AgentConfirmMessage.ReceivedRequest({ request })))
		}),
	),
)

const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", gap: space.lg, paddingInline: space.xxl, paddingTop: space.xxl },
	eyebrow: {
		margin: 0,
		fontSize: font.xs,
		fontWeight: 600,
		letterSpacing: "0.04em",
		textTransform: "uppercase",
		color: color.caution,
	},
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, lineHeight: 1.35, color: color.fg, letterSpacing: "-0.01em" },
	where: { margin: 0, fontSize: font.base, color: color.muted },
	strong: { color: color.fg, fontWeight: 500 },
	group: { display: "flex", flexDirection: "column", gap: space.sm },
	groupTitle: { margin: 0, fontSize: font.sm, fontWeight: 500, color: color.muted },
	fields: {
		display: "grid",
		gridTemplateColumns: "max-content minmax(0, 1fr)",
		columnGap: space.xl,
		rowGap: space.sm,
		margin: 0,
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontSize: font.sm,
	},
	name: { color: color.muted },
	value: { margin: 0, color: color.fg, fontFamily: font.mono, overflowWrap: "anywhere" },
	fullValue: { margin: 0, maxBlockSize: "12rem", overflow: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	more: { margin: 0, fontSize: font.sm, color: color.faint },
	remember: { display: "flex", alignItems: "flex-start", gap: space.sm, fontSize: font.sm, color: color.muted },
	checkbox: { marginBlock: 2, accentColor: color.accent },
	footer: { paddingTop: space.xl },
})

const Fields = <M>(h: Html.H<M>, title: string, fields: ReadonlyArray<ConfirmField>) =>
	fields.length > 0 &&
	h.div
		.attrs(sx(styles.group))
		.children(
			h.h3.attrs(sx(styles.groupTitle)).children(title),
			h.dl
				.attrs(sx(styles.fields))
				.children(
					...fields.flatMap((f) => [
						h.dt.attrs(sx(styles.name)).children(f.name),
						h.dd.attrs(sx(styles.value)).children(
							f.value.length <= MAX_VALUE ? f.value : h.details.children(
								h.summary.children(`${f.value.slice(0, MAX_VALUE - 1)}…`),
								h.pre.attrs(sx(styles.fullValue)).children(f.value),
							),
						),
					]),
				),
		)

/**
 * An action's description, for the person. Contracts end descriptions with notes for the agent
 * ("Target: { email, role } as it is now"); the dialog's title keeps only what the action does.
 */
export const forPeople = (description: string): string =>
	description.replace(/\s*Target:[\s\S]*$/, "").trim() || description

/**
 * The confirmation dialog. Mount it once, anywhere in the app; it shows each consequential agent
 * step that `AgentConfirm.layer`'s policy holds, one at a time, oldest first.
 */
export const AgentConfirm = Html.component({
	name: "AgentConfirm",
	model: Schema.Struct({ request: Schema.NullOr(ConfirmRequest), remember: Schema.Boolean }),
	message: AgentConfirmMessage,
}).make({
	init: () => ({ request: null, remember: false }),
	subscriptions: () => [requests],
	update: {
		ReceivedRequest: ($, { request }) =>
			$.evolve({ request, remember: request !== null && request.id === $.model.request?.id && $.model.remember }),
		ToggledRemember: ($, { remember }) => $.evolve({ remember }),
		ClickedAllow: ($) =>
			$.model.request === null
				? $.model
				: $.evolve({ request: null, remember: false }).run(
						AnswerAgentStep.make({
							id: $.model.request.id,
							allow: true,
							remember: $.model.remember && $.model.request.reversible,
						}),
					),
		ClickedDeny: ($) =>
			$.model.request === null
				? $.model
				: $.evolve({ request: null, remember: false }).run(
						AnswerAgentStep.make({ id: $.model.request.id, allow: false, remember: false }),
					),
		CancelledDialog: ($) =>
			$.model.request === null
				? $.model
				: $.evolve({ request: null, remember: false }).run(
						AnswerAgentStep.make({ id: $.model.request.id, allow: false, remember: false }),
					),
	},
	view: (h, model) => {
		const request = model.request
		return Dialog(h, {
			open: request !== null,
			onClose: AgentConfirmMessage.CancelledDialog(),
			size: "sm",
			alert: true,
			labelledBy: "agent-confirm-title",
			describedBy: "agent-confirm-where",
			children:
				request === null
					? []
					: [
							h.div.attrs(sx(styles.body)).children(
								h.p.attrs(sx(styles.eyebrow)).children("An agent is asking"),
								h.h2.attrs({ id: "agent-confirm-title", ...sx(styles.title) }).children(forPeople(request.description)),
								h.p
									.attrs({ id: "agent-confirm-where", ...sx(styles.where) })
									.children(
										"On ",
										h.span.attrs(sx(styles.strong)).children(request.label),
										request.label === request.component
											? `, action ${request.action}.`
											: ` (${request.component}), action ${request.action}.`,
									),
								Fields(h, "It applies to", request.target),
								Fields(h, "With", request.input),
								// only an action that can be undone may be allowed for the session
								request.reversible &&
									h.label.attrs(sx(styles.remember)).children(
										h.input
											.attrs({ type: "checkbox", ...sx(styles.checkbox) })
											.checked(model.remember)
											.on("change", ({ checked }) => AgentConfirmMessage.ToggledRemember({ remember: checked })),
										h.span.children(`Don't ask again this session for ${request.action} on ${request.component}`),
									),
								request.more > 0 &&
									h.p
										.attrs(sx(styles.more))
										.children(
											request.more === 1 ? "1 more step is waiting." : `${request.more} more steps are waiting.`,
										),
							),
							h.div
								.attrs(sx(styles.footer))
								.children(
									DialogFooter(h, [
										Button(h, {})
											.attrs({ autofocus: "" })
											.on("click", AgentConfirmMessage.ClickedDeny())
											.children("Deny"),
										Button(h, { tone: "primary" }).on("click", AgentConfirmMessage.ClickedAllow()).children("Allow"),
									]),
								),
						],
		})
	},
})
