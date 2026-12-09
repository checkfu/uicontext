import { Command, Component, UiSchema } from "effect/ui"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { RequestNotifications, ShowNotice } from "../../Notifications.ts"
import { Push, PushPermission, PushWhat, shouldAskPush } from "./domain/Notifications.ts"
import { AnswerPush, ForgetDevice, GetDevicePush, GetOtherDevices, SetOtherPush, SetPush, SnoozePush, TestPush } from "./queries/Push.ts"
import { PushesLive } from "./services/Push.ts"

// Push to this device, for the browser and the phone. Two places use it:
// - `banner`: the prompt to turn pushes on, once, and each push that arrives while the app is open,
//   unless it's about the conversation the reader is looking at. A press opens where it came from.
//   In a browser tab that's in the background, the push shows as a system notification instead.
// - `settings`: on or off for this device, what it covers, whether it shows the message, and a test.
// `OtherDevicesLogic` lists the reader's other devices under it, each with its own switch.
// The system's permission prompt is the browser's own on the web (`system: "browser"`); a phone
// preview has no system to ask, so the sample answers yes (`system: "sample"`).

export const PushMessage = UiSchema.TaggedEnum({
	Heard: { push: Push },
	Expired: { id: Schema.String },
	PressedPush: {},
	PressedDismiss: {},
	PressedTurnOn: {},
	Answered: { permission: PushPermission },
	PressedNotNow: {},
	ToggledOn: { on: Schema.Boolean },
	PickedWhat: { value: Schema.String },
	ToggledPreview: { preview: Schema.Boolean },
	PressedTest: {},
	Settled: { text: Schema.String },
	Refused: { reason: Schema.String },
})
export type PushMessage = typeof PushMessage.Type

export const PushEvents = UiSchema.TaggedEnum({
	/** the reader pressed a push: open its conversation, at the message (and its thread) */
	RequestedOpen: { conversation: Schema.String, parent: Schema.NullOr(Schema.String), message: Schema.NullOr(Schema.String) },
})

const PushDefinition = Component.define({
	name: "DevicePush",
	props: Schema.Struct({
		/** `prompt` draws only the prompt, in place; `banner` the pushes as they arrive */
		place: Schema.Literals(["banner", "prompt", "settings"]),
		system: Schema.Literals(["browser", "sample"]),
		/** the conversation the reader is looking at: its pushes don't banner */
		open: Schema.NullOr(Schema.String),
	}),
	model: Schema.Struct({
		shown: Schema.NullOr(Push),
		busy: Schema.Boolean,
		notice: Schema.NullOr(Schema.Struct({ tone: Schema.Literals(["success", "danger"]), text: Schema.String })),
	}),
	message: PushMessage,
	events: PushEvents,
	reads: { locale: localeSource, theme: themeSource },
	queries: { device: { query: GetDevicePush, args: () => ({}) } },
})

/** How long a push stays on screen when nobody presses it. */
export const PUSH_SHOWN_MS = 6000
export const WaitPush = /* @__PURE__ */ Command.make("DevicePush.Wait", { args: { id: Schema.String } }, ({ id }) => Effect.sleep(PUSH_SHOWN_MS).pipe(Effect.as(PushMessage.Expired({ id }))))
// a phone preview has no system to ask: the sample says yes
export const SampleAnswer = /* @__PURE__ */ Command.make("DevicePush.SampleAnswer", { args: {} }, () => Effect.succeed(PushMessage.Answered({ permission: "granted" })))
const settle = (text: string) => Command.match({ onSuccess: () => PushMessage.Settled({ text }), onFailure: ({ reason }: { readonly reason: string }) => PushMessage.Refused({ reason }) })

/** Push to this device with no view; the browser and the phone finish it with their own. */
export const PushLogic = PushDefinition.logic({
	init: () => ({ shown: null, busy: false, notice: null }),
	update: ($, message) => {
		switch (message._tag) {
			case "Heard": {
				const { push } = message
				// what the reader is looking at already shows itself
				if (push.conversation !== null && push.conversation === $.props.open && push.parent === null) return $.model
				return $.evolve({ shown: push })
					.run(ShowNotice.make({ notice: { id: push.conversation ?? push.id, kind: "push", title: push.title, body: push.body }, onlyHidden: true }))
					.run(WaitPush.make({ id: push.id }))
			}
			case "Expired": return $.model.shown?.id === message.id ? $.evolve({ shown: null }) : $.model
			case "PressedDismiss": return $.evolve({ shown: null })
			case "PressedPush": {
				const push = $.model.shown
				if (push === null) return $.model
				const next = $.evolve({ shown: null })
				return push.conversation === null ? next : next.emit(PushEvents.RequestedOpen({ conversation: push.conversation, parent: push.parent, message: push.message }))
			}
			case "PressedTurnOn": case "ToggledOn": {
				const on = message._tag === "PressedTurnOn" || message.on
				if ($.model.busy) return $.model
				const device = AsyncResult.isSuccess($.queries.device) ? $.queries.device.value : null
				if (!on) return $.evolve({ busy: true, notice: null }).run(SetPush.make({ on: false }).pipe(settle("Off for this device.")))
				// granted already: just switch on; otherwise the system asks first
				if (device?.permission === "granted") return $.evolve({ busy: true, notice: null }).run(SetPush.make({ on: true }).pipe(settle("On for this device.")))
				return $.evolve({ busy: true, notice: null }).run($.props.system === "browser"
					? RequestNotifications.make({}).pipe(Command.map((permission) => PushMessage.Answered({ permission })))
					: SampleAnswer.make({}))
			}
			case "Answered": return $.run(AnswerPush.make({ permission: message.permission }).pipe(Command.map((device) =>
				device.permission === "granted" ? PushMessage.Settled({ text: "On for this device." }) : PushMessage.Refused({ reason: device.permission === "denied" ? "Notifications are blocked for this device. Allow them in the system’s settings, then try again." : "This device can’t show notifications." }),
			)))
			case "PressedNotNow": return $.run(SnoozePush.make().pipe(Command.map(() => PushMessage.Settled({ text: "" }))))
			case "PickedWhat": {
				const what = PushWhat.literals.find((w) => w === message.value)
				return what === undefined || $.model.busy ? $.model : $.evolve({ busy: true, notice: null }).run(SetPush.make({ what }).pipe(settle("")))
			}
			case "ToggledPreview": return $.model.busy ? $.model : $.evolve({ busy: true, notice: null }).run(SetPush.make({ preview: message.preview }).pipe(settle("")))
			case "PressedTest": return $.model.busy ? $.model : $.evolve({ busy: true, notice: null }).run(TestPush.make().pipe(settle("A test notification arrives in a few seconds.")))
			case "Settled": return $.evolve({ busy: false, notice: message.text === "" ? null : { tone: "success", text: message.text } })
			case "Refused": return $.evolve({ busy: false, notice: { tone: "danger", text: message.reason } })
		}
	},
})

export const OtherDevicesMessage = UiSchema.TaggedEnum({
	ToggledDevice: { id: Schema.String, on: Schema.Boolean },
	PressedForget: { id: Schema.String },
	Settled: { text: Schema.String },
	Refused: { reason: Schema.String },
})

const OtherDevicesDefinition = Component.define({
	name: "OtherDevices",
	props: Schema.Struct({}),
	model: Schema.Struct({
		/** the device a change is on its way for */
		busy: Schema.NullOr(Schema.String),
		notice: Schema.NullOr(Schema.Struct({ tone: Schema.Literals(["success", "danger"]), text: Schema.String })),
	}),
	message: OtherDevicesMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { others: { query: GetOtherDevices, args: () => ({}) } },
})

/**
 * The reader's other devices, under this one's push settings: each one's name, kind and when it was
 * last used, a switch for its pushes, and Remove to stop pushing to it until it signs in again.
 */
export const OtherDevicesLogic = OtherDevicesDefinition.logic({
	init: () => ({ busy: null, notice: null }),
	update: {
		ToggledDevice: ($, { id, on }) => $.model.busy !== null ? $.model : $.evolve({ busy: id, notice: null }).run(SetOtherPush.make({ id, on }).pipe(Command.match({
			onSuccess: (device) => OtherDevicesMessage.Settled({ text: `${device.on ? "On" : "Off"} for ${device.name}.` }),
			onFailure: ({ reason }) => OtherDevicesMessage.Refused({ reason }),
		}))),
		PressedForget: ($, { id }) => {
			if ($.model.busy !== null) return $.model
			const name = AsyncResult.isSuccess($.queries.others) ? $.queries.others.value.devices.find((d) => d.id === id)?.name ?? "That device" : "That device"
			return $.evolve({ busy: id, notice: null }).run(ForgetDevice.make({ id }).pipe(Command.match({
				onSuccess: () => OtherDevicesMessage.Settled({ text: `Removed ${name}. It gets nothing until it signs in again.` }),
				onFailure: ({ reason }) => OtherDevicesMessage.Refused({ reason }),
			})))
		},
		Settled: ($, { text }) => $.evolve({ busy: null, notice: { tone: "success", text } }),
		Refused: ($, { reason }) => $.evolve({ busy: null, notice: { tone: "danger", text: reason } }),
	},
})

/** The prompt to turn pushes on shows on its own once, until the reader answers or puts it off. */
export const showsPrompt = (device: Parameters<typeof shouldAskPush>[0] | null) => device !== null && shouldAskPush(device)

const pushLayers = (device: string) => Layer.mergeAll(GetDevicePush.layer, AnswerPush.layer, SnoozePush.layer, SetPush.layer, TestPush.layer, GetOtherDevices.layer, SetOtherPush.layer, ForgetDevice.layer).pipe(Layer.provideMerge(PushesLive(device)))

/** One device each, shared by its banner and its settings. */
export const browserPushLayers = pushLayers("This browser")
export const phonePushLayers = pushLayers("This phone")
