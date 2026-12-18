import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { useMemo, useState } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { formatMessageDetails, formatMessageJson } from '../format'
import type { DiscordMessageLike, RawTab, Settings } from '../types'

const { AlertActionButton, AlertModal, Button, Text } = Design

const MODAL_KEY = 'hxraira-view-raw-modal'

interface RawModalProps {
	message: DiscordMessageLike
	channelId?: string
	guildId?: string
	settings: Settings
}

const styles = StyleSheet.create({
	tabRow: {
		flexDirection: 'row',
		gap: 8,
		marginBottom: 10,
	},
	box: {
		maxHeight: 320,
		borderRadius: 8,
		padding: 10,
		backgroundColor: 'rgba(0, 0, 0, 0.25)',
	},
	codeText: {
		fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
		fontSize: 12,
		lineHeight: 17,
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

	const rawContent = message.content ?? ''
	const detailsText = useMemo(
		() => formatMessageDetails(message, channelId, guildId),
		[message, channelId, guildId],
	)
	const jsonText = useMemo(
		() => formatMessageJson(message, settings.compactJson),
		[message, settings.compactJson],
	)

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

					<ScrollView style={styles.box} nestedScrollEnabled>
						<Text
							variant="body-sm/normal"
							color="text-normal"
							selectable
							style={styles.codeText}
						>
							{activeText}
						</Text>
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
