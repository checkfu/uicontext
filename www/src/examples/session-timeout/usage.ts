import type { Html } from "effect/ui/html"
import { SessionTimeout } from "../../../../src/SessionTimeout.ts"

export const Timeout = <M>(h: Html.H<M>, expiresAt: number | null, extend: () => M, signOut: () => M, signIn: () => M) =>
	SessionTimeout(h, {
		props: { expiresAt, warnFor: 120 },
		onEmit: {
			RequestedExtend: () => extend(),
			RequestedSignOut: () => signOut(),
			RequestedExpire: () => signOut(),
			RequestedSignIn: () => signIn(),
		},
	})
