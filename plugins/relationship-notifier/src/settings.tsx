import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { Image, ScrollView, View } from 'react-native'
import {
	formatEventMessage,
	formatRelativeTime,
	getEventIconName,
	normalizeSettings,
} from './log'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { Settings } from './types'

const {
	AlertActionButton,
	AlertModal,
	Button,
	Stack,
	TableRow,
	TableRowGroup,
	TableSwitchRow,
} = Design

type SettingsProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

const CLEAR_ALERT_KEY = 'hxraira-relationship-notifier-clear'

function showToast(text: string): void {
	try {
		ToastActionCreators.open(`rel-notifier-ui-${Date.now()}`, { text })
	} catch {}
}

export default function SettingsComponent({
	api: { jsonStorage: storage },
}: SettingsProps) {
	const settings = normalizeSettings(
		storage.use() as Partial<Settings> | undefined,
	)

	const update = (patch: Partial<Settings>) => {
		void storage.set({ ...settings, ...patch }, true)
	}

	const confirmClearHistory = () => {
		AlertActionCreators.openAlert(
			CLEAR_ALERT_KEY,
			<AlertModal
				title="Clear Event History"
				content={`Delete all ${settings.history.length} logged events?`}
				actions={[
					<AlertActionButton
						key="clear"
						text="Clear"
						variant="destructive"
						onPress={() => {
							AlertActionCreators.dismissAlert(CLEAR_ALERT_KEY)
							update({ history: [] })
							showToast('Cleared relationship history')
						}}
					/>,
					<AlertActionButton
						key="cancel"
						text="Cancel"
						variant="secondary"
						onPress={() => AlertActionCreators.dismissAlert(CLEAR_ALERT_KEY)}
					/>,
				]}
			/>,
		)
	}

	return (
		<Page>
			<ScrollView
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ paddingBottom: 36 }}
			>
				<Stack spacing={20}>
					<TableRowGroup title="General" hasIcons>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="BellIcon" />}
							label="Enable Relationship Notifier"
							subLabel="Watch for unfriends, server removals, and group DM changes."
							value={settings.enabled}
							onValueChange={enabled => update({ enabled })}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="ChatDotsIcon" />}
							label="Show Toasts"
							subLabel="Pop up a brief toast when an event happens. Events are still logged when off."
							value={settings.showToasts}
							onValueChange={showToasts => update({ showToasts })}
						/>
					</TableRowGroup>

					<TableRowGroup title="Events to Watch">
						<TableSwitchRow
							label="Friend Removed"
							subLabel="Alert when someone removes you from their friends list."
							value={settings.notifyFriendRemoved}
							onValueChange={notifyFriendRemoved =>
								update({ notifyFriendRemoved })
							}
						/>
						<TableSwitchRow
							label="Removed from Server"
							subLabel="Alert when you are kicked, banned, or removed from a server."
							value={settings.notifyGuildRemoved}
							onValueChange={notifyGuildRemoved =>
								update({ notifyGuildRemoved })
							}
						/>
						<TableSwitchRow
							label="Removed from Group DM"
							subLabel="Alert when you are removed from a group DM."
							value={settings.notifyGroupRemoved}
							onValueChange={notifyGroupRemoved =>
								update({ notifyGroupRemoved })
							}
						/>
						<TableSwitchRow
							label="Member Left Group DM"
							subLabel="Alert when someone else leaves one of your group DMs."
							value={settings.notifyGroupMemberLeft}
							onValueChange={notifyGroupMemberLeft =>
								update({ notifyGroupMemberLeft })
							}
						/>
						<TableSwitchRow
							label="Friend Request Canceled"
							subLabel="Alert when someone cancels an incoming friend request."
							value={settings.notifyRequestCanceled}
							onValueChange={notifyRequestCanceled =>
								update({ notifyRequestCanceled })
							}
						/>
					</TableRowGroup>

					<TableRowGroup title={`Recent History (${settings.history.length})`}>
						{settings.history.length === 0 ? (
							<TableRow
								label="No events yet"
								subLabel="Unfriends, server removals, and group DM events will show up here."
								icon={<TableRowAssetIcon name="BellIcon" />}
							/>
						) : (
							settings.history.map(event => (
								<TableRow
									key={event.id}
									label={formatEventMessage(event)}
									subLabel={`${formatRelativeTime(event.timestamp)} • ID: ${event.targetId} (tap to copy)`}
									icon={
										event.avatarUrl ? (
											<Image
												source={{ uri: event.avatarUrl }}
												style={{ width: 32, height: 32, borderRadius: 16 }}
											/>
										) : (
											<TableRowAssetIcon name={getEventIconName(event.kind)} />
										)
									}
									onPress={() => {
										Clipboard.setString(event.targetId)
										showToast(`Copied ID ${event.targetId}`)
									}}
								/>
							))
						)}
					</TableRowGroup>

					{settings.history.length > 0 && (
						<View style={{ paddingHorizontal: 16 }}>
							<Button
								text="Clear History"
								variant="destructive"
								onPress={confirmClearHistory}
							/>
						</View>
					)}
				</Stack>
			</ScrollView>
		</Page>
	)
}
