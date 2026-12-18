import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { requestPurge, stopActivePurge } from './runner'
import type { JsonStorage } from '@valenced/json-storage'
import type { PluginApi } from '@valenced/plugins/types'
import type { Settings } from './types'

interface CommandOption {
	name: string
	displayName: string
	description: string
	displayDescription: string
	type: number
	required?: boolean
}

interface BuiltInCommand {
	id: string
	name: string
	displayName: string
	untranslatedName: string
	description: string
	displayDescription: string
	untranslatedDescription: string
	applicationId: string
	type: number
	inputType: number
	options?: CommandOption[]
	execute: (
		args: Array<{ name: string; value: unknown }>,
		ctx: { channel?: { id?: string } },
	) => void
}

interface CommandsModule {
	getBuiltInCommands: (
		type: number | number[],
		includeBuiltIn?: boolean,
		includeHidden?: boolean,
	) => BuiltInCommand[]
}

const COMMAND_TYPE_CHAT = 1
const INPUT_TYPE_BUILT_IN = 1
const OPTION_TYPE_INTEGER = 4

function computeNextCommandId(existing: BuiltInCommand[]): number {
	let minId = -1000
	for (const cmd of existing) {
		const parsed = Number.parseInt(cmd.id, 10)
		if (Number.isFinite(parsed) && parsed < minId) {
			minId = parsed
		}
	}
	return minId - 1
}

export function registerPurgeCommands(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
	storage: JsonStorage<Settings>,
): void {
	cleanup(
		getModules(withProps<CommandsModule>('getBuiltInCommands'), commandsMod => {
			let existing: BuiltInCommand[] = []
			try {
				existing = commandsMod.getBuiltInCommands(
					COMMAND_TYPE_CHAT,
					true,
					false,
				)
			} catch {
				try {
					existing = commandsMod.getBuiltInCommands(
						[COMMAND_TYPE_CHAT],
						true,
						false,
					)
				} catch {}
			}

			const baseId = computeNextCommandId(existing)

			const purgeCmd: BuiltInCommand = {
				id: String(baseId),
				name: 'purge',
				displayName: 'purge',
				untranslatedName: 'purge',
				description: 'Delete your last N messages in this channel.',
				displayDescription: 'Delete your last N messages in this channel.',
				untranslatedDescription: 'Delete your last N messages in this channel.',
				applicationId: '-1',
				type: COMMAND_TYPE_CHAT,
				inputType: INPUT_TYPE_BUILT_IN,
				options: [
					{
						name: 'count',
						displayName: 'count',
						description: 'How many of your recent messages to delete',
						displayDescription: 'How many of your recent messages to delete',
						type: OPTION_TYPE_INTEGER,
						required: true,
					},
				],
				execute(args, ctx) {
					const raw = args?.[0]?.value
					const count =
						typeof raw === 'number'
							? raw
							: Number.parseInt(String(raw ?? ''), 10)
					void requestPurge(ctx?.channel?.id, count, storage)
				},
			}

			const stopCmd: BuiltInCommand = {
				id: String(baseId - 1),
				name: 'purge-stop',
				displayName: 'purge-stop',
				untranslatedName: 'purge-stop',
				description: 'Stop the currently running message purge.',
				displayDescription: 'Stop the currently running message purge.',
				untranslatedDescription: 'Stop the currently running message purge.',
				applicationId: '-1',
				type: COMMAND_TYPE_CHAT,
				inputType: INPUT_TYPE_BUILT_IN,
				execute() {
					stopActivePurge()
				},
			}

			const registered = [purgeCmd, stopCmd]

			cleanup(
				instead(commandsMod, 'getBuiltInCommands', function (args, orig) {
					const res = Reflect.apply(orig, this, args)
					const cmdType = args[0]
					const matches = Array.isArray(cmdType)
						? cmdType.includes(COMMAND_TYPE_CHAT)
						: cmdType === COMMAND_TYPE_CHAT
					if (!matches || !Array.isArray(res)) return res
					return res.concat(registered)
				}),
			)
		}),
	)
}
