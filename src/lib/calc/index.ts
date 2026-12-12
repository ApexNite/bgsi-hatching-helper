import { loadGameData } from './data';
import { createEngine } from './engine';
import { assertValidGameData } from './validate';

export * from './types';
export { createEngine, variantCombos, type Engine } from './engine';
export { validateGameData, assertValidGameData } from './validate';
export { loadGameData } from './data';
export { canTargetEgg, isScheduled } from './context';
export { meanSecondsToHatch, secondsForConfidence, chanceWithinSeconds } from './hatch';
export { superEnchantChances, type SuperEnchantChance } from './super-enchants';
export {
	calculateMenuDisplay,
	formatMenuValue,
	menuInputToStat,
	menuWorld,
	type MenuContext,
	type MenuLineResult
} from './menu';

let engine: ReturnType<typeof createEngine> | undefined;

export function getEngine() {
	if (!engine) {
		const data = loadGameData();
		assertValidGameData(data);
		engine = createEngine(data);
	}
	return engine;
}
