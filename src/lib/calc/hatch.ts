function logBatchMiss(chance: number, eggsPerHatch: number): number {
	if (!(chance >= 0 && chance <= 1)) throw new RangeError('Chance must be between 0 and 1');
	if (!Number.isSafeInteger(eggsPerHatch) || eggsPerHatch < 1)
		throw new RangeError('Batch size must be a positive whole number');
	return eggsPerHatch * Math.log1p(-chance);
}

function cycleSeconds(eggsPerSecond: number, eggsPerHatch: number): number {
	if (!Number.isFinite(eggsPerSecond) || eggsPerSecond < 0)
		throw new RangeError('Hatch rate must be finite and nonnegative');
	return eggsPerHatch / eggsPerSecond;
}

export function meanSecondsToHatch(
	chance: number,
	eggsPerSecond: number,
	eggsPerHatch = 1
): number {
	const success = -Math.expm1(logBatchMiss(chance, eggsPerHatch));
	return cycleSeconds(eggsPerSecond, eggsPerHatch) / success;
}

export function secondsForConfidence(
	chance: number,
	eggsPerSecond: number,
	confidence: number,
	eggsPerHatch = 1
): number {
	if (!(confidence >= 0 && confidence <= 1))
		throw new RangeError('Confidence must be between 0 and 1');
	const logMiss = logBatchMiss(chance, eggsPerHatch);
	const cycle = cycleSeconds(eggsPerSecond, eggsPerHatch);
	if (confidence === 0) return 0;
	if (chance === 0) return Infinity;
	if (chance === 1) return cycle;
	// Recheck the lower whole batch: the log ratio can round just above an exact threshold.
	const batches = Math.max(1, Math.ceil(Math.log1p(-confidence) / logMiss));
	if (batches > 1 && -Math.expm1((batches - 1) * logMiss) >= confidence)
		return (batches - 1) * cycle;
	return batches * cycle;
}

export function chanceWithinSeconds(
	chance: number,
	eggsPerSecond: number,
	eggsPerHatch: number,
	seconds: number
): number {
	if (!Number.isFinite(seconds) || seconds < 0)
		throw new RangeError('Duration must be finite and nonnegative');
	const logMiss = logBatchMiss(chance, eggsPerHatch);
	const batches = Math.floor(seconds / cycleSeconds(eggsPerSecond, eggsPerHatch));
	return batches === 0 || chance === 0 ? 0 : -Math.expm1(batches * logMiss);
}
