import { pruneResolvedTriageSummaries } from '../../Gmail/pendingTriageSummaries';

export const cleanupResolvedTriageSummaries = (): number =>
	pruneResolvedTriageSummaries();
