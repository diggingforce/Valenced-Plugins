import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { useEffect, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import {
	CHUNK_LIMIT_STEPS,
	DELAY_STEPS,
	DefaultSettings,
	MAX_CHUNK_STEPS,
} from './types'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { PartNumberStyle, Settings } from './types'

const {
	Button,
	Slider,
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
	const settings: Settings = {
		...DefaultSettings,
		...storage.use(),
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
							icon={<TableRowAssetIcon name="ChatDotsIcon" />}
							label="Smart Splitting"
							subLabel="Split at paragraphs, lines, or spaces before cutting mid-word."
							value={settings.smartSplit}
							onValueChange={smartSplit => {
								void storage.set({ smartSplit })
							}}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="PaperPlusIcon" />}
							label="Preserve Codeblocks"
							subLabel="Close and reopen fenced codeblocks across split messages."
							value={settings.preserveCodeblocks}
							onValueChange={preserveCodeblocks => {
								void storage.set({ preserveCodeblocks })
							}}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="BellIcon" />}
							label="Show Split Toast"
							subLabel="Show a toast with the part count when splitting."
							value={settings.showToast}
							onValueChange={showToast => {
								void storage.set({ showToast })
							}}
						/>
					</TableRowGroup>

					<TableRowGroup title="Limits & Pacing">
						<TableSwitchRow
							label="Use Custom Chunk Limit"
							subLabel="Set your own character limit instead of using Discord's default."
							value={settings.useCustomLimit}
							onValueChange={useCustomLimit => {
								void storage.set({ useCustomLimit })
							}}
						/>
						{settings.useCustomLimit && (
							<StepSliderRow
								label="Characters per Chunk"
								steps={CHUNK_LIMIT_STEPS}
								value={settings.customLimit}
								format={v => `${v}`}
								onCommit={customLimit => {
									void storage.set({ customLimit })
								}}
							/>
						)}
						<StepSliderRow
							label="Delay Between Chunks"
							steps={DELAY_STEPS}
							value={settings.delayMs}
							format={v => `${v}ms`}
							onCommit={delayMs => {
								void storage.set({ delayMs })
							}}
						/>
						<StepSliderRow
							label="Max Chunks per Message"
							steps={MAX_CHUNK_STEPS}
							value={settings.maxChunks}
							format={v => `${v} parts`}
							onCommit={maxChunks => {
								void storage.set({ maxChunks })
							}}
						/>
					</TableRowGroup>

					<TableRadioGroup
						title="Part Numbering"
						defaultValue={settings.partNumbers}
						onChange={(partNumbers: PartNumberStyle) => {
							void storage.set({ partNumbers })
						}}
					>
						<TableRadioRow
							label="None"
							subLabel="Don't add part numbers."
							value="none"
						/>
						<TableRadioRow
							label="Footer: *(1/3)*"
							subLabel="Add the part number at the end of each message."
							value="footer"
						/>
						<TableRadioRow
							label="Header: (1/3)"
							subLabel="Add the part number at the start of each message."
							value="header"
						/>
					</TableRadioGroup>
				</Stack>
			</ScrollView>
		</Page>
	)
}
