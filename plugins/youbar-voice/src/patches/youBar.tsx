import { getAssetIdByName } from '@valenced/assets'
import { Design } from '@valenced/discord/design'
import { getModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { getModules, lookupModule } from '@valenced/modules/finders'
import {
	createFilterGenerator,
	FilterScopes,
	withProps,
} from '@valenced/modules/finders/filters'
import { after } from '@valenced/patcher'
import { Fragment, isValidElement } from 'react'
import { normalizeSettings } from '../types'
import {
	disconnectVoice,
	openSoundboardSheet,
	toggleSelfDeaf,
	toggleSelfMute,
	useVoiceState,
} from '../voice'
import type { JsonStorage } from '@valenced/json-storage'
import type { Filter, FilterGenerator } from '@valenced/modules/finders/filters'
import type { PluginApi } from '@valenced/plugins/types'
import type {
	ComponentProps,
	ComponentType,
	FC,
	MemoExoticComponent,
	ReactNode,
} from 'react'
import type { Settings } from '../types'

const { IconButton } = Design

interface YouBarNotifProps {
	hasNameplate?: boolean
}

type IconButtonProps = ComponentProps<typeof IconButton>
type ContainerType = ComponentType<{ children?: ReactNode }>

interface ButtonShell {
	Container: ContainerType
	buttonProps: Partial<IconButtonProps>
}

type MemoNotifications = {
	type: (props?: YouBarNotifProps) => ReactNode
}

type WithMemoName = FilterGenerator<
	<P = object>(
		name: string,
	) => Filter<{
		Result: MemoExoticComponent<FC<P>>
		Scopes: [typeof FilterScopes.Initialized]
	}>
>

const withMemoName = createFilterGenerator(
	([name], _, exports) =>
		exports !== null &&
		typeof exports === 'object' &&
		typeof exports.type === 'function' &&
		(exports.type.name === name || exports.type.displayName === name),
	([name]) => `youbarVoice.memo(${name})`,
	FilterScopes.Initialized,
) as WithMemoName

let cachedContainer: ContainerType | undefined

function getFallbackContainer(): ContainerType {
	if (!cachedContainer) {
		const [mod] = lookupModule(
			withProps<{ YouBarButtonContainer?: ContainerType }>(
				'YouBarButtonContainer',
			),
		)
		if (mod?.YouBarButtonContainer) {
			cachedContainer = mod.YouBarButtonContainer
		}
	}
	return cachedContainer ?? Fragment
}

function findButtonShell(node: ReactNode): ButtonShell | null {
	if (Array.isArray(node)) {
		for (let i = node.length - 1; i >= 0; i--) {
			const found = findButtonShell(node[i])
			if (found) return found
		}
		return null
	}

	if (!isValidElement<{ children?: ReactNode }>(node)) {
		return null
	}

	if (node.type === Fragment) {
		return findButtonShell(node.props?.children)
	}

	const child = node.props?.children
	if (node.type !== IconButton && isValidElement<IconButtonProps>(child)) {
		return {
			Container: node.type as ContainerType,
			buttonProps: child.props ?? {},
		}
	}

	return null
}

// Unwrap fragments when another You Bar plugin ran before us.
function extractButtonShell(node: ReactNode): ButtonShell {
	return (
		findButtonShell(node) ?? {
			Container: getFallbackContainer(),
			buttonProps: {},
		}
	)
}

// Hide only Discord's bell button so other You Bar plugins keep their buttons.
function stripNotificationButton(node: ReactNode): ReactNode {
	if (Array.isArray(node)) {
		return node.map(stripNotificationButton)
	}
	if (!isValidElement<{ children?: ReactNode }>(node)) {
		return node
	}
	if (node.type === Fragment) {
		return <>{stripNotificationButton(node.props?.children)}</>
	}
	if (
		node.key == null &&
		node.type !== IconButton &&
		isValidElement(node.props?.children)
	) {
		return null
	}
	return node
}

function YouBarVoiceSlot({
	original,
	storage,
}: {
	original: ReactNode
	storage: JsonStorage<Settings>
}) {
	const voice = useVoiceState()
	const settings = normalizeSettings(
		storage.use() as Partial<Settings> | undefined,
	)

	if (!voice.channelId) return <>{original}</>

	const { Container, buttonProps } = extractButtonShell(original)
	const baseVariant: IconButtonProps['variant'] =
		buttonProps.variant ?? 'tertiary'
	const size: IconButtonProps['size'] = buttonProps.size ?? 'sm'

	const micIcon = voice.muted
		? getAssetIdByName('MicrophoneSlashIcon')
		: getAssetIdByName('MicrophoneIcon')
	const deafIcon = voice.deafened
		? getAssetIdByName('HeadphonesSlashIcon')
		: getAssetIdByName('HeadphonesIcon')
	const soundboardIcon = getAssetIdByName('SoundboardIcon')
	const hangUpIcon = getAssetIdByName('PhoneHangUpIcon')

	const channelId = voice.channelId
	const guildId = voice.guildId
	const keptOriginal = settings.hideNotificationsInCall
		? stripNotificationButton(original)
		: original

	return (
		<>
			{settings.showMute && micIcon != null && (
				<Container key="youbar-voice-mute">
					<IconButton
						size={size}
						variant={voice.muted ? 'destructive' : baseVariant}
						icon={micIcon}
						accessibilityLabel={voice.muted ? 'Unmute' : 'Mute'}
						onPress={() => toggleSelfMute()}
					/>
				</Container>
			)}
			{settings.showDeafen && deafIcon != null && (
				<Container key="youbar-voice-deafen">
					<IconButton
						size={size}
						variant={voice.deafened ? 'destructive' : baseVariant}
						icon={deafIcon}
						accessibilityLabel={voice.deafened ? 'Undeafen' : 'Deafen'}
						onPress={() => toggleSelfDeaf()}
					/>
				</Container>
			)}
			{settings.showSoundboard && soundboardIcon != null && (
				<Container key="youbar-voice-soundboard">
					<IconButton
						size={size}
						variant={baseVariant}
						icon={soundboardIcon}
						accessibilityLabel="Soundboard"
						onPress={() => openSoundboardSheet(channelId, guildId)}
					/>
				</Container>
			)}
			{settings.showDisconnect && hangUpIcon != null && (
				<Container key="youbar-voice-disconnect">
					<IconButton
						size={size}
						variant="destructive"
						icon={hangUpIcon}
						accessibilityLabel="Disconnect"
						onPress={() => disconnectVoice()}
					/>
				</Container>
			)}
			{keptOriginal}
		</>
	)
}

export function patchYouBar(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
	storage: JsonStorage<Settings>,
): void {
	let patchedNotif = false

	const patchTarget = (target: MemoNotifications | undefined) => {
		if (patchedNotif || typeof target?.type !== 'function') return
		patchedNotif = true

		// Run in an after hook so plugins using `instead` (like YouBar Plus)
		// always see Discord's original single notification button first.
		cleanup(
			after(
				target,
				'type',
				res => {
					if (res == null) return res
					return <YouBarVoiceSlot original={res} storage={storage} />
				},
				{ priority: 1000 }, // HookPriority.HIGHEST
			),
		)
	}

	cleanup(
		getModuleWithImportedPath<{ default: MemoNotifications }>(
			'modules/main_tabs_v2/native/you_bar/YouBarNotificationsButton.tsx',
			mod => patchTarget(mod?.default),
		),
		getModules(
			withMemoName<YouBarNotifProps>('YouBarNotificationsButton'),
			mod => patchTarget(mod as unknown as MemoNotifications),
		),
	)
}
