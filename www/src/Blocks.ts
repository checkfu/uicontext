import { Component, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { blocks } from "../../scripts/blocks.ts"
import { BlockSlug, blockHref } from "./BlockCatalog.ts"
import { BlockSource } from "./BlockSource.ts"
import { BlockDetailHeader, BlockMode, BlockTabs, PreviewBack, FullBlockPreview } from "./BlockTabs.ts"
import { componentHref, componentOf } from "./components.ts"
import { insetFree, prerenderedPreviewAttrs } from "./PreviewAttrs.ts"
import { Directed, DirectionToggle, PreviewDirection } from "./Themes.ts"
import { catalog, detail, standalone } from "./blockStyles.ts"
import { withClass } from "./prose.ts"
import { sx } from "../../src/Sx.ts"
import { waitAttrs } from "./stage.ts"

const previews = {
	"issue-workspace": Component.lazy("IssueWorkspacePreview", () => import("./block-previews/IssueWorkspace.ts").then((m) => m.IssueWorkspacePreview)),
	"automation-runs": Component.lazy("AutomationRunsPreview", () => import("./block-previews/AutomationRuns.ts").then((m) => m.AutomationRunsPreview)),
	dashboard: Component.lazy("DashboardPreview", () => import("./block-previews/Dashboard.ts").then((m) => m.DashboardPreview)),
	"agent-workspace": Component.lazy("AgentWorkspacePreview", () => import("./block-previews/AgentWorkspace.ts").then((m) => m.AgentWorkspacePreview)),
	"assistant-panel": Component.lazy("WorkflowAssistant", () => import("./examples/assistant-panel.ts").then((m) => m.WorkflowAssistant)),
	"sign-in": Component.lazy("SignInPreview", () => import("./block-previews/saas/SignIn.ts").then((m) => m.SignInPreview)),
	"sign-in-split": Component.lazy("SignInSplitPreview", () => import("./block-previews/saas/SignIn.ts").then((m) => m.SignInSplitPreview)),
	"sign-up": Component.lazy("SignUpPreview", () => import("./block-previews/saas/Auth.ts").then((m) => m.SignUpPreview)),
	"forgot-password": Component.lazy("ForgotPasswordPreview", () => import("./block-previews/saas/Auth.ts").then((m) => m.ForgotPasswordPreview)),
	"reset-password": Component.lazy("ResetPasswordPreview", () => import("./block-previews/saas/Auth.ts").then((m) => m.ResetPasswordPreview)),
	"two-factor-setup": Component.lazy("TwoFactorSetupPreview", () => import("./block-previews/saas/Auth.ts").then((m) => m.TwoFactorSetupPreview)),
	"two-factor-challenge": Component.lazy("TwoFactorChallengePreview", () => import("./block-previews/saas/Auth.ts").then((m) => m.TwoFactorChallengePreview)),
	"verify-email": Component.lazy("VerifyEmailPreview", () => import("./block-previews/saas/Auth.ts").then((m) => m.VerifyEmailPreview)),
	"accept-invite": Component.lazy("AcceptInvitePreview", () => import("./block-previews/saas/Auth.ts").then((m) => m.AcceptInvitePreview)),
	"workspace-setup": Component.lazy("WorkspaceSetupPreview", () => import("./block-previews/saas/Onboarding.ts").then((m) => m.WorkspaceSetupPreview)),
	"welcome-checklist": Component.lazy("WelcomeChecklistPreview", () => import("./block-previews/saas/Onboarding.ts").then((m) => m.WelcomeChecklistPreview)),
	"tour-hint": Component.lazy("TourHintPreview", () => import("./block-previews/saas/Onboarding.ts").then((m) => m.TourHintPreview)),
	pricing: Component.lazy("PricingPreview", () => import("./block-previews/saas/Billing.ts").then((m) => m.PricingPreview)),
	checkout: Component.lazy("CheckoutPreview", () => import("./block-previews/saas/Billing.ts").then((m) => m.CheckoutPreview)),
	billing: Component.lazy("BillingPreview", () => import("./block-previews/saas/Billing.ts").then((m) => m.BillingPreview)),
	"profile-settings": Component.lazy("ProfileSettingsPreview", () => import("./block-previews/saas/Settings.ts").then((m) => m.ProfileSettingsPreview)),
	"security-settings": Component.lazy("SecuritySettingsPreview", () => import("./block-previews/saas/Settings.ts").then((m) => m.SecuritySettingsPreview)),
	"notification-settings": Component.lazy("NotificationSettingsPreview", () => import("./block-previews/saas/Settings.ts").then((m) => m.NotificationSettingsPreview)),
	"team-settings": Component.lazy("TeamSettingsPreview", () => import("./block-previews/saas/Settings.ts").then((m) => m.TeamSettingsPreview)),
	"api-keys": Component.lazy("ApiKeysPreview", () => import("./block-previews/saas/Settings.ts").then((m) => m.ApiKeysPreview)),
	"danger-zone": Component.lazy("DangerZonePreview", () => import("./block-previews/saas/Settings.ts").then((m) => m.DangerZonePreview)),
	"notification-center": Component.lazy("NotificationCenterPreview", () => import("./block-previews/saas/States.ts").then((m) => m.NotificationCenterPreview)),
	"error-pages": Component.lazy("ErrorPagesPreview", () => import("./block-previews/saas/ErrorPages.ts").then((m) => m.ErrorPagesPreview)),
	"empty-states": Component.lazy("EmptyStatesPreview", () => import("./block-previews/saas/States.ts").then((m) => m.EmptyStatesPreview)),
	header: Component.lazy("HeaderPreview", () => import("./block-previews/marketing/Nav.ts").then((m) => m.HeaderPreview)),
	hero: Component.lazy("HeroPreview", () => import("./block-previews/marketing/Hero.ts").then((m) => m.HeroPreview)),
	"hero-split": Component.lazy("HeroSplitPreview", () => import("./block-previews/marketing/Hero.ts").then((m) => m.HeroSplitPreview)),
	"feature-grid": Component.lazy("FeatureGridPreview", () => import("./block-previews/marketing/Features.ts").then((m) => m.FeatureGridPreview)),
	"feature-rows": Component.lazy("FeatureRowsPreview", () => import("./block-previews/marketing/Features.ts").then((m) => m.FeatureRowsPreview)),
	"feature-bento": Component.lazy("FeatureBentoPreview", () => import("./block-previews/marketing/Features.ts").then((m) => m.FeatureBentoPreview)),
	"feature-tabs": Component.lazy("FeatureTabsPreview", () => import("./block-previews/marketing/Features.ts").then((m) => m.FeatureTabsPreview)),
	"logo-cloud": Component.lazy("LogoCloudPreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.LogoCloudPreview)),
	"testimonial-grid": Component.lazy("TestimonialGridPreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.TestimonialGridPreview)),
	"stats": Component.lazy("StatsPreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.StatsPreview)),
	"faq": Component.lazy("FaqPreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.FaqPreview)),
	"cta-banner": Component.lazy("CtaBannerPreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.CtaBannerPreview)),
	"newsletter": Component.lazy("NewsletterPreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.NewsletterPreview)),
	"comparison-table": Component.lazy("ComparisonPreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.ComparisonPreview)),
	"integrations": Component.lazy("IntegrationsPreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.IntegrationsPreview)),
	"changelog": Component.lazy("ChangelogPreview", () => import("./block-previews/marketing/Content.ts").then((m) => m.ChangelogPreview)),
	"blog-index": Component.lazy("BlogIndexPreview", () => import("./block-previews/marketing/Content.ts").then((m) => m.BlogIndexPreview)),
	"blog-post": Component.lazy("BlogPostPreview", () => import("./block-previews/marketing/Content.ts").then((m) => m.BlogPostPreview)),
	"team-grid": Component.lazy("TeamPreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.TeamPreview)),
	"contact-form": Component.lazy("ContactPreview", () => import("./block-previews/marketing/Content.ts").then((m) => m.ContactPreview)),
	"footer-simple": Component.lazy("FooterSimplePreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.FooterSimplePreview)),
	"footer-large": Component.lazy("FooterLargePreview", () => import("./block-previews/marketing/Sections.ts").then((m) => m.FooterLargePreview)),
	"landing-page": Component.lazy("LandingPagePreview", () => import("./block-previews/marketing/Landing.ts").then((m) => m.LandingPagePreview)),
	"status-page": Component.lazy("StatusPagePreview", () => import("./block-previews/marketing/Pages.ts").then((m) => m.StatusPagePreview)),
	"customer-story": Component.lazy("CustomerStoryPreview", () => import("./block-previews/marketing/Pages.ts").then((m) => m.CustomerStoryPreview)),
	careers: Component.lazy("CareersPreview", () => import("./block-previews/marketing/Pages.ts").then((m) => m.CareersPreview)),
	security: Component.lazy("SecurityPreview", () => import("./block-previews/marketing/Pages.ts").then((m) => m.SecurityPreview)),
	legal: Component.lazy("LegalPreview", () => import("./block-previews/marketing/Pages.ts").then((m) => m.LegalPreview)),
} as const satisfies Record<BlockSlug, unknown>

export const preloadBlockDemo = (slug: BlockSlug): Promise<void> => previews[slug].preload()

const BlockDemo = <M>(h: Html.H<M>, slug: BlockSlug): View.Content<M> => {
	const Preview = previews[slug]
	return Preview(h, {
		key: slug,
		fallback: (result) => h.p.attrs(waitAttrs(false, detail.demoWait)).children(
			result._tag === "Failure" ? "Couldn’t load this preview. Reload to retry." : "Loading preview…",
		),
	})
}

const Message = UiSchema.TaggedEnum({ ChangedMode: { mode: BlockMode }, PickedFile: { file: Schema.String }, PickedDirection: { direction: PreviewDirection } })
const slugFile = (source: string) => source.slice(source.lastIndexOf("/") + 1)

export const Blocks = Html.component({
	name: "Blocks",
	props: Schema.Struct({ slug: BlockSlug }),
	/** the source file shown, or null for the block's own */
	model: Schema.Struct({ mode: BlockMode, file: Schema.NullOr(Schema.String), direction: PreviewDirection }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ mode: "Preview", file: null, direction: "ltr" }),
	update: {
		ChangedMode: ($, { mode }) => $.evolve({ mode }),
		PickedFile: ($, { file }) => $.evolve({ file }),
		PickedDirection: ($, { direction }) => $.evolve({ direction }),
	},
	view: (h, { mode, file, direction }) => {
		const { slug } = h.props
		const { title, description, source, files: extra, uses } = blocks[slug]
		const files: ReadonlyArray<string> = [source, ...extra]
		const shown = file !== null && files.includes(file) ? file : source
		return h.div.attrs(sx(catalog.shell, detail.root)).children(
			BlockDetailHeader(h, { slug, title, description }),
			BlockTabs(h, {
				mode,
				select: (mode) => Message.ChangedMode({ mode }),
				actions: h.div.attrs(sx(detail.actions)).children(
					mode === "Preview" && DirectionToggle(h, direction, (direction) => Message.PickedDirection({ direction })),
					FullBlockPreview(h, slug),
				),
				preview: h.div.attrs({ ...withClass(sx(insetFree, detail.demo), "block-demo"), "data-block-demo": "", dir: direction }).children(Directed(h, direction, () => BlockDemo(h, slug))),
				source: () => h.div.attrs(sx(detail.codePane)).children(
					files.length > 1 && h.div.attrs({ role: "group", "aria-label": "Source files", ...sx(detail.buttons, detail.files) }).children(
						files.map((option) => h.button.key(option)
							.attrs({ type: "button", "aria-pressed": `${shown === option}`, ...sx(detail.button, detail.file, shown === option && detail.pressed) })
							.on("click", Message.PickedFile({ file: option })).children(slugFile(option))),
					),
					BlockSource(h, { key: shown, props: { path: shown } }),
				),
			}),
			h.div.attrs(sx(detail.components)).children(
				h.span.children("Components used"),
				uses.map((component) => h.a.key(component).attrs({ href: componentHref(component), ...sx(detail.component) }).children(componentOf(component)?.title ?? component)),
			),
		)
	},
})

export const StandaloneBlock = Html.component({
	name: "StandaloneBlock",
	props: Schema.Struct({ slug: BlockSlug }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ({ model }) => model,
	view: (h) => {
		const { slug } = h.props
		const { title } = blocks[slug]
		return h.div.attrs({ "data-standalone": "", ...sx(catalog.shell, standalone.root) }).children(
			PreviewBack(h, blockHref(slug), title),
			h.div.attrs({ ...withClass(sx(insetFree, detail.demo, standalone.demo), "block-example block-demo"), "data-block-demo": "standalone", "aria-label": `${title} preview`, ...prerenderedPreviewAttrs }).children(BlockDemo(h, slug)),
		)
	},
})
