export function meanSecondsToHatch(chance: number, eggsPerSecond: number): number {
	if (!(chance > 0) || !(eggsPerSecond > 0)) return Infinity;
	return 1 / (chance * eggsPerSecond);
}

export function secondsForConfidence(
	chance: number,
	eggsPerSecond: number,
	confidence: number
): number {
	if (!(chance > 0) || !(eggsPerSecond > 0)) return Infinity;
	if (chance >= 1) return 1 / eggsPerSecond;
	return Math.log1p(-confidence) / Math.log1p(-chance) / eggsPerSecond;
}
