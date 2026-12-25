import Page from '@valenced/components/Page'
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { Image, ScrollView, StyleSheet, View } from 'react-native'
import { getStatusColor } from './colors'
import { getRingMetrics } from './patch'
import { GAP_STEPS, normalizeSettings, THICKNESS_STEPS } from './types'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { ColorPreset, Settings } from './types'

const {
	Button,
	Stack,
	TableRadioGroup,
	TableRadioRow,
	TableRow,
	TableRowGroup,
	TableSwitchRow,
	Text,
} = Design

type SettingsProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

interface UserLike {
	id?: string
	avatar?: string
}

interface UserStoreLike {
	getCurrentUser?: () => UserLike | undefined
}

const PREVIEW_ITEMS = [
	{ key: 'online', label: 'Online', status: 'online', streaming: false },
	{ key: 'idle', label: 'Idle', status: 'idle', streaming: false },
	{ key: 'dnd', label: 'DND', status: 'dnd', streaming: false },
	{ key: 'streaming', label: 'Live', status: 'online', streaming: true },
	{ key: 'offline', label: 'Offline', status: 'offline', streaming: false },
] as const

function pickColorToken(keys: string[]): unknown {
	const colors = Tokens?.default?.colors as Record<string, unknown> | undefined
	if (!colors) return undefined
	for (const key of keys) {
		if (colors[key] !== undefined) return colors[key]
	}
	return undefined
}

function buildPreviewStyles() {
	return Design.createStyles({
		previewCard: {
			flexDirection: 'row',
			justifyContent: 'space-around',
			alignItems: 'center',
			paddingVertical: 18,
			paddingHorizontal: 12,
			borderRadius: 16,
			marginHorizontal: 16,
			backgroundColor: (pickColorToken([
				'CARD_PRIMARY_BG',
				'BACKGROUND_BASE_LOWER',
				'BACKGROUND_SECONDARY',
			]) ?? 'rgba(128,128,128,0.12)') as string,
		},
		previewItem: {
			alignItems: 'center',
			gap: 10,
		},
		avatarPlaceholder: {
			width: 40,
			height: 40,
			borderRadius: 20,
			backgroundColor: (pickColorToken([
				'BACKGROUND_MODIFIER_ACCENT',
				'BACKGROUND_BASE_LOW',
			]) ?? '#5865f2') as string,
		},
	})
}

const fallbackPreviewStyles = StyleSheet.create({
	previewCard: {
		flexDirection: 'row',
		justifyContent: 'space-around',
		alignItems: 'center',
		paddingVertical: 18,
		paddingHorizontal: 12,
		borderRadius: 16,
		marginHorizontal: 16,
		backgroundColor: 'rgba(128,128,128,0.12)',
	},
	previewItem: {
		alignItems: 'center',
		gap: 10,
	},
	avatarPlaceholder: {
		width: 40,
		height: 40,
		borderRadius: 20,
		backgroundColor: '#5865f2',
	},
})

let cachedPreviewHook: ReturnType<typeof buildPreviewStyles> | null = null
let previewStylesFailed = false

function usePreviewStyles() {
	if (!cachedPreviewHook && !previewStylesFailed) {
		try {
			cachedPreviewHook = buildPreviewStyles()
		} catch {
			previewStylesFailed = true
		}
	}
	return cachedPreviewHook ? cachedPreviewHook() : fallbackPreviewStyles
}

function getCurrentAvatarUrl(): string | null {
	try {
		const store = Stores?.UserStore as unknown as UserStoreLike | undefined
		const me = store?.getCurrentUser?.()
		if (!me?.id || !me.avatar) return null
		const ext = me.avatar.startsWith('a_') ? 'gif' : 'png'
		return `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.${ext}?size=128`
	} catch {
		return null
	}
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
	const styles = usePreviewStyles()
	const avatarUrl = getCurrentAvatarUrl()
	const metrics = getRingMetrics(40, settings)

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
					<View style={styles.previewCard}>
						{PREVIEW_ITEMS.map(item => {
							const color = getStatusColor(
								item.status,
								item.streaming,
								settings.showOffline,
								settings.colorPreset,
							)
							return (
								<View key={item.key} style={styles.previewItem}>
									<View style={{ width: 40, height: 40 }}>
										{avatarUrl ? (
											<Image
												source={{ uri: avatarUrl }}
												style={{ width: 40, height: 40, borderRadius: 20 }}
											/>
										) : (
											<View style={styles.avatarPlaceholder} />
										)}
										{color && (
											<View
												pointerEvents="none"
												style={{
													position: 'absolute',
													top: -metrics.outset,
													left: -metrics.outset,
													width: metrics.ringSize,
													height: metrics.ringSize,
													borderRadius: metrics.ringSize / 2,
													borderWidth: metrics.thickness,
													borderColor: color,
												}}
											/>
										)}
									</View>
									<Text variant="body-xs/medium" color="text-muted">
										{item.label}
									</Text>
								</View>
							)
						})}
					</View>

					<TableRowGroup title="Appearance">
						<StepperRow
							label="Ring Thickness"
							subLabel="Width of the status ring around avatars."
							steps={THICKNESS_STEPS}
							value={settings.ringThickness}
							format={v => `${v}px`}
							onChange={ringThickness => update({ ringThickness })}
						/>
						<StepperRow
							label="Ring Gap"
							subLabel="Space between the avatar and the ring."
							steps={GAP_STEPS}
							value={settings.ringGap}
							format={v => `${v}px`}
							onChange={ringGap => update({ ringGap })}
						/>
						<TableSwitchRow
							label="Show Offline Ring"
							subLabel="Draw a gray ring around offline and invisible users."
							value={settings.showOffline}
							onValueChange={showOffline => update({ showOffline })}
						/>
						<TableSwitchRow
							label="Show Mobile Badge"
							subLabel="Show a small phone badge when someone is online on mobile."
							value={settings.showMobileIcon}
							onValueChange={showMobileIcon => update({ showMobileIcon })}
						/>
					</TableRowGroup>

					<TableRadioGroup
						title="Color Palette"
						defaultValue={settings.colorPreset}
						onChange={(value: string) => {
							if (
								value === 'discord' ||
								value === 'vibrant' ||
								value === 'pastel'
							) {
								update({ colorPreset: value as ColorPreset })
							}
						}}
					>
						<TableRadioRow
							label="Discord"
							subLabel="Default Discord status colors."
							value="discord"
						/>
						<TableRadioRow
							label="Vibrant"
							subLabel="Brighter, higher contrast status rings."
							value="vibrant"
						/>
						<TableRadioRow
							label="Pastel"
							subLabel="Softer, muted status rings."
							value="pastel"
						/>
					</TableRadioGroup>
				</Stack>
			</ScrollView>
		</Page>
	)
}
