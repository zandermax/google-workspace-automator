import { weeklyTrigger } from '../triggerFactory';

export const triageSummaryCleanupTrigger = () =>
	weeklyTrigger('cleanupResolvedTriageSummaries');
