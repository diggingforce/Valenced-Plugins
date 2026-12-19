import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import { ScrollView, View } from 'react-native'
import { clearTileCache } from './renderer'
import { MAX_LENGTH } from './types'
import { showToast } from './upload'

const { Button, Stack, TableRow, TableRowGroup } = Design

export default function SettingsComponent() {
	return (
		<Page>
			<ScrollView
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ paddingBottom: 36 }}
			>
				<Stack spacing={20}>
					<TableRowGroup title="Command" hasIcons>
						<TableRow
							icon={<TableRowAssetIcon name="GlobeEarthIcon" />}
							label="/landsat text:hello"
							subLabel={`Builds a PNG from NASA Landsat letters (1 to ${MAX_LENGTH} letters) and sends it in chat. Add random:true to pick random letter images.`}
						/>
					</TableRowGroup>

					<View style={{ paddingHorizontal: 16 }}>
						<Button
							text="Clear Image Cache"
							variant="secondary"
							onPress={() => {
								const cleared = clearTileCache()
								showToast(
									cleared > 0
										? `Cleared ${cleared} cached letter image${cleared === 1 ? '' : 's'}.`
										: 'Image cache is already empty.',
								)
							}}
						/>
					</View>
				</Stack>
			</ScrollView>
		</Page>
	)
}
