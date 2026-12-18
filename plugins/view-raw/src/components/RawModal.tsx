import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { useMemo, useState } from 'react'
import {
	Platform,
	Text as RNText,
	ScrollView,
	StyleSheet,
	View,
} from 'react-native'
import { formatMessageDetails, formatMessageJson } from '../format'
import type { DiscordMessageLike, RawTab, Settings } from '../types'

const { AlertActionButton, AlertModal, Button } = Design

const MODAL_KEY = 'hxraira-view-raw-modal'

interface RawModalProps {
	message: DiscordMessageLike
	channelId?: string
	guildId?: string
	settings: Settings
}

interface ThemeStoreLike {
	theme?: string
	getState?: () => { theme?: string }
}

function getThemeColors() {
	let theme = 'dark'
	try {
		const store = Stores.ThemeStore as ThemeStoreLike | undefined
		theme = store?.getState?.()?.theme || store?.theme || 'dark'
	} catch {}

	const isDark = theme.toLowerCase() !== 'light'
	const tokenModule = Tokens?.default
	const colors = tokenModule?.colors as Record<string, unknown> | undefined
	const resolver = tokenModule?.internal?.resolveSemanticColor as
		| ((t: string, c: unknown) => string | undefined)
		| undefined

	const resolve = (keys: string[], fallback: string): string => {
		if (colors && typeof resolver === 'function') {
			for (const key of keys) {
				if (!colors[key]) continue
				try {
					const val = resolver(theme, colors[key])
					if (typeof val === 'string' && val) return val
				} catch {}
			}
		}
		return fallback
	}

	return {
		text: resolve(
			[
				'TEXT_DEFAULT',
				'TEXT_NORMAL',
				'TEXT_STRONG',
				'INTERACTIVE_TEXT_DEFAULT',
			],
			isDark ? '#f2f3f5' : '#313338',
		),
		muted: resolve(
			['TEXT_MUTED', 'TEXT_SUBTLE', 'HEADER_SECONDARY'],
			isDark ? '#949ba4' : '#5c5f66',
		),
		boxBg: resolve(
			[
				'BACKGROUND_BASE_LOWEST',
				'BACKGROUND_TERTIARY',
				'BG_BASE_TERTIARY',
				'BACKGROUND_SECONDARY',
			],
			isDark ? '#111214' : '#f2f3f5',
		),
		border: resolve(
			['BORDER_SUBTLE', 'BORDER_MUTED', 'BACKGROUND_MODIFIER_ACCENT'],
			isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.1)',
		),
	}
}

const styles = StyleSheet.create({
	tabRow: {
		flexDirection: 'row',
		gap: 8,
		marginBottom: 10,
	},
	box: {
		maxHeight: 320,
		borderRadius: 10,
		borderWidth: 1,
		padding: 12,
	},
	codeText: {
		fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
		fontSize: 12,
		lineHeight: 18,
	},
})

function showToast(text: string): void {
	try {
		ToastActionCreators.open(`view-raw-${Date.now()}`, { text })
	} catch {}
}

function RawModalContent({
	message,
	channelId,
	guildId,
	settings,
}: RawModalProps) {
	const [tab, setTab] = useState<RawTab>(settings.defaultTab)
	const colors = useMemo(() => getThemeColors(), [])

	const rawContent = message.content ?? ''
	const detailsText = useMemo(
		() => formatMessageDetails(message, channelId, guildId),
		[message, channelId, guildId],
	)
	const jsonText = useMemo(
		() => formatMessageJson(message, settings.compactJson),
		[message, settings.compactJson],
	)

	const isEmptyContent = tab === 'content' && !rawContent
	const activeText =
		tab === 'content'
			? rawContent || '(empty message content)'
			: tab === 'details'
				? detailsText
				: jsonText

	const copyLabel =
		tab === 'content'
			? 'Copy Raw Text'
			: tab === 'details'
				? 'Copy Details'
				: 'Copy JSON'

	const handleCopy = () => {
		const payload =
			tab === 'content'
				? rawContent
				: tab === 'details'
					? detailsText
					: jsonText
		Clipboard.setString(payload)
		showToast(`Copied ${tab === 'content' ? 'raw text' : tab}`)
	}

	const close = () => {
		try {
			AlertActionCreators.dismissAlert(MODAL_KEY)
		} catch {}
	}

	return (
		<AlertModal
			title="View Raw"
			extraContent={
				<View style={{ paddingTop: 4 }}>
					<View style={styles.tabRow}>
						<Button
							text="Raw"
							size="sm"
							variant={tab === 'content' ? 'primary' : 'secondary'}
							onPress={() => setTab('content')}
						/>
						<Button
							text="Details"
							size="sm"
							variant={tab === 'details' ? 'primary' : 'secondary'}
							onPress={() => setTab('details')}
						/>
						<Button
							text="JSON"
							size="sm"
							variant={tab === 'json' ? 'primary' : 'secondary'}
							onPress={() => setTab('json')}
						/>
					</View>

					<ScrollView
						style={[
							styles.box,
							{
								backgroundColor: colors.boxBg,
								borderColor: colors.border,
							},
						]}
						nestedScrollEnabled
					>
						<RNText
							selectable
							style={[
								styles.codeText,
								{ color: isEmptyContent ? colors.muted : colors.text },
							]}
						>
							{activeText}
						</RNText>
					</ScrollView>
				</View>
			}
			actions={[
				<AlertActionButton
					key="copy"
					text={copyLabel}
					variant="primary"
					onPress={handleCopy}
				/>,
				<AlertActionButton
					key="close"
					text="Close"
					variant="secondary"
					onPress={close}
				/>,
			]}
		/>
	)
}

export function openRawModal(
	message: DiscordMessageLike,
	settings: Settings,
	channelId?: string,
	guildId?: string,
): void {
	AlertActionCreators.openAlert(
		MODAL_KEY,
		<RawModalContent
			message={message}
			channelId={channelId}
			guildId={guildId}
			settings={settings}
		/>,
	)
}
