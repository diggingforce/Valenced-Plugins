import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { ScrollView } from 'react-native'
import { DefaultSettings, PLATFORMS } from './types'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { PlatformKey, Settings } from './types'

const { Stack, TableRadioGroup, TableRadioRow, TableRowGroup, TableSwitchRow } =
	Design

type SettingsProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

export default function SettingsComponent({
	api: { jsonStorage: storage },
}: SettingsProps) {
	const cached = storage.use() as Partial<Settings> | undefined
	const settings: Settings = {
		enabled: cached?.enabled ?? DefaultSettings.enabled,
		rewriteOnEdit: cached?.rewriteOnEdit ?? DefaultSettings.rewriteOnEdit,
		stripTracking: cached?.stripTracking ?? DefaultSettings.stripTracking,
		platforms: {
			twitter: {
				...DefaultSettings.platforms.twitter,
				...cached?.platforms?.twitter,
			},
			instagram: {
				...DefaultSettings.platforms.instagram,
				...cached?.platforms?.instagram,
			},
			tiktok: {
				...DefaultSettings.platforms.tiktok,
				...cached?.platforms?.tiktok,
			},
			reddit: {
				...DefaultSettings.platforms.reddit,
				...cached?.platforms?.reddit,
			},
			bluesky: {
				...DefaultSettings.platforms.bluesky,
				...cached?.platforms?.bluesky,
			},
			threads: {
				...DefaultSettings.platforms.threads,
				...cached?.platforms?.threads,
			},
		},
	}

	const updatePlatform = (
		key: PlatformKey,
		patch: Partial<{ enabled: boolean; domain: string }>,
	) => {
		const nextPlatforms = {
			...settings.platforms,
			[key]: {
				...settings.platforms[key],
				...patch,
			},
		}
		void storage.set({ ...settings, platforms: nextPlatforms }, true)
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
							icon={<TableRowAssetIcon name="LinkIcon" />}
							label="Enable FixEmbeds"
							subLabel="Rewrite social links to embed-friendly domains on send."
							value={settings.enabled}
							onValueChange={enabled => {
								void storage.set({ ...settings, enabled }, true)
							}}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="PencilIcon" />}
							label="Fix on Message Edit"
							subLabel="Also rewrite links when editing an existing message."
							value={settings.rewriteOnEdit}
							onValueChange={rewriteOnEdit => {
								void storage.set({ ...settings, rewriteOnEdit }, true)
							}}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="TrashIcon" />}
							label="Strip Tracking Parameters"
							subLabel="Remove tracking query params like igsh, s, t, and utm tags from fixed links."
							value={settings.stripTracking}
							onValueChange={stripTracking => {
								void storage.set({ ...settings, stripTracking }, true)
							}}
						/>
					</TableRowGroup>

					<TableRowGroup title="Platforms">
						{PLATFORMS.map(platform => {
							const cfg = settings.platforms[platform.key]
							return (
								<TableSwitchRow
									key={platform.key}
									label={platform.label}
									subLabel={`Rewrites to ${cfg.domain}`}
									value={cfg.enabled}
									onValueChange={enabled =>
										updatePlatform(platform.key, { enabled })
									}
								/>
							)
						})}
					</TableRowGroup>

					{PLATFORMS.map(platform => {
						const cfg = settings.platforms[platform.key]
						if (!cfg.enabled) return null
						return (
							<TableRadioGroup
								key={platform.key}
								title={`${platform.label} Domain`}
								defaultValue={cfg.domain}
								onChange={(domain: string) =>
									updatePlatform(platform.key, { domain })
								}
							>
								{platform.presets.map(preset => (
									<TableRadioRow key={preset} label={preset} value={preset} />
								))}
							</TableRadioGroup>
						)
					})}
				</Stack>
			</ScrollView>
		</Page>
	)
}
