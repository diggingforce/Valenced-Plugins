import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Image, ScrollView, View } from 'react-native'
import {
	formatEventMessage,
	formatRelativeTime,
	getEventIconName,
	isUserEvent,
	normalizeSettings,
} from './log'
import { openEventTarget } from './notify'
import { TOAST_DURATION_STEPS } from './types'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { AlertStyle, Settings } from './types'

const {
	AlertActionButton,
	AlertModal,
	Button,
	Stack,
	TableRadioGroup,
	TableRadioRow,
	TableRow,
	TableRowGroup,
	TableSwitchRow,
} = Design

type SettingsProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

const CLEAR_ALERT_KEY = 'hxraira-relationship-notifier-clear'

function showQuickToast(text: string): void {
	try {
		ToastActionCreators.open(`rel-notifier-ui-${Date.now()}`, { text })
	} catch {}
}

interface StepperRowProps {
	label: string
	subLabel?: string
	steps: readonly number[]
	value: number
	format: (value: number) => string
	onChange: (value: number) => void
}

function StepperRow({
	label,
	subLabel,
	steps,
	value,
	format,
	onChange,
}: StepperRowProps) {
	let idx = steps.indexOf(value)
	if (idx === -1) {
		idx = 0
		for (let i = 1; i < steps.length; i++) {
			if (Math.abs(steps[i] - value) < Math.abs(steps[idx] - value)) {
				idx = i
			}
		}
	}

	return (
		<TableRow
			label={label}
			subLabel={subLabel}
			trailing={
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
					<Button
						text="-"
						size="sm"
						variant="secondary"
						disabled={idx <= 0}
						onPress={() => onChange(steps[idx - 1])}
					/>
					<TableRow.TrailingText text={format(steps[idx])} />
					<Button
						text="+"
						size="sm"
						variant="secondary"
						disabled={idx >= steps.length - 1}
						onPress={() => onChange(steps[idx + 1])}
					/>
				</View>
			}
		/>
	)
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
							showQuickToast('Cleared relationship history')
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
					<TableRadioGroup
						title="Alert Style"
						defaultValue={settings.alertStyle}
						onChange={(value: string) => {
							if (value === 'discord' || value === 'toast' || value === 'off') {
								update({ alertStyle: value as AlertStyle })
							}
						}}
					>
						<TableRadioRow
							label="Discord Notification"
							subLabel="Native Discord banner at the top of the screen."
							value="discord"
						/>
						<TableRadioRow
							label="Toast"
							subLabel="Compact pop-up toast alert."
							value="toast"
						/>
						<TableRadioRow
							label="Off"
							subLabel="Do not show alerts. Events are still saved in history."
							value="off"
						/>
					</TableRadioGroup>

					{settings.alertStyle !== 'off' && (
						<TableRowGroup title="Alert Options" hasIcons>
							<TableSwitchRow
								icon={<TableRowAssetIcon name="BellIcon" />}
								label="Play Sound"
								subLabel="Play Discord's notification sound when an alert appears."
								value={settings.playSound}
								onValueChange={playSound => update({ playSound })}
							/>
							{settings.alertStyle === 'toast' && (
								<StepperRow
									label="Toast Duration"
									subLabel="How long toast alerts stay on screen."
									steps={TOAST_DURATION_STEPS}
									value={settings.toastDurationMs}
									format={v => `${v / 1000}s`}
									onChange={toastDurationMs => update({ toastDurationMs })}
								/>
							)}
						</TableRowGroup>
					)}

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
									subLabel={`${formatRelativeTime(event.timestamp)} • ${
										isUserEvent(event.kind)
											? 'Tap to open profile'
											: `ID: ${event.targetId} (tap to copy)`
									}`}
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
									onPress={() => openEventTarget(event)}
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
