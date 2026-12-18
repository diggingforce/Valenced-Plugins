import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { ScrollView } from 'react-native'
import { normalizeSettings } from './types'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { HideVoiceDockMode, Settings } from './types'

const { Stack, TableRadioGroup, TableRadioRow, TableRowGroup, TableSwitchRow } =
	Design

type SettingsProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

export default function SettingsComponent({
	api: { jsonStorage: storage },
}: SettingsProps) {
	const settings = normalizeSettings(
		storage.use() as Partial<Settings> | undefined,
	)

	const update = (patch: Partial<Settings>) => {
		void storage.set(patch)
	}

	return (
		<Page>
			<ScrollView
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ paddingBottom: 36 }}
			>
				<Stack spacing={20}>
					<TableRowGroup title="You Bar Buttons" hasIcons>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="PhoneHangUpIcon" />}
							label="Disconnect"
							subLabel="Red hang-up button to leave the call."
							value={settings.showDisconnect}
							onValueChange={showDisconnect => update({ showDisconnect })}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="SoundboardIcon" />}
							label="Soundboard"
							subLabel="Opens the soundboard picker for the current call."
							value={settings.showSoundboard}
							onValueChange={showSoundboard => update({ showSoundboard })}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="MicrophoneIcon" />}
							label="Mute"
							subLabel="Turn off if Discord already puts a mute button in your You Bar."
							value={settings.showMute}
							onValueChange={showMute => update({ showMute })}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="HeadphonesIcon" />}
							label="Deafen"
							subLabel="Turn off if Discord already puts a deafen button in your You Bar."
							value={settings.showDeafen}
							onValueChange={showDeafen => update({ showDeafen })}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="BellIcon" />}
							label="Hide Notifications Bell"
							subLabel="Hides the bell while you're in a call so there's more room."
							value={settings.hideNotificationsInCall}
							onValueChange={hideNotificationsInCall =>
								update({ hideNotificationsInCall })
							}
						/>
					</TableRowGroup>

					<TableRadioGroup
						title="Bottom Voice Bar"
						defaultValue={settings.hideVoiceDock}
						onChange={(hideVoiceDock: HideVoiceDockMode) =>
							update({ hideVoiceDock })
						}
					>
						<TableRadioRow
							label="Always hidden"
							subLabel="Hides Discord's bottom voice bar during calls."
							value="always"
						/>
						<TableRadioRow
							label="Always visible"
							subLabel="Keeps Discord's bottom voice bar visible during calls."
							value="never"
						/>
					</TableRadioGroup>
				</Stack>
			</ScrollView>
		</Page>
	)
}
