import { getAssetIdByName } from '@valenced/assets'
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { lookupModule } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { FlatList, Image, Pressable, StyleSheet, View } from 'react-native'
import { getMutualGroupDMs, openGroupDM } from '../groups'
import type { ComponentType, ReactNode } from 'react'
import type { MutualGroupDM } from '../types'

const { Text } = Design

interface StackedActionSheetProps {
	title?: string
	scrollable?: boolean
	children?: ReactNode
}

interface StackedActionSheetModule {
	default?: ComponentType<StackedActionSheetProps>
	UserProfileStackedActionSheetList?: unknown
}

function pickColorToken(keys: string[]): unknown {
	const colors = Tokens?.default?.colors as Record<string, unknown> | undefined
	if (!colors) return undefined
	for (const key of keys) {
		if (colors[key] !== undefined) return colors[key]
	}
	return undefined
}

function buildStylesHook() {
	return Design.createStyles({
		listContent: {
			paddingHorizontal: 16,
			paddingTop: 8,
			paddingBottom: 28,
		},
		row: {
			flexDirection: 'row',
			alignItems: 'center',
			paddingVertical: 10,
			gap: 12,
		},
		rowPressed: {
			opacity: 0.65,
		},
		icon: {
			width: 40,
			height: 40,
			borderRadius: 20,
		},
		fallbackIconWrap: {
			width: 40,
			height: 40,
			borderRadius: 20,
			alignItems: 'center',
			justifyContent: 'center',
			backgroundColor: (pickColorToken([
				'BACKGROUND_BASE_LOW',
				'BACKGROUND_BASE_LOWER',
				'BACKGROUND_SECONDARY',
			]) ?? 'rgba(128,128,128,0.18)') as string,
		},
		fallbackGlyph: {
			width: 20,
			height: 20,
			tintColor: (pickColorToken([
				'ICON_MUTED',
				'TEXT_MUTED',
				'INTERACTIVE_NORMAL',
			]) ?? '#b5bac1') as string,
		},
		textCol: {
			flex: 1,
			gap: 2,
		},
		divider: {
			height: StyleSheet.hairlineWidth,
			marginLeft: 52,
			backgroundColor: (pickColorToken([
				'BORDER_SUBTLE',
				'BORDER_FAINT',
				'BACKGROUND_MODIFIER_ACCENT',
			]) ?? 'rgba(128,128,128,0.2)') as string,
		},
		emptyWrap: {
			paddingVertical: 32,
			paddingHorizontal: 16,
			alignItems: 'center',
		},
	})
}

const fallbackStyles = StyleSheet.create({
	listContent: {
		paddingHorizontal: 16,
		paddingTop: 8,
		paddingBottom: 28,
	},
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingVertical: 10,
		gap: 12,
	},
	rowPressed: {
		opacity: 0.65,
	},
	icon: {
		width: 40,
		height: 40,
		borderRadius: 20,
	},
	fallbackIconWrap: {
		width: 40,
		height: 40,
		borderRadius: 20,
		alignItems: 'center',
		justifyContent: 'center',
		backgroundColor: 'rgba(128,128,128,0.18)',
	},
	fallbackGlyph: {
		width: 20,
		height: 20,
		tintColor: '#b5bac1',
	},
	textCol: {
		flex: 1,
		gap: 2,
	},
	divider: {
		height: StyleSheet.hairlineWidth,
		marginLeft: 52,
		backgroundColor: 'rgba(128,128,128,0.2)',
	},
	emptyWrap: {
		paddingVertical: 32,
		paddingHorizontal: 16,
		alignItems: 'center',
	},
})

let cachedStylesHook: ReturnType<typeof buildStylesHook> | null = null
let stylesHookFailed = false

function useListStyles() {
	if (!cachedStylesHook && !stylesHookFailed) {
		try {
			cachedStylesHook = buildStylesHook()
		} catch {
			stylesHookFailed = true
		}
	}
	return cachedStylesHook ? cachedStylesHook() : fallbackStyles
}

export function MutualGroupsList({ groups }: { groups: MutualGroupDM[] }) {
	const styles = useListStyles()
	const fallbackGlyphId =
		getAssetIdByName('GroupIcon') ?? getAssetIdByName('ChatIcon')

	if (groups.length === 0) {
		return (
			<View style={styles.emptyWrap}>
				<Text variant="body-sm/normal" color="text-muted">
					No mutual Group DMs.
				</Text>
			</View>
		)
	}

	return (
		<FlatList
			data={groups}
			keyExtractor={item => item.id}
			contentContainerStyle={styles.listContent}
			showsVerticalScrollIndicator={false}
			ItemSeparatorComponent={() => <View style={styles.divider} />}
			renderItem={({ item }) => (
				<Pressable
					accessibilityRole="button"
					onPress={() => openGroupDM(item.id)}
					style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
				>
					{item.iconUrl ? (
						<Image source={{ uri: item.iconUrl }} style={styles.icon} />
					) : (
						<View style={styles.fallbackIconWrap}>
							{fallbackGlyphId != null && (
								<Image source={fallbackGlyphId} style={styles.fallbackGlyph} />
							)}
						</View>
					)}
					<View style={styles.textCol}>
						<Text variant="body-md/semibold" color="text-default" lineClamp={1}>
							{item.name}
						</Text>
						<Text variant="body-xs/normal" color="text-muted" lineClamp={1}>
							{`${item.memberCount} ${item.memberCount === 1 ? 'Member' : 'Members'}`}
						</Text>
					</View>
				</Pressable>
			)}
		/>
	)
}

export function MutualGroupsOnlySheet({ user }: { user?: { id?: string } }) {
	const groups = getMutualGroupDMs(user?.id)
	const [sheetMod] = lookupModule(
		withProps<StackedActionSheetModule>('UserProfileStackedActionSheetList'),
		{ returnNamespace: true },
	)
	const StackedSheet = sheetMod?.default

	const content = <MutualGroupsList groups={groups} />

	if (typeof StackedSheet === 'function') {
		return (
			<StackedSheet title="Mutual Groups" scrollable>
				{content}
			</StackedSheet>
		)
	}

	return content
}
