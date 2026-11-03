import type { GameData, SourceDef } from './types';
import pets from '../assets/data/pets.json';
import eggs from '../assets/data/eggs.json';
import worlds from '../assets/data/worlds.json';
import tags from '../assets/data/tags.json';
import stats from '../assets/data/stats.json';
import poolRules from '../assets/data/pool-rules.json';
import variants from '../assets/data/variants.json';
import slots from '../assets/data/slots.json';
import mechanics from '../assets/data/mechanics.json';
import injections from '../assets/data/injections.json';
import trueLuck from '../assets/data/true-luck.json';
import superEnchants from '../assets/data/super-enchants.json';
import menuDisplay from '../assets/data/menu-display.json';
import potions from '../assets/data/potions.json';
import elixirs from '../assets/data/elixirs.json';
import enchants from '../assets/data/enchants.json';
import events from '../assets/data/events.json';
import eventBoard from '../assets/data/event-board.json';
import gamepasses from '../assets/data/gamepasses.json';
import index from '../assets/data/index.json';
import rifts from '../assets/data/rifts.json';
import runes from '../assets/data/runes.json';
import fragments from '../assets/data/fragments.json';
import environmentBuffs from '../assets/data/environment-buffs.json';
import eggBuffs from '../assets/data/egg-buffs.json';
import shrineBuffs from '../assets/data/shrine-buffs.json';
import blessings from '../assets/data/blessings.json';
import season from '../assets/data/season.json';
import dailyPerks from '../assets/data/daily-perks.json';
import upgrades from '../assets/data/upgrades.json';
import masteries from '../assets/data/masteries.json';
import milestones from '../assets/data/milestones.json';

const sourceFiles: Record<string, unknown[]> = {
	potions,
	elixirs,
	enchants,
	events,
	'event-board': eventBoard,
	gamepasses,
	index,
	rifts,
	runes,
	fragments,
	'environment-buffs': environmentBuffs,
	'egg-buffs': eggBuffs,
	'shrine-buffs': shrineBuffs,
	blessings,
	season,
	'daily-perks': dailyPerks,
	upgrades,
	masteries,
	milestones
};

export function loadGameData(): GameData {
	const sources = Object.entries(sourceFiles).flatMap(([category, list]) =>
		list.map((source) => ({ ...(source as Omit<SourceDef, 'category'>), category }))
	);
	return {
		pets,
		eggs,
		worlds,
		tags,
		stats,
		sources,
		poolRules,
		variants,
		slots,
		mechanics,
		injections,
		trueLuck,
		superEnchants,
		menuDisplay
	} as unknown as GameData;
}
