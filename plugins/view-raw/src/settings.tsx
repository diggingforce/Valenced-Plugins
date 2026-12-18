import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { ScrollView } from 'react-native'
import { DefaultSettings } from './types'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { RawTab, Settings } from './types'

const { Stack, TableRadioGroup, TableRadioRow, TableRowGroup, TableSwitchRow } =
	Design

type SettingsProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

export default function SettingsComponent({
	api: { jsonStorage: storage },
}: SettingsProps) {
	const settings: Settings = {
		...DefaultSettings,
		...(storage.use() as Partial<Settings> | undefined),
	}

	return (
		<Page>
			<ScrollView
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ paddingBottom: 32 }}
			>
				<Stack spacing={20}>
					<TableRowGroup title="General" hasIcons>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="TextIcon" />}
							label="Enable View Raw"
							subLabel="Add a View Raw option to the message long-press menu."
							value={settings.enabled}
							onValueChange={enabled => {
								void storage.set({ enabled })
							}}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="PaperPlusIcon" />}
							label="Compact JSON"
							subLabel="Show minified single-line JSON instead of formatted output."
							value={settings.compactJson}
							onValueChange={compactJson => {
								void storage.set({ compactJson })
							}}
						/>
					</TableRowGroup>

					<TableRadioGroup
						title="Default Tab"
						defaultValue={settings.defaultTab}
						onChange={(defaultTab: RawTab) => {
							void storage.set({ defaultTab })
						}}
					>
						<TableRadioRow
							label="Raw Content"
							subLabel="Open on the message's unformatted markdown text."
							value="content"
						/>
						<TableRadioRow
							label="Details"
							subLabel="Open on IDs, snowflake timestamps, and attachment info."
							value="details"
						/>
						<TableRadioRow
							label="JSON"
							subLabel="Open on the full message JSON payload."
							value="json"
						/>
					</TableRadioGroup>
				</Stack>
			</ScrollView>
		</Page>
	)
}
