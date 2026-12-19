import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { ScrollView, View } from 'react-native'
import {
	getPluginMeta,
	movePinnedId,
	normalizeSettings,
	togglePinnedId,
	updatePinnedMeta,
} from './types'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { Settings } from './types'

const { Button, Stack, TableRow, TableRowGroup, TableSwitchRow } = Design

type SettingsProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

export default function SettingsComponent({ api }: SettingsProps) {
	const storage = api.jsonStorage
	const pluginSettings = api.pluginSettings
	const PluginIcon = pluginSettings?.components?.PluginIcon

	const settings = normalizeSettings(
		storage.use() as Partial<Settings> | undefined,
	)

	const pinnedEntries = settings.pinnedIds.map(id => {
		const meta = getPluginMeta(id, settings.pinnedMeta)
		return {
			id,
			name: meta.name,
			icon: meta.icon,
		}
	})

	const renderIcon = (icon?: string) => {
		if (PluginIcon) {
			return <PluginIcon icon={icon} size={22} />
		}
		return <TableRowAssetIcon name={icon || 'PinIcon'} />
	}

	return (
		<Page>
			<ScrollView
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ paddingBottom: 36 }}
			>
				<Stack spacing={20}>
					<TableRowGroup title="Display" hasIcons>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="PinIcon" />}
							label="Show Pin Icon on Pinned Plugins"
							subLabel="Displays a small pin icon next to pinned plugin names in the Plugins tab."
							value={settings.showPinnedBadge}
							onValueChange={showPinnedBadge => {
								void storage.set({ showPinnedBadge })
							}}
						/>
					</TableRowGroup>

					<TableRowGroup
						title={`Pinned Order (${pinnedEntries.length})`}
						hasIcons
					>
						{pinnedEntries.length === 0 ? (
							<TableRow
								icon={<TableRowAssetIcon name="PinIcon" />}
								label="No pinned plugins yet"
								subLabel="Tap any plugin in the Plugins tab and press Pin."
							/>
						) : (
							pinnedEntries.map((entry, idx) => (
								<TableRow
									key={entry.id}
									icon={renderIcon(entry.icon)}
									label={entry.name}
									onPress={() => {
										try {
											if (pluginSettings?.hasPluginSettings(entry.id)) {
												pluginSettings.openPluginSettings(entry.id)
											}
										} catch {}
									}}
									trailing={
										<View
											style={{
												flexDirection: 'row',
												alignItems: 'center',
												gap: 6,
											}}
										>
											<Button
												text="↑"
												size="sm"
												variant="secondary"
												disabled={idx === 0}
												onPress={() => {
													void storage.set({
														pinnedIds: movePinnedId(
															settings.pinnedIds,
															entry.id,
															-1,
														),
													})
												}}
											/>
											<Button
												text="↓"
												size="sm"
												variant="secondary"
												disabled={idx === pinnedEntries.length - 1}
												onPress={() => {
													void storage.set({
														pinnedIds: movePinnedId(
															settings.pinnedIds,
															entry.id,
															1,
														),
													})
												}}
											/>
											<Button
												text="Unpin"
												size="sm"
												variant="destructive"
												onPress={() => {
													const nextIds = togglePinnedId(
														settings.pinnedIds,
														entry.id,
													)
													const nextMeta = updatePinnedMeta(
														settings.pinnedMeta,
														entry.id,
														false,
													)
													void storage.set({
														pinnedIds: nextIds,
														pinnedMeta: nextMeta,
													})
												}}
											/>
										</View>
									}
								/>
							))
						)}
					</TableRowGroup>
				</Stack>
			</ScrollView>
		</Page>
	)
}
