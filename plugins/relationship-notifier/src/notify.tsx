import { getAssetIdByName } from '@valenced/assets'
import { ToastActionCreators } from '@valenced/discord/actions'
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { getModules, lookupModule } from '@valenced/modules/finders'
import { withName, withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { useEffect } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import {
	formatEventMessage,
	formatEventSubtitle,
	getEventIconName,
	isUserEvent,
} from './log'
import type { PluginApi } from '@valenced/plugins/types'
import type { ReactNode } from 'react'
import type {
	RelationshipEvent,
	RelationshipEventKind,
	Settings,
} from './types'

const { Text } = Design

interface ToastApiInput {
	key?: string
	content: ReactNode
	subtitle?: ReactNode
	icon?: number | (() => ReactNode)
	secondIcon?: number | (() => ReactNode)
	variant?: 'default' | 'success' | 'critical' | 'warning' | 'info'
	duration?: number
	position?: 'top' | 'bottom'
	onPress?: (id: string) => void
	closeOnPress?: boolean
}

export interface ToastApiLike {
	show: (input: ToastApiInput) => string
}

export type PluginApiWithToasts = PluginApi<{ jsonStorage: Settings }> & {
	toasts?: ToastApiLike
}

interface FluxDispatcherLike {
	dispatch?: (action: Record<string, unknown>) => void
	subscribe?: unknown
	register?: unknown
}

interface InAppNotifUtilsModule {
	generateInAppNotificationId?: () => string
}

interface InAppNotificationStoreLike {
	getCurrentNotification?: () => { id?: string; type?: string } | null
	_dispatcher?: FluxDispatcherLike
}

interface SoundModule {
	playSound?: (name: string) => void
	createSound?: unknown
}

interface OpenProfileModule {
	openUserProfile?: (opts: { userId: string }) => void
	isAnyUserProfileOpen?: unknown
}

interface ProfileSheetModule {
	default?: (opts: { userId: string }) => void
	showUserProfileActionSheetPostConnection?: unknown
}

interface AlertNotificationModule {
	default?: (...args: unknown[]) => ReactNode
}

interface PendingBanner {
	id: string
	event: RelationshipEvent
	expiresAt: number
}

const BANNER_TTL_MS = 60_000
const BANNER_DISPLAY_MS = 5_000

let fluxDispatcher: FluxDispatcherLike | null = null
let notifUtils: InAppNotifUtilsModule | null = null
let soundModule: SoundModule | null = null
let openProfileModule: OpenProfileModule | null = null
let profileSheetModule: ProfileSheetModule | null = null
let alertBannerPatched = false

const pendingBanners = new Map<string, PendingBanner>()

function prunePendingBanners(): void {
	const now = Date.now()
	for (const [id, entry] of pendingBanners.entries()) {
		if (entry.expiresAt <= now) {
			pendingBanners.delete(id)
		}
	}
}

function safeInstead<
	T extends object,
	K extends keyof T,
	Fn extends (...args: never[]) => unknown = T[K] extends (
		...args: infer A
	) => infer R
		? (...args: A) => R
		: (...args: unknown[]) => unknown,
>(
	target: T,
	key: K,
	hook: (this: unknown, args: Parameters<Fn>, orig: Fn) => ReturnType<Fn>,
): () => void {
	try {
		return instead(target as never, key as never, hook as never)
	} catch {
		const orig = target[key] as unknown as Fn
		if (typeof orig !== 'function') return () => {}
		const wrapped = function (this: unknown, ...args: Parameters<Fn>) {
			return hook.call(this, args, orig)
		}
		try {
			Object.defineProperty(target, key, {
				value: wrapped,
				writable: true,
				configurable: true,
				enumerable: true,
			})
		} catch {
			return () => {}
		}
		return () => {
			try {
				if (target[key] === (wrapped as unknown)) {
					Object.defineProperty(target, key, {
						value: orig,
						writable: true,
						configurable: true,
						enumerable: true,
					})
				}
			} catch {}
		}
	}
}

function pickColorToken(keys: string[]): unknown {
	const colors = Tokens?.default?.colors as Record<string, unknown> | undefined
	if (!colors) return undefined
	for (const key of keys) {
		if (colors[key] !== undefined) return colors[key]
	}
	return undefined
}

function buildBannerStylesHook() {
	return Design.createStyles({
		card: {
			flexDirection: 'row',
			alignItems: 'center',
			paddingHorizontal: 14,
			paddingVertical: 12,
			marginHorizontal: 12,
			borderRadius: 16,
			borderWidth: StyleSheet.hairlineWidth,
			backgroundColor: (pickColorToken([
				'BACKGROUND_FLOATING',
				'CARD_PRIMARY_BG',
				'BACKGROUND_BASE_LOWER',
				'BACKGROUND_SECONDARY',
			]) ?? '#1e1f22') as string,
			borderColor: (pickColorToken([
				'BORDER_SUBTLE',
				'BORDER_FAINT',
				'BACKGROUND_MODIFIER_ACCENT',
			]) ?? 'rgba(255,255,255,0.08)') as string,
			gap: 12,
			shadowColor: '#000000',
			shadowOffset: { width: 0, height: 4 },
			shadowOpacity: 0.28,
			shadowRadius: 10,
			elevation: 8,
		},
		cardPressed: {
			opacity: 0.85,
		},
		avatarWrap: {
			position: 'relative',
			width: 40,
			height: 40,
		},
		avatarFallback: {
			width: 40,
			height: 40,
			alignItems: 'center',
			justifyContent: 'center',
			backgroundColor: (pickColorToken([
				'BACKGROUND_MODIFIER_ACCENT',
				'BACKGROUND_BASE_LOW',
			]) ?? 'rgba(128,128,128,0.22)') as string,
		},
		fallbackGlyph: {
			width: 22,
			height: 22,
			tintColor: (pickColorToken([
				'ICON_PRIMARY',
				'TEXT_DEFAULT',
				'INTERACTIVE_NORMAL',
			]) ?? '#ffffff') as string,
		},
		badge: {
			position: 'absolute',
			right: -2,
			bottom: -2,
			width: 16,
			height: 16,
			borderRadius: 8,
			borderWidth: 2,
			borderColor: (pickColorToken([
				'BACKGROUND_FLOATING',
				'CARD_PRIMARY_BG',
				'BACKGROUND_BASE_LOWER',
			]) ?? '#1e1f22') as string,
		},
		textCol: {
			flex: 1,
			gap: 2,
		},
	})
}

const fallbackBannerStyles = StyleSheet.create({
	card: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingHorizontal: 14,
		paddingVertical: 12,
		marginHorizontal: 12,
		borderRadius: 16,
		borderWidth: StyleSheet.hairlineWidth,
		backgroundColor: '#1e1f22',
		borderColor: 'rgba(255,255,255,0.08)',
		gap: 12,
		shadowColor: '#000000',
		shadowOffset: { width: 0, height: 4 },
		shadowOpacity: 0.28,
		shadowRadius: 10,
		elevation: 8,
	},
	cardPressed: {
		opacity: 0.85,
	},
	avatarWrap: {
		position: 'relative',
		width: 40,
		height: 40,
	},
	avatarFallback: {
		width: 40,
		height: 40,
		alignItems: 'center',
		justifyContent: 'center',
		backgroundColor: 'rgba(128,128,128,0.22)',
	},
	fallbackGlyph: {
		width: 22,
		height: 22,
		tintColor: '#ffffff',
	},
	badge: {
		position: 'absolute',
		right: -2,
		bottom: -2,
		width: 16,
		height: 16,
		borderRadius: 8,
		borderWidth: 2,
		borderColor: '#1e1f22',
	},
	textCol: {
		flex: 1,
		gap: 2,
	},
})

let cachedBannerStylesHook: ReturnType<typeof buildBannerStylesHook> | null =
	null
let bannerStylesFailed = false

function useBannerStyles() {
	if (!cachedBannerStylesHook && !bannerStylesFailed) {
		try {
			cachedBannerStylesHook = buildBannerStylesHook()
		} catch {
			bannerStylesFailed = true
		}
	}
	return cachedBannerStylesHook
		? cachedBannerStylesHook()
		: fallbackBannerStyles
}

function getBadgeColor(kind: RelationshipEventKind): string {
	switch (kind) {
		case 'friend_removed':
		case 'guild_removed':
		case 'group_removed':
			return '#da373c'
		case 'request_canceled':
			return '#f0b232'
		case 'group_member_left':
			return '#5865f2'
	}
}

function getToastApiVariant(
	kind: RelationshipEventKind,
): ToastApiInput['variant'] {
	switch (kind) {
		case 'friend_removed':
		case 'guild_removed':
		case 'group_removed':
			return 'critical'
		case 'request_canceled':
			return 'warning'
		case 'group_member_left':
			return 'info'
	}
}

function getDispatcher(): FluxDispatcherLike | null {
	if (fluxDispatcher?.dispatch) return fluxDispatcher
	try {
		const found = lookupModule(
			withProps<FluxDispatcherLike>('dispatch', 'subscribe', 'register'),
		)
		if (found?.[0]?.dispatch) {
			fluxDispatcher = found[0]
			return fluxDispatcher
		}
	} catch {}
	try {
		const store = Stores?.InAppNotificationStore as unknown as
			| InAppNotificationStoreLike
			| undefined
		if (store?._dispatcher?.dispatch) {
			fluxDispatcher = store._dispatcher
			return fluxDispatcher
		}
	} catch {}
	return null
}

export function openEventTarget(event: RelationshipEvent): void {
	if (isUserEvent(event.kind)) {
		if (!openProfileModule) {
			try {
				const found = lookupModule(
					withProps<OpenProfileModule>(
						'openUserProfile',
						'isAnyUserProfileOpen',
					),
				)
				if (found?.[0]) openProfileModule = found[0]
			} catch {}
		}
		if (openProfileModule?.openUserProfile) {
			try {
				openProfileModule.openUserProfile({ userId: event.targetId })
				return
			} catch {}
		}

		if (!profileSheetModule) {
			try {
				const found = lookupModule(
					withProps<ProfileSheetModule>(
						'showUserProfileActionSheetPostConnection',
					),
					{ returnNamespace: true },
				)
				if (found?.[0]) {
					profileSheetModule = found[0] as unknown as ProfileSheetModule
				}
			} catch {}
		}
		if (typeof profileSheetModule?.default === 'function') {
			try {
				profileSheetModule.default({ userId: event.targetId })
				return
			} catch {}
		}
	}
	Clipboard.setString(event.targetId)
	try {
		ToastActionCreators.open(`rel-notifier-copy-${Date.now()}`, {
			text: `Copied ID ${event.targetId}`,
		})
	} catch {}
}

function clearBannerIfCurrent(notificationId: string): void {
	try {
		const store = Stores?.InAppNotificationStore as unknown as
			| InAppNotificationStoreLike
			| undefined
		const currentId = store?.getCurrentNotification?.()?.id
		if (currentId === notificationId) {
			getDispatcher()?.dispatch?.({ type: 'CLEAR_IN_APP_NOTIFICATION' })
		}
	} catch {}
	pendingBanners.delete(notificationId)
}

function RelationshipBannerCard({
	event,
	notificationId,
}: {
	event: RelationshipEvent
	notificationId: string
}) {
	const styles = useBannerStyles()
	const isUser = isUserEvent(event.kind)
	const radius = isUser ? 20 : 12
	const fallbackAsset = getAssetIdByName(getEventIconName(event.kind))

	useEffect(() => {
		const timer = setTimeout(() => {
			clearBannerIfCurrent(notificationId)
		}, BANNER_DISPLAY_MS)
		return () => {
			clearTimeout(timer)
		}
	}, [notificationId])

	const handlePress = () => {
		clearBannerIfCurrent(notificationId)
		openEventTarget(event)
	}

	return (
		<Pressable
			accessibilityRole="button"
			onPress={handlePress}
			style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
		>
			<View style={styles.avatarWrap}>
				{event.avatarUrl ? (
					<Image
						source={{ uri: event.avatarUrl }}
						style={{ width: 40, height: 40, borderRadius: radius }}
					/>
				) : (
					<View style={[styles.avatarFallback, { borderRadius: radius }]}>
						{fallbackAsset != null && (
							<Image source={fallbackAsset} style={styles.fallbackGlyph} />
						)}
					</View>
				)}
				<View
					style={[styles.badge, { backgroundColor: getBadgeColor(event.kind) }]}
				/>
			</View>

			<View style={styles.textCol}>
				<Text variant="body-sm/semibold" color="text-default" lineClamp={1}>
					{event.name}
				</Text>
				<Text variant="body-xs/normal" color="text-muted" lineClamp={2}>
					{formatEventSubtitle(event)}
				</Text>
			</View>
		</Pressable>
	)
}

function resolvePendingBanner(props: unknown): PendingBanner | undefined {
	if (pendingBanners.size === 0) return undefined
	prunePendingBanners()

	const p = props as
		| {
				id?: string
				notification?: { id?: string }
		  }
		| undefined

	const propId = p?.notification?.id ?? p?.id
	if (propId) {
		const hit = pendingBanners.get(propId)
		if (hit) return hit
	}

	try {
		const store = Stores?.InAppNotificationStore as unknown as
			| InAppNotificationStoreLike
			| undefined
		const currentId = store?.getCurrentNotification?.()?.id
		if (currentId) {
			const hit = pendingBanners.get(currentId)
			if (hit) return hit
		}
	} catch {}

	return undefined
}

export function initNotifications(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
): void {
	cleanup(() => {
		pendingBanners.clear()
		fluxDispatcher = null
		notifUtils = null
		soundModule = null
		openProfileModule = null
		profileSheetModule = null
		alertBannerPatched = false
	})

	cleanup(
		getModules(
			withProps<FluxDispatcherLike>('dispatch', 'subscribe', 'register'),
			mod => {
				fluxDispatcher = mod
			},
		),
		getModules(
			withProps<InAppNotifUtilsModule>('generateInAppNotificationId'),
			mod => {
				notifUtils = mod
			},
		),
		getModules(withProps<SoundModule>('playSound', 'createSound'), mod => {
			soundModule = mod
		}),
		getModules(
			withProps<OpenProfileModule>('openUserProfile', 'isAnyUserProfileOpen'),
			mod => {
				openProfileModule = mod
			},
		),
		getModules(
			withProps<ProfileSheetModule>('showUserProfileActionSheetPostConnection'),
			mod => {
				profileSheetModule = mod as unknown as ProfileSheetModule
			},
			{ returnNamespace: true },
		),
		getModules(
			withName('AlertNotification'),
			mod => {
				const ns = mod as unknown as AlertNotificationModule | undefined
				if (alertBannerPatched || typeof ns?.default !== 'function') return
				alertBannerPatched = true

				cleanup(
					safeInstead(ns, 'default', function (args, orig) {
						const banner = resolvePendingBanner(args[0])
						if (banner) {
							return (
								<RelationshipBannerCard
									event={banner.event}
									notificationId={banner.id}
								/>
							)
						}
						return Reflect.apply(orig, this, args)
					}),
				)
			},
			{ returnNamespace: true },
		),
	)
}

function playNotificationSound(): void {
	if (!soundModule) {
		try {
			const found = lookupModule(
				withProps<SoundModule>('playSound', 'createSound'),
			)
			if (found?.[0]) soundModule = found[0]
		} catch {}
	}
	try {
		soundModule?.playSound?.('message1')
	} catch {}
}

function showToastAlert(
	event: RelationshipEvent,
	settings: Settings,
	api: PluginApiWithToasts | undefined,
): void {
	const toasts = api?.toasts
	if (typeof toasts?.show === 'function') {
		try {
			const isUser = isUserEvent(event.kind)
			const radius = isUser ? 14 : 8
			const eventIcon = getAssetIdByName(getEventIconName(event.kind))

			toasts.show({
				key: `rel-notifier-${event.id}`,
				content: event.name,
				subtitle: formatEventSubtitle(event),
				icon: event.avatarUrl
					? () => (
							<Image
								source={{ uri: event.avatarUrl }}
								style={{ width: 28, height: 28, borderRadius: radius }}
							/>
						)
					: eventIcon,
				secondIcon: event.avatarUrl ? eventIcon : undefined,
				variant: getToastApiVariant(event.kind),
				duration: settings.toastDurationMs,
				position: 'top',
				closeOnPress: true,
				onPress: () => openEventTarget(event),
			})
			return
		} catch {}
	}

	try {
		const isUser = isUserEvent(event.kind)
		const icon = event.avatarUrl
			? isUser
				? { type: 'avatar' as const, src: event.avatarUrl, alt: event.name }
				: { type: 'guild' as const, src: event.avatarUrl, name: event.name }
			: undefined
		const variant =
			event.kind === 'friend_removed' ||
			event.kind === 'guild_removed' ||
			event.kind === 'group_removed'
				? ('critical' as const)
				: ('default' as const)

		ToastActionCreators.open(`rel-notifier-${event.id}`, {
			text: formatEventMessage(event),
			icon,
			variant,
			duration: settings.toastDurationMs,
		})
	} catch {}
}

function showDiscordBanner(event: RelationshipEvent): boolean {
	const disp = getDispatcher()
	if (!disp?.dispatch) {
		return false
	}

	try {
		prunePendingBanners()
		const id =
			notifUtils?.generateInAppNotificationId?.() ??
			`rel-notifier-${Date.now()}`

		pendingBanners.set(id, {
			id,
			event,
			expiresAt: Date.now() + BANNER_TTL_MS,
		})

		disp.dispatch({
			type: 'ENQUEUE_IN_APP_NOTIFICATION',
			notification: {
				id,
				type: 'ALERT',
				title: event.name,
				body: formatEventSubtitle(event),
			},
		})
		return true
	} catch {
		return false
	}
}

export function notifyRelationshipEvent(
	event: RelationshipEvent,
	settings: Settings,
	api: PluginApiWithToasts | undefined,
): void {
	if (settings.alertStyle === 'off') return

	if (settings.playSound) {
		playNotificationSound()
	}

	if (settings.alertStyle === 'discord') {
		if (showDiscordBanner(event)) return
	}

	showToastAlert(event, settings, api)
}
