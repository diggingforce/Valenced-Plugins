import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { ScrollView } from 'react-native'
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
							label="Enable Split Large Messages"
							subLabel="Split outgoing messages over the character limit."
							value={settings.enabled}
							onValueChange={enabled => {
								void storage.set({ enabled })
							}}
						/>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="TextIcon" />}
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
							<TableRow
								label="Characters per Chunk"
								trailing={
									<TableRow.TrailingText text={`${settings.customLimit}`} />
								}
								subLabel={
									<Slider
										minimumValue={0}
										maximumValue={CHUNK_LIMIT_STEPS.length - 1}
										step={1}
										value={nearestStepIndex(
											CHUNK_LIMIT_STEPS,
											settings.customLimit,
										)}
										startIcon={
											<TableRow.TrailingText text={`${CHUNK_LIMIT_STEPS[0]}`} />
										}
										endIcon={
											<TableRow.TrailingText
												text={`${CHUNK_LIMIT_STEPS[CHUNK_LIMIT_STEPS.length - 1]}`}
											/>
										}
										onValueChange={idx => {
											const next = CHUNK_LIMIT_STEPS[Math.round(idx)]
											if (next !== undefined) {
												void storage.set({ customLimit: next })
											}
										}}
									/>
								}
							/>
						)}
						<TableRow
							label="Delay Between Chunks"
							trailing={
								<TableRow.TrailingText text={`${settings.delayMs}ms`} />
							}
							subLabel={
								<Slider
									minimumValue={0}
									maximumValue={DELAY_STEPS.length - 1}
									step={1}
									value={nearestStepIndex(DELAY_STEPS, settings.delayMs)}
									startIcon={
										<TableRow.TrailingText text={`${DELAY_STEPS[0]}ms`} />
									}
									endIcon={
										<TableRow.TrailingText
											text={`${DELAY_STEPS[DELAY_STEPS.length - 1]}ms`}
										/>
									}
									onValueChange={idx => {
										const next = DELAY_STEPS[Math.round(idx)]
										if (next !== undefined) {
											void storage.set({ delayMs: next })
										}
									}}
								/>
							}
						/>
						<TableRow
							label="Max Chunks per Message"
							trailing={
								<TableRow.TrailingText text={`${settings.maxChunks} parts`} />
							}
							subLabel={
								<Slider
									minimumValue={0}
									maximumValue={MAX_CHUNK_STEPS.length - 1}
									step={1}
									value={nearestStepIndex(MAX_CHUNK_STEPS, settings.maxChunks)}
									startIcon={
										<TableRow.TrailingText text={`${MAX_CHUNK_STEPS[0]}`} />
									}
									endIcon={
										<TableRow.TrailingText
											text={`${MAX_CHUNK_STEPS[MAX_CHUNK_STEPS.length - 1]}`}
										/>
									}
									onValueChange={idx => {
										const next = MAX_CHUNK_STEPS[Math.round(idx)]
										if (next !== undefined) {
											void storage.set({ maxChunks: next })
										}
									}}
								/>
							}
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
