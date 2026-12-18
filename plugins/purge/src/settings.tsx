import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { normalizeSettings } from './pacing'
import {
	getPurgeProgress,
	stopActivePurge,
	subscribePurgeProgress,
} from './runner'
import {
	CONFIRM_STEPS,
	COOLDOWN_EVERY_STEPS,
	MAX_PER_RUN_STEPS,
	SCAN_PAGE_STEPS,
} from './types'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { Settings } from './types'

const {
	Button,
	Slider,
	Stack,
	TableRow,
	TableRowGroup,
	TableSwitchRow,
	TextInput,
} = Design

type SettingsProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

function nearestStepIndex(steps: readonly number[], value: number): number {
	let bestIdx = 0
	let bestDiff = Number.POSITIVE_INFINITY
	for (let i = 0; i < steps.length; i++) {
		const diff = Math.abs(steps[i] - value)
		if (diff < bestDiff) {
			bestDiff = diff
			bestIdx = i
		}
	}
	return bestIdx
}

export default function SettingsComponent({
	api: { jsonStorage: storage },
}: SettingsProps) {
	const settings = normalizeSettings(
		storage.use() as Partial<Settings> | undefined,
	)
	const [progress, setProgress] = useState(getPurgeProgress)
	const [prefixInput, setPrefixInput] = useState(settings.prefix)

	useEffect(() => subscribePurgeProgress(setProgress), [])

	const update = (patch: Partial<Settings>) => {
		void storage.set({ ...settings, ...patch }, true)
	}

	return (
		<Page>
			<ScrollView
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ paddingBottom: 36 }}
			>
				<Stack spacing={20}>
					<TableRowGroup title="Warning" hasIcons>
						<TableRow
							icon={<TableRowAssetIcon name="ForumWarningIcon" />}
							label="Use at your own risk"
							subLabel="Automated message deletion goes against Discord's Terms of Service. Built-in delays and cooldowns reduce rate limits, but they do not make it risk free. Keep purges small."
						/>
					</TableRowGroup>

					{progress.active && (
						<TableRowGroup title="Active Purge">
							<TableRow
								label={`Deleted ${progress.deleted} of ${progress.total}`}
								subLabel={
									progress.inCooldown
										? 'Cooldown active (3 to 5s delays).'
										: 'Deleting with randomized delays...'
								}
								icon={<TableRowAssetIcon name="TrashIcon" />}
								trailing={
									<Button
										text="Stop"
										variant="destructive"
										size="sm"
										onPress={() => stopActivePurge()}
									/>
								}
							/>
						</TableRowGroup>
					)}

					<TableRowGroup title="Commands" hasIcons>
						<TableRow
							icon={<TableRowAssetIcon name="TrashIcon" />}
							label="/purge and /purge-stop"
							subLabel="Runs locally without sending a message to chat. Only deletes your own messages."
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="ChatDotsIcon" />}
							label="Allow Chat Prefix Shortcut"
							subLabel={`Also intercept "${settings.prefix}purge 5" and "${settings.prefix}purge stop" locally before sending.`}
							value={settings.allowPrefixTrigger}
							onValueChange={allowPrefixTrigger =>
								update({ allowPrefixTrigger })
							}
						/>
						{settings.allowPrefixTrigger && (
							<View
								style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 6 }}
							>
								<TextInput
									value={prefixInput}
									onChange={val => {
										const cleaned = val.replace(/\s+/g, '').slice(0, 4)
										setPrefixInput(cleaned)
										if (cleaned) update({ prefix: cleaned })
									}}
									onBlur={() => {
										if (!prefixInput) setPrefixInput(settings.prefix)
									}}
									placeholder="Prefix (e.g. . or !)"
								/>
							</View>
						)}
					</TableRowGroup>

					<TableRowGroup title="Safety & Pacing">
						<TableRow
							label="Max Messages per Purge"
							trailing={
								<TableRow.TrailingText text={`${settings.maxPerRun}`} />
							}
							subLabel={
								<Slider
									minimumValue={0}
									maximumValue={MAX_PER_RUN_STEPS.length - 1}
									step={1}
									value={nearestStepIndex(
										MAX_PER_RUN_STEPS,
										settings.maxPerRun,
									)}
									startIcon={
										<TableRow.TrailingText text={`${MAX_PER_RUN_STEPS[0]}`} />
									}
									endIcon={
										<TableRow.TrailingText
											text={`${MAX_PER_RUN_STEPS[MAX_PER_RUN_STEPS.length - 1]}`}
										/>
									}
									onValueChange={idx => {
										const next = MAX_PER_RUN_STEPS[Math.round(idx)]
										if (next !== undefined) update({ maxPerRun: next })
									}}
								/>
							}
						/>
						<TableRow
							label="Ask Confirmation Above"
							trailing={
								<TableRow.TrailingText
									text={
										settings.confirmAbove === 0
											? 'Always'
											: `${settings.confirmAbove} msgs`
									}
								/>
							}
							subLabel={
								<Slider
									minimumValue={0}
									maximumValue={CONFIRM_STEPS.length - 1}
									step={1}
									value={nearestStepIndex(CONFIRM_STEPS, settings.confirmAbove)}
									startIcon={<TableRow.TrailingText text="All" />}
									endIcon={
										<TableRow.TrailingText
											text={`${CONFIRM_STEPS[CONFIRM_STEPS.length - 1]}`}
										/>
									}
									onValueChange={idx => {
										const next = CONFIRM_STEPS[Math.round(idx)]
										if (next !== undefined) update({ confirmAbove: next })
									}}
								/>
							}
						/>
						<TableRow
							label="Cooldown Every"
							trailing={
								<TableRow.TrailingText
									text={`${settings.cooldownEvery} msgs`}
								/>
							}
							subLabel={
								<Slider
									minimumValue={0}
									maximumValue={COOLDOWN_EVERY_STEPS.length - 1}
									step={1}
									value={nearestStepIndex(
										COOLDOWN_EVERY_STEPS,
										settings.cooldownEvery,
									)}
									startIcon={
										<TableRow.TrailingText
											text={`${COOLDOWN_EVERY_STEPS[0]}`}
										/>
									}
									endIcon={
										<TableRow.TrailingText
											text={`${COOLDOWN_EVERY_STEPS[COOLDOWN_EVERY_STEPS.length - 1]}`}
										/>
									}
									onValueChange={idx => {
										const next = COOLDOWN_EVERY_STEPS[Math.round(idx)]
										if (next !== undefined) update({ cooldownEvery: next })
									}}
								/>
							}
						/>
						<TableRow
							label="History Scan Depth"
							trailing={
								<TableRow.TrailingText
									text={`${settings.maxScanPages * 50} msgs`}
								/>
							}
							subLabel={
								<Slider
									minimumValue={0}
									maximumValue={SCAN_PAGE_STEPS.length - 1}
									step={1}
									value={nearestStepIndex(
										SCAN_PAGE_STEPS,
										settings.maxScanPages,
									)}
									startIcon={
										<TableRow.TrailingText
											text={`${SCAN_PAGE_STEPS[0] * 50}`}
										/>
									}
									endIcon={
										<TableRow.TrailingText
											text={`${SCAN_PAGE_STEPS[SCAN_PAGE_STEPS.length - 1] * 50}`}
										/>
									}
									onValueChange={idx => {
										const next = SCAN_PAGE_STEPS[Math.round(idx)]
										if (next !== undefined) update({ maxScanPages: next })
									}}
								/>
							}
						/>
						<TableRow
							label="Built-in Delay Tiers"
							subLabel="Up to 10 msgs: 1 to 1.5s random delay. Over 10 msgs: 1.5 to 3s delay, with a 2-minute 3 to 5s cooldown each cycle and automatic 429 backoff."
						/>
					</TableRowGroup>
				</Stack>
			</ScrollView>
		</Page>
	)
}
