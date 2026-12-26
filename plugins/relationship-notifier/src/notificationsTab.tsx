import { getAssetIdByName } from '@valenced/assets'
import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched, Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { cloneElement, isValidElement, useEffect } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import {
	formatEventMessage,
	getAvatarDecorationUrl,
	getEventIconName,
	isUserEvent,
	normalizeSettings,
} from './log'
import { openEventTarget } from './notify'
import type { JsonStorage } from '@valenced/json-storage'
import type { PluginApi } from '@valenced/plugins/types'
import type { ReactElement, ReactNode } from 'react'
import type { RelationshipEvent, Settings } from './types'

const { AlertActionButton, AlertModal, Text } = Design

const LOCAL_ITEM_KIND = 'hxraira-relationship-event'
const DISMISS_ALERT_KEY = 'hxraira-rel-notifier-dismiss-item'
const DISCORD_EPOCH = 1420070400000

interface LocalInboxItem {
	kind: typeof LOCAL_ITEM_KIND
	id: string
	event: RelationshipEvent
}

interface GenericFeedItem {
	kind?: string
	id?: string
	type?: string
	timestamp?: string
	message?: { timestamp?: string }
	[key: string]: unknown
}

interface FlashListPropsLike {
	data?: unknown[]
	renderItem?: (info: { item: unknown; index: number }) => ReactNode
	keyExtractor?: (item: unknown, index: number) => string
	getItemType?: (item: unknown, index: number, extraData?: unknown) => unknown
	extraData?: unknown
	children?: ReactNode
	[key: string]: unknown
}

interface UserLike {
	avatarDecorationData?: { asset?: string } | null
}

interface UserStoreLike {
	getUser?: (id: string) => UserLike | undefined
}

interface ForYouItemsModule {
	ForYouItems?:
		| ((...args: unknown[]) => ReactNode)
		| { type?: (...args: unknown[]) => ReactNode }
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

function buildRowStylesHook() {
	return Design.createStyles({
		row: {
			flexDirection: 'row',
			alignItems: 'flex-start',
			paddingLeft: 24,
			paddingRight: 16,
			paddingVertical: 12,
			gap: 12,
		},
		rowPressed: {
			backgroundColor: (pickColorToken([
				'BACKGROUND_MODIFIER_ACTIVE',
				'BACKGROUND_MODIFIER_HOVER',
				'BACKGROUND_BASE_LOW',
			]) ?? 'rgba(128,128,128,0.12)') as string,
		},
		avatarWrap: {
			position: 'relative',
			width: 48,
			height: 48,
		},
		avatarFallback: {
			width: 48,
			height: 48,
			alignItems: 'center',
			justifyContent: 'center',
			backgroundColor: (pickColorToken([
				'BACKGROUND_MODIFIER_ACCENT',
				'BACKGROUND_BASE_LOW',
			]) ?? 'rgba(128,128,128,0.22)') as string,
		},
		fallbackGlyph: {
			width: 24,
			height: 24,
			tintColor: (pickColorToken([
				'ICON_PRIMARY',
				'TEXT_DEFAULT',
				'INTERACTIVE_NORMAL',
			]) ?? '#ffffff') as string,
		},
		decoration: {
			position: 'absolute',
			top: -5,
			left: -5,
			width: 58,
			height: 58,
		},
		contentRow: {
			flex: 1,
			flexDirection: 'row',
			alignItems: 'flex-start',
			justifyContent: 'space-between',
			gap: 10,
			paddingTop: 2,
		},
		messageWrap: {
			flex: 1,
		},
	})
}

const fallbackRowStyles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'flex-start',
		paddingLeft: 24,
		paddingRight: 16,
		paddingVertical: 12,
		gap: 12,
	},
	rowPressed: {
		backgroundColor: 'rgba(128,128,128,0.12)',
	},
	avatarWrap: {
		position: 'relative',
		width: 48,
		height: 48,
	},
	avatarFallback: {
		width: 48,
		height: 48,
		alignItems: 'center',
		justifyContent: 'center',
		backgroundColor: 'rgba(128,128,128,0.22)',
	},
	fallbackGlyph: {
		width: 24,
		height: 24,
		tintColor: '#ffffff',
	},
	decoration: {
		position: 'absolute',
		top: -5,
		left: -5,
		width: 58,
		height: 58,
	},
	contentRow: {
		flex: 1,
		flexDirection: 'row',
		alignItems: 'flex-start',
		justifyContent: 'space-between',
		gap: 10,
		paddingTop: 2,
	},
	messageWrap: {
		flex: 1,
	},
})

let cachedRowStylesHook: ReturnType<typeof buildRowStylesHook> | null = null
let rowStylesFailed = false

function useRowStyles() {
	if (!cachedRowStylesHook && !rowStylesFailed) {
		try {
			cachedRowStylesHook = buildRowStylesHook()
		} catch {
			rowStylesFailed = true
		}
	}
	return cachedRowStylesHook ? cachedRowStylesHook() : fallbackRowStyles
}

function resolveDecorationUrl(event: RelationshipEvent): string | undefined {
	if (!isUserEvent(event.kind)) return undefined
	try {
		const userStore = Stores?.UserStore as unknown as UserStoreLike | undefined
		const liveAsset = userStore?.getUser?.(event.targetId)?.avatarDecorationData
			?.asset
		if (liveAsset) return getAvatarDecorationUrl(liveAsset)
	} catch {}
	return getAvatarDecorationUrl(event.avatarDecorationAsset)
}

function parseSnowflakeTimestamp(id: string | undefined): number | null {
	if (!id || !/^\d{17,20}$/.test(id)) return null
	const num = Number(id)
	if (!Number.isFinite(num)) return null
	const ts = Math.floor(num / 4194304) + DISCORD_EPOCH
	return ts > DISCORD_EPOCH ? ts : null
}

function formatCompactTime(timestamp: number, now = Date.now()): string {
	const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000))
	if (diffSec < 60) return 'now'
	const diffMin = Math.floor(diffSec / 60)
	if (diffMin < 60) return `${diffMin}m`
	const diffHr = Math.floor(diffMin / 60)
	if (diffHr < 24) return `${diffHr}h`
	const diffDay = Math.floor(diffHr / 24)
	if (diffDay < 30) return `${diffDay}d`
	const diffMo = Math.floor(diffDay / 30)
	if (diffMo < 12) return `${diffMo}mo`
	return `${Math.floor(diffMo / 12)}y`
}

function getFeedItemTimestamp(item: GenericFeedItem): number | null {
	const iso = item.message?.timestamp ?? item.timestamp
	if (typeof iso === 'string') {
		const parsed = Date.parse(iso)
		if (Number.isFinite(parsed)) return parsed
	}
	return parseSnowflakeTimestamp(item.id)
}

function isHoistedFriendItem(item: GenericFeedItem): boolean {
	if (item.kind === 'hoisted-items-header') return true
	if (item.kind !== 'notification-center-item') return false
	return (
		item.type === 'INCOMING_FRIEND_REQUESTS' ||
		item.type === 'FRIEND_REQUESTS_GROUPED' ||
		item.type === 'INCOMING_GAME_FRIEND_REQUESTS' ||
		item.type === 'MOBILE_NATIVE_UPDATE_AVAILABLE'
	)
}

function isRegularActivityItem(item: GenericFeedItem | undefined): boolean {
	if (!item || typeof item !== 'object') return false
	return item.kind === 'notification-center-item' && !isHoistedFriendItem(item)
}

function mergeHistoryIntoFeed(
	rawData: unknown[],
	history: RelationshipEvent[],
): unknown[] {
	if (history.length === 0) return rawData

	const localItems: LocalInboxItem[] = [...history]
		.sort((a, b) => b.timestamp - a.timestamp)
		.map(event => ({
			kind: LOCAL_ITEM_KIND,
			id: `hxraira-rel-${event.id}`,
			event,
		}))

	if (rawData.length === 0) return localItems

	let firstActivityIdx = -1
	let lastActivityIdx = -1
	for (let i = 0; i < rawData.length; i++) {
		if (isRegularActivityItem(rawData[i] as GenericFeedItem | undefined)) {
			if (firstActivityIdx === -1) firstActivityIdx = i
			lastActivityIdx = i
		}
	}

	if (firstActivityIdx === -1) {
		return [...localItems, ...rawData]
	}

	const result: unknown[] = rawData.slice(0, firstActivityIdx)
	let li = 0

	for (let i = firstActivityIdx; i < rawData.length; i++) {
		const cur = rawData[i] as GenericFeedItem | undefined
		if (isRegularActivityItem(cur)) {
			const curTs = getFeedItemTimestamp(cur as GenericFeedItem)
			if (curTs != null) {
				while (
					li < localItems.length &&
					localItems[li].event.timestamp >= curTs
				) {
					result.push(localItems[li++])
				}
			}
		}

		result.push(cur)

		if (i === lastActivityIdx) {
			while (li < localItems.length) {
				result.push(localItems[li++])
			}
		}
	}

	return result
}

function RelationshipInboxRow({
	event,
	onPressEvent,
	onDismiss,
}: {
	event: RelationshipEvent
	onPressEvent: (event: RelationshipEvent) => void
	onDismiss: (id: string) => void
}) {
	const styles = useRowStyles()
	const isUser = isUserEvent(event.kind)
	const radius = isUser ? 24 : 12
	const fallbackAsset = getAssetIdByName(getEventIconName(event.kind))
	const decorationUrl = resolveDecorationUrl(event)
	const textColor = event.seen ? 'text-muted' : 'text-default'

	const confirmDismiss = () => {
		AlertActionCreators.openAlert(
			DISMISS_ALERT_KEY,
			<AlertModal
				title="Remove Notification"
				content={`Remove this notification for ${event.name}?`}
				actions={[
					<AlertActionButton
						key="remove"
						text="Remove"
						variant="destructive"
						onPress={() => {
							AlertActionCreators.dismissAlert(DISMISS_ALERT_KEY)
							onDismiss(event.id)
							try {
								ToastActionCreators.open(`rel-notifier-rm-${Date.now()}`, {
									text: 'Removed notification',
								})
							} catch {}
						}}
					/>,
					<AlertActionButton
						key="cancel"
						text="Cancel"
						variant="secondary"
						onPress={() => AlertActionCreators.dismissAlert(DISMISS_ALERT_KEY)}
					/>,
				]}
			/>,
		)
	}

	return (
		<Pressable
			accessibilityRole="button"
			onPress={() => onPressEvent(event)}
			onLongPress={confirmDismiss}
			style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
		>
			<View style={styles.avatarWrap}>
				{event.avatarUrl ? (
					<Image
						source={{ uri: event.avatarUrl }}
						style={{ width: 48, height: 48, borderRadius: radius }}
					/>
				) : (
					<View style={[styles.avatarFallback, { borderRadius: radius }]}>
						{fallbackAsset != null && (
							<Image source={fallbackAsset} style={styles.fallbackGlyph} />
						)}
					</View>
				)}
				{decorationUrl && (
					<Image source={{ uri: decorationUrl }} style={styles.decoration} />
				)}
			</View>

			<View style={styles.contentRow}>
				<View style={styles.messageWrap}>
					<Text variant="body-md/normal" color={textColor} lineClamp={3}>
						{formatEventMessage(event)}.
					</Text>
				</View>
				<Text variant="body-xs/normal" color="text-muted">
					{formatCompactTime(event.timestamp)}
				</Text>
			</View>
		</Pressable>
	)
}

function patchFlashListTree(
	node: ReactNode,
	history: RelationshipEvent[],
	onPressEvent: (event: RelationshipEvent) => void,
	onDismiss: (id: string) => void,
	depth = 0,
): ReactNode {
	if (depth > 6 || node == null) return node

	if (Array.isArray(node)) {
		let changed = false
		const next = node.map(child => {
			const updated = patchFlashListTree(
				child,
				history,
				onPressEvent,
				onDismiss,
				depth + 1,
			)
			if (updated !== child) changed = true
			return updated
		})
		return changed ? next : node
	}

	if (!isValidElement<FlashListPropsLike>(node)) return node

	const props = node.props
	if (
		props &&
		Array.isArray(props.data) &&
		typeof props.renderItem === 'function'
	) {
		const mergedData = mergeHistoryIntoFeed(props.data, history)
		const origRenderItem = props.renderItem
		const origKeyExtractor = props.keyExtractor
		const origGetItemType = props.getItemType

		const patchedProps: Partial<FlashListPropsLike> = {
			data: mergedData,
			extraData: [props.extraData, history],
			renderItem: info => {
				const item = info?.item as LocalInboxItem | undefined
				if (item?.kind === LOCAL_ITEM_KIND && item.event) {
					return (
						<RelationshipInboxRow
							event={item.event}
							onPressEvent={onPressEvent}
							onDismiss={onDismiss}
						/>
					)
				}
				return origRenderItem(info)
			},
			keyExtractor: (item, index) => {
				const local = item as LocalInboxItem | undefined
				if (local?.kind === LOCAL_ITEM_KIND && local.id) {
					return local.id
				}
				if (typeof origKeyExtractor === 'function') {
					return origKeyExtractor(item, index)
				}
				return String(index)
			},
		}

		if (typeof origGetItemType === 'function') {
			patchedProps.getItemType = (item, index, extraData) => {
				const local = item as LocalInboxItem | undefined
				if (local?.kind === LOCAL_ITEM_KIND) {
					return LOCAL_ITEM_KIND
				}
				return origGetItemType(item, index, extraData)
			}
		}

		return cloneElement(node as ReactElement<FlashListPropsLike>, patchedProps)
	}

	if (props?.children !== undefined) {
		const nextChildren = patchFlashListTree(
			props.children,
			history,
			onPressEvent,
			onDismiss,
			depth + 1,
		)
		if (nextChildren !== props.children) {
			return cloneElement(
				node as ReactElement<{ children?: ReactNode }>,
				undefined,
				nextChildren,
			)
		}
	}

	return node
}

export function patchNotificationsTab(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
	storage: JsonStorage<Settings>,
): void {
	let patched = false
	const shownUnseenIds = new Set<string>()

	const markIdsSeen = (ids: Iterable<string>) => {
		const idSet = new Set(ids)
		if (idSet.size === 0) return
		const current = normalizeSettings(
			storage.cache as Partial<Settings> | undefined,
		)
		let changed = false
		const nextHistory = current.history.map(ev => {
			if (!ev.seen && idSet.has(ev.id)) {
				changed = true
				return { ...ev, seen: true }
			}
			return ev
		})
		if (changed) {
			void storage.set({ ...current, history: nextHistory }, true)
		}
	}

	const flushShownUnseen = () => {
		if (shownUnseenIds.size === 0) return
		const ids = [...shownUnseenIds]
		shownUnseenIds.clear()
		markIdsSeen(ids)
	}

	const handlePressEvent = (event: RelationshipEvent) => {
		if (!event.seen) {
			shownUnseenIds.delete(event.id)
			markIdsSeen([event.id])
		}
		openEventTarget(event)
	}

	const dismissEvent = (eventId: string) => {
		shownUnseenIds.delete(eventId)
		const current = normalizeSettings(
			storage.cache as Partial<Settings> | undefined,
		)
		const nextHistory = current.history.filter(ev => ev.id !== eventId)
		void storage.set({ ...current, history: nextHistory }, true)
	}

	cleanup(
		() => {
			shownUnseenIds.clear()
		},
		onFluxEventDispatched<{ active?: boolean }>(
			'NOTIFICATION_CENTER_SET_ACTIVE',
			payload => {
				if (payload?.active === false) {
					flushShownUnseen()
				}
				return payload
			},
		),
		onFluxEventDispatched<{ focused?: boolean }>(
			'NOTIFICATION_CENTER_TAB_FOCUSED',
			payload => {
				if (payload?.focused === false) {
					flushShownUnseen()
				}
				return payload
			},
		),
	)

	const wrapForYouItems = (
		args: unknown[],
		orig: (...a: unknown[]) => ReactNode,
		thisArg: unknown,
	): ReactNode => {
		const settings = normalizeSettings(
			storage.use() as Partial<Settings> | undefined,
		)
		useEffect(() => {
			for (const ev of settings.history) {
				if (!ev.seen) shownUnseenIds.add(ev.id)
			}
		}, [settings.history])

		useEffect(() => {
			return () => {
				flushShownUnseen()
			}
		}, [])

		const res = Reflect.apply(orig, thisArg, args)
		if (settings.history.length === 0) return res
		try {
			return patchFlashListTree(
				res,
				settings.history,
				handlePressEvent,
				dismissEvent,
			)
		} catch {
			return res
		}
	}

	cleanup(
		getModules(withProps<ForYouItemsModule>('ForYouItems'), mod => {
			if (patched || !mod) return
			const comp = mod.ForYouItems
			if (typeof comp === 'function') {
				patched = true
				cleanup(
					safeInstead(
						mod as { ForYouItems: (...args: unknown[]) => ReactNode },
						'ForYouItems',
						function (args, orig) {
							return wrapForYouItems(args, orig, this)
						},
					),
				)
			} else if (
				comp &&
				typeof comp === 'object' &&
				typeof comp.type === 'function'
			) {
				patched = true
				cleanup(
					safeInstead(
						comp as { type: (...args: unknown[]) => ReactNode },
						'type',
						function (args, orig) {
							return wrapForYouItems(args, orig, this)
						},
					),
				)
			}
		}),
	)
}
