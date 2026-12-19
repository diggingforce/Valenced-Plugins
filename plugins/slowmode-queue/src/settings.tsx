import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { ScrollView, View } from 'react-native'
import {
	clearAllQueues,
	clearChannelQueue,
	formatCountdown,
	getChannelLabel,
	useAllQueues,
} from './queue'
import { BUFFER_MS_STEPS, normalizeSettings } from './types'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { Settings } from './types'

const { Button, Stack, TableRow, TableRowGroup, TableSwitchRow } = Design

type SettingsProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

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
	const activeQueues = useAllQueues()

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
					{activeQueues.length > 0 && (
						<TableRowGroup title="Active Queues">
							{activeQueues.map(snap => {
								const nextText = snap.sending
									? 'Sending now...'
									: snap.nextSendAt != null
										? `Next in ${formatCountdown(snap.nextSendAt - Date.now())}`
										: 'Waiting'
								return (
									<TableRow
										key={snap.channelId}
										label={`${getChannelLabel(snap.channelId)} (${snap.items.length})`}
										subLabel={nextText}
										trailing={
											<Button
												text="Clear"
												size="sm"
												variant="destructive"
												onPress={() => clearChannelQueue(snap.channelId)}
											/>
										}
									/>
								)
							})}
							{activeQueues.length > 1 && (
								<TableRow
									label="Clear All Channels"
									trailing={
										<Button
											text="Clear All"
											size="sm"
											variant="destructive"
											onPress={() => clearAllQueues()}
										/>
									}
								/>
							)}
						</TableRowGroup>
					)}

					<TableRowGroup title="General" hasIcons>
						<TableSwitchRow
							icon={<TableRowAssetIcon name="BellIcon" />}
							label="Show Toasts"
							subLabel="Show a quick confirmation when messages are queued or cancelled."
							value={settings.showToasts}
							onValueChange={showToasts => update({ showToasts })}
						/>
					</TableRowGroup>

					<TableRowGroup title="Timing">
						<StepperRow
							label="Send Buffer"
							subLabel="Extra wait after slowmode hits zero to avoid server clock drift."
							steps={BUFFER_MS_STEPS}
							value={settings.bufferMs}
							format={v => `${v / 1000}s`}
							onChange={bufferMs => update({ bufferMs })}
						/>
					</TableRowGroup>
				</Stack>
			</ScrollView>
		</Page>
	)
}
