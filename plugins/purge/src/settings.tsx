import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { useEffect, useRef, useState } from 'react'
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

function StepSliderRow({
	label,
	steps,
	value,
	format,
	onCommit,
}: {
	label: string
	steps: readonly number[]
	value: number
	format: (val: number) => string
	onCommit: (val: number) => void
}) {
	const [index, setIndex] = useState(() => nearestStepIndex(steps, value))
	const dragging = useRef(false)

	useEffect(() => {
		if (!dragging.current) {
			setIndex(nearestStepIndex(steps, value))
		}
	}, [steps, value])

	const commitIndex = (raw: number) => {
		const clamped = Math.max(0, Math.min(steps.length - 1, Math.round(raw)))
		setIndex(clamped)
		const next = steps[clamped]
		if (next !== undefined && next !== value) {
			onCommit(next)
		}
	}

	const currentVal = steps[index] ?? value

	return (
		<TableRow
			label={label}
			trailing={
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
					<Button
						text="-"
						size="sm"
						variant="secondary"
						disabled={index <= 0}
						onPress={() => commitIndex(index - 1)}
					/>
					<TableRow.TrailingText text={format(currentVal)} />
					<Button
						text="+"
						size="sm"
						variant="secondary"
						disabled={index >= steps.length - 1}
						onPress={() => commitIndex(index + 1)}
					/>
				</View>
			}
			subLabel={
				<View style={{ paddingTop: 6, paddingBottom: 4 }}>
					<Slider
						minimumValue={0}
						maximumValue={steps.length - 1}
						step={1}
						value={index}
						onSlidingStart={() => {
							dragging.current = true
						}}
						onValueChange={val => {
							setIndex(Math.max(0, Math.min(steps.length - 1, Math.round(val))))
						}}
						onSlidingComplete={val => {
							dragging.current = false
							commitIndex(val)
						}}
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
	const [progress, setProgress] = useState(getPurgeProgress)
	const [prefixInput, setPrefixInput] = useState(settings.prefix)

	useEffect(() => subscribePurgeProgress(setProgress), [])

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
						<StepSliderRow
							label="Max Messages per Purge"
							steps={MAX_PER_RUN_STEPS}
							value={settings.maxPerRun}
							format={v => `${v}`}
							onCommit={maxPerRun => update({ maxPerRun })}
						/>
						<StepSliderRow
							label="Ask Confirmation Above"
							steps={CONFIRM_STEPS}
							value={settings.confirmAbove}
							format={v => (v === 0 ? 'Always' : `${v} msgs`)}
							onCommit={confirmAbove => update({ confirmAbove })}
						/>
						<StepSliderRow
							label="Cooldown Every"
							steps={COOLDOWN_EVERY_STEPS}
							value={settings.cooldownEvery}
							format={v => `${v} msgs`}
							onCommit={cooldownEvery => update({ cooldownEvery })}
						/>
						<StepSliderRow
							label="History Scan Depth"
							steps={SCAN_PAGE_STEPS}
							value={settings.maxScanPages}
							format={v => `${v * 50} msgs`}
							onCommit={maxScanPages => update({ maxScanPages })}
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
