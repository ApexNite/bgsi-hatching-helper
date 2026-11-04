export function formatChance(chance: number): string {
	if (!Number.isFinite(chance) || chance < 0 || chance > 1) {
		throw new RangeError('Chance must be a finite probability between 0 and 1');
	}
	if (chance === 0) return '-';
	if (chance > 0.001) return `${Number((chance * 100).toPrecision(6))}%`;
	return `1 / ${Math.round(1 / chance).toLocaleString('en-US')}`;
}
