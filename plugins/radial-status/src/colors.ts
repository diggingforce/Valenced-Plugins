import type { ColorPreset } from './types'

export interface StatusPalette {
	online: string
	idle: string
	dnd: string
	streaming: string
	offline: string
}

const PALETTES: Record<ColorPreset, StatusPalette> = {
	discord: {
		online: '#23a55a',
		idle: '#f0b232',
		dnd: '#f23f43',
		streaming: '#593695',
		offline: '#80848e',
	},
	vibrant: {
		online: '#22e58a',
		idle: '#ffc42e',
		dnd: '#ff3b5c',
		streaming: '#9b5cff',
		offline: '#7c8294',
	},
	pastel: {
		online: '#7dd3a8',
		idle: '#f5cf7f',
		dnd: '#f28b8f',
		streaming: '#b89cf5',
		offline: '#959aa6',
	},
}

export function getStatusColor(
	status: string | undefined,
	streaming: boolean | undefined,
	showOffline: boolean,
	preset: ColorPreset,
): string | null {
	const palette = PALETTES[preset] ?? PALETTES.discord
	if (streaming || status === 'streaming') return palette.streaming

	switch (status) {
		case 'online':
			return palette.online
		case 'idle':
			return palette.idle
		case 'dnd':
			return palette.dnd
		case 'offline':
		case 'invisible':
			return showOffline ? palette.offline : null
		default:
			return null
	}
}
