import { getAssetIdByName } from '@valenced/assets'
import { AlertActionCreators } from '@valenced/discord/actions'
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { after } from '@valenced/patcher'
import { useEffect, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import {
	cancelQueuedItem,
	clearChannelQueue,
	formatCountdown,
	getChannelLabel,
	showToast,
	useChannelQueue,
} from '../queue'
import type { PluginApi } from '@valenced/plugins/types'
import type { ReactNode } from 'react'
import type { Settings } from '../types'

const { AlertActionButton, AlertModal, Button, Text } = Design

const QUEUE_MODAL_KEY = 'hxraira-slowmode-queue-modal'

interface SelectedChannelStoreLike {
	getChannelId?: () => string | null | undefined
	addChangeListener?: (fn: () => void) => void
	removeChangeListener?: (fn: () => void) => void
}

interface ContextBarModule {
	default?:
		| ((...args: unknown[]) => ReactNode)
		| { type?: (...args: unknown[]) => ReactNode }
	ChatInputReplyBar?: unknown
}

function pickColorToken(keys: string[]): unknown {
	const colors = Tokens?.default?.colors as Record<string, unknown> | undefined
	if (!colors) return undefined
	for (const key of keys) {
		if (colors[key] !== undefined) return colors[key]
	}
	return undefined
}

function buildStylesHook() {
	return Design.createStyles({
		bar: {
			flexDirection: 'row',
			alignItems: 'center',
			justifyContent: 'space-between',
			paddingHorizontal: 14,
			paddingVertical: 8,
			backgroundColor: 'transparent',
			borderBottomWidth: StyleSheet.hairlineWidth,
			borderBottomColor: (pickColorToken([
				'BORDER_SUBTLE',
				'BORDER_FAINT',
				'BACKGROUND_MODIFIER_ACCENT',
			]) ?? 'rgba(128,128,128,0.2)') as string,
			gap: 10,
		},
		barInfo: {
			flex: 1,
			flexDirection: 'row',
			alignItems: 'center',
			gap: 10,
		},
		icon: {
			width: 18,
			height: 18,
			tintColor: (pickColorToken([
				'ICON_MUTED',
				'TEXT_MUTED',
				'INTERACTIVE_NORMAL',
			]) ?? '#b5bac1') as string,
		},
		textCol: {
			flex: 1,
			gap: 1,
		},
		modalScroll: {
			maxHeight: 280,
		},
		modalList: {
			gap: 8,
		},
		modalItem: {
			flexDirection: 'row',
			alignItems: 'center',
			justifyContent: 'space-between',
			padding: 10,
			borderRadius: 12,
			borderWidth: StyleSheet.hairlineWidth,
			backgroundColor: (pickColorToken([
				'BACKGROUND_BASE_LOW',
				'BACKGROUND_BASE_LOWER',
				'BACKGROUND_BASE_LOWEST',
				'BACKGROUND_SECONDARY',
			]) ?? 'rgba(128,128,128,0.12)') as string,
			borderColor: (pickColorToken([
				'BORDER_SUBTLE',
				'BORDER_FAINT',
				'BACKGROUND_MODIFIER_ACCENT',
			]) ?? 'rgba(128,128,128,0.2)') as string,
			gap: 10,
		},
		modalItemText: {
			flex: 1,
			gap: 2,
		},
	})
}

const fallbackStyles = StyleSheet.create({
	bar: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		paddingHorizontal: 14,
		paddingVertical: 8,
		backgroundColor: 'transparent',
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: 'rgba(128,128,128,0.2)',
		gap: 10,
	},
	barInfo: {
		flex: 1,
		flexDirection: 'row',
		alignItems: 'center',
		gap: 10,
	},
	icon: {
		width: 18,
		height: 18,
		tintColor: '#b5bac1',
	},
	textCol: {
		flex: 1,
		gap: 1,
	},
	modalScroll: {
		maxHeight: 280,
	},
	modalList: {
		gap: 8,
	},
	modalItem: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		padding: 10,
		borderRadius: 12,
		borderWidth: StyleSheet.hairlineWidth,
		backgroundColor: 'rgba(128,128,128,0.12)',
		borderColor: 'rgba(128,128,128,0.2)',
		gap: 10,
	},
	modalItemText: {
		flex: 1,
		gap: 2,
	},
})

let cachedStylesHook: ReturnType<typeof buildStylesHook> | null = null
let stylesHookFailed = false

function useThemedStyles() {
	if (!cachedStylesHook && !stylesHookFailed) {
		try {
			cachedStylesHook = buildStylesHook()
		} catch {
			stylesHookFailed = true
		}
	}
	return cachedStylesHook ? cachedStylesHook() : fallbackStyles
}

function useSelectedChannelId(): string | null {
	const read = (): string | null => {
		try {
			const store = Stores.SelectedChannelStore as
				| SelectedChannelStoreLike
				| undefined
			return store?.getChannelId?.() ?? null
		} catch {
			return null
		}
	}

	const [channelId, setChannelId] = useState<string | null>(read)

	useEffect(() => {
		const store = Stores.SelectedChannelStore as
			| SelectedChannelStoreLike
			| undefined
		const sync = () => setChannelId(read())
		sync()
		store?.addChangeListener?.(sync)
		return () => {
			store?.removeChangeListener?.(sync)
		}
	}, [])

	return channelId
}

function formatPreview(content: string): string {
	return content.replace(/\s+/g, ' ').trim()
}

function QueueModalContent({ channelId }: { channelId: string }) {
	const queue = useChannelQueue(channelId)
	const [now, setNow] = useState(() => Date.now())
	const styles = useThemedStyles()

	useEffect(() => {
		if (queue.items.length === 0) return
		const id = setInterval(() => setNow(Date.now()), 500)
		return () => clearInterval(id)
	}, [queue.items.length])

	const close = () => {
		try {
			AlertActionCreators.dismissAlert(QUEUE_MODAL_KEY)
		} catch {}
	}

	const subtitle =
		queue.items.length === 0
			? `No messages queued in ${getChannelLabel(channelId)}.`
			: queue.sending
				? `Sending next message in ${getChannelLabel(channelId)}...`
				: `Next message in ${getChannelLabel(channelId)} sends in ${formatCountdown(
						(queue.nextSendAt ?? now) - now,
					)}.`

	return (
		<AlertModal
			title={`Slowmode Queue (${queue.items.length})`}
			content={subtitle}
			extraContent={
				queue.items.length > 0 ? (
					<ScrollView
						style={styles.modalScroll}
						showsVerticalScrollIndicator={false}
					>
						<View style={styles.modalList}>
							{queue.items.map((item, idx) => (
								<View key={item.id} style={styles.modalItem}>
									<View style={styles.modalItemText}>
										<Text variant="body-xs/semibold" color="text-muted">
											{idx === 0 && queue.sending
												? '#1 · Sending...'
												: `#${idx + 1}`}
										</Text>
										<Text
											variant="body-sm/normal"
											color="text-default"
											lineClamp={3}
										>
											{formatPreview(item.content)}
										</Text>
									</View>
									<Button
										text="Cancel"
										size="sm"
										variant="destructive"
										disabled={idx === 0 && queue.sending}
										onPress={() => {
											cancelQueuedItem(channelId, item.id)
										}}
									/>
								</View>
							))}
						</View>
					</ScrollView>
				) : undefined
			}
			actions={
				<>
					{queue.items.length > 0 && (
						<AlertActionButton
							text="Clear All"
							variant="destructive"
							onPress={() => {
								clearChannelQueue(channelId)
								showToast(
									`slowmode-queue-clear-${Date.now()}`,
									'Cleared queued messages.',
								)
								close()
							}}
						/>
					)}
					<AlertActionButton text="Close" variant="secondary" onPress={close} />
				</>
			}
		/>
	)
}

export function openQueueModal(channelId: string): void {
	try {
		AlertActionCreators.openAlert(
			QUEUE_MODAL_KEY,
			<QueueModalContent channelId={channelId} />,
		)
	} catch {}
}

function SlowmodeQueueBar() {
	const channelId = useSelectedChannelId()
	const queue = useChannelQueue(channelId)
	const [now, setNow] = useState(() => Date.now())
	const styles = useThemedStyles()

	useEffect(() => {
		if (queue.items.length === 0) return
		setNow(Date.now())
		const id = setInterval(() => setNow(Date.now()), 500)
		return () => clearInterval(id)
	}, [queue.items.length])

	if (!channelId || queue.items.length === 0) return null

	const first = queue.items[0]
	const remainingMs = queue.nextSendAt != null ? queue.nextSendAt - now : 0
	const countdown = formatCountdown(remainingMs)
	const iconId =
		getAssetIdByName('ClockWarningIcon') ?? getAssetIdByName('ClockIcon')

	const statusText = queue.sending
		? 'Sending queued message...'
		: queue.items.length === 1
			? `Queued · Sending in ${countdown}`
			: `Queued (${queue.items.length}) · Next in ${countdown}`

	const handleCancelPress = () => {
		if (queue.items.length === 1) {
			cancelQueuedItem(channelId, first.id)
			showToast(
				`slowmode-queue-cancel-${Date.now()}`,
				'Cancelled queued message.',
			)
		} else {
			const count = clearChannelQueue(channelId)
			showToast(
				`slowmode-queue-clear-${Date.now()}`,
				`Cancelled ${count} queued messages.`,
			)
		}
	}

	return (
		<View style={styles.bar}>
			<Pressable
				style={styles.barInfo}
				onPress={() => openQueueModal(channelId)}
			>
				{iconId != null && <Image source={iconId} style={styles.icon} />}
				<View style={styles.textCol}>
					<Text
						variant="body-xs/semibold"
						color="text-default"
						lineClamp={1}
						tabularNumbers
					>
						{statusText}
					</Text>
					<Text variant="body-xs/normal" color="text-muted" lineClamp={1}>
						{formatPreview(first.content)}
					</Text>
				</View>
			</Pressable>

			<Button
				text={queue.items.length === 1 ? 'Cancel' : 'Clear'}
				size="sm"
				variant="secondary"
				disabled={queue.items.length === 1 && queue.sending}
				onPress={handleCancelPress}
			/>
		</View>
	)
}

export function patchChatBar(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
): void {
	let patchedBar = false

	cleanup(
		getModules(
			withProps<ContextBarModule>('ChatInputReplyBar'),
			mod => {
				if (patchedBar || !mod) return
				const def = mod.default
				try {
					if (typeof def === 'function') {
						patchedBar = true
						cleanup(
							after(
								mod as { default: (...args: unknown[]) => ReactNode },
								'default',
								res => (
									<>
										{res}
										<SlowmodeQueueBar />
									</>
								),
							),
						)
					} else if (
						def &&
						typeof def === 'object' &&
						'type' in def &&
						typeof def.type === 'function'
					) {
						patchedBar = true
						cleanup(
							after(
								def as { type: (...args: unknown[]) => ReactNode },
								'type',
								res => (
									<>
										{res}
										<SlowmodeQueueBar />
									</>
								),
							),
						)
					}
				} catch {}
			},
			{ returnNamespace: true },
		),
	)
}
