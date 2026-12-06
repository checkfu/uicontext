import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { LocaleProvider } from "../../../../src/Locale.ts"
import { fr } from "../../../../src/locale/fr.ts"

// Pass the French labels to the provider; a key it lacks stays English.
export const French = <M>(h: Html.H<M>, app: View.Content<M>) =>
	LocaleProvider(h, { props: { locale: "fr-FR", labels: fr }, view: (l) => h.div.attrs({ lang: l.locale, dir: l.direction }).children(app) })
