import {
	type TriageCategory,
	type TriageExecutionDirective,
} from '@/types/Gmail/triage';
import {
	PENDING_ACTION_LABEL,
	PENDING_ACTION_SEARCH_QUERY,
} from './actionRules';

const PROPERTY_PREFIX = 'TRIAGE_SUMMARY_';

export interface TriageSummary {
	category?: TriageCategory;
	summary: string;
	highlights: string[];
	keyDetail: string;
	sizeKb?: number;
}

export interface TriageSummaryPropertyStore {
	getProperties(): Record<string, string>;
	getProperty(key: string): string | null;
	setProperty(key: string, value: string): void;
	deleteProperty(key: string): void;
}

const defaultStore = (): TriageSummaryPropertyStore | undefined => {
	if (typeof PropertiesService === 'undefined') {
		return undefined;
	}

	return PropertiesService.getScriptProperties();
};

const propertyKey = (threadId: string): string =>
	`${PROPERTY_PREFIX}${threadId}`;

type PendingSummarySearch = (
	query: string,
	start: number,
	max: number
) => Array<{ getId(): string }>;

type SummaryThreadLookup = (threadId: string) => {
	isInTrash(): boolean;
	getLabels(): Array<{ getName(): string }>;
} | null;

const defaultSummarySearch: PendingSummarySearch = (query, start, max) => {
	if (typeof GmailApp === 'undefined') {
		throw new Error(
			'GmailApp is not available; cannot reconcile triage summaries.'
		);
	}
	return GmailApp.search(query, start, max);
};

const defaultSummaryThreadLookup: SummaryThreadLookup = (threadId) => {
	if (typeof GmailApp === 'undefined' || !GmailApp.getThreadById) {
		throw new Error(
			'GmailApp is not available; cannot verify resolved triage summaries.'
		);
	}
	return GmailApp.getThreadById(threadId);
};

export const pruneResolvedTriageSummaries = (
	search: PendingSummarySearch = defaultSummarySearch,
	store: TriageSummaryPropertyStore | undefined = defaultStore(),
	getThread: SummaryThreadLookup = defaultSummaryThreadLookup
): number => {
	if (!store) {
		throw new Error(
			'PropertiesService is not available; cannot prune triage summaries.'
		);
	}
	const keys = Object.keys(store.getProperties()).filter((key) =>
		key.startsWith(PROPERTY_PREFIX)
	);
	if (keys.length === 0) {
		return 0;
	}

	const pendingIds = new Set<string>();
	const pageSize = 100;
	for (let start = 0; ; start += pageSize) {
		const threads = search(PENDING_ACTION_SEARCH_QUERY, start, pageSize);
		for (const thread of threads) {
			pendingIds.add(thread.getId());
		}
		if (threads.length < pageSize) {
			break;
		}
	}

	const staleKeys: string[] = [];
	for (const key of keys) {
		const threadId = key.slice(PROPERTY_PREFIX.length);
		if (pendingIds.has(threadId)) {
			continue;
		}

		const thread = getThread(threadId);
		const isPending =
			thread !== null &&
			!thread.isInTrash() &&
			thread
				.getLabels()
				.some((label) => label.getName() === PENDING_ACTION_LABEL);
		if (!isPending) {
			staleKeys.push(key);
		}
	}

	for (const key of staleKeys) {
		store.deleteProperty(key);
	}
	if (typeof Logger !== 'undefined') {
		Logger.log(
			`Pruned ${staleKeys.length} resolved triage summaries; retained ${keys.length - staleKeys.length}.`
		);
	}
	return staleKeys.length;
};

export const saveTriageSummaries = (
	directives: readonly TriageExecutionDirective[],
	store: TriageSummaryPropertyStore | undefined = defaultStore()
): void => {
	if (!store) {
		return;
	}

	for (const directive of directives) {
		const { category, summary, highlights, keyDetail } =
			directive.classification;
		const sizeKb = directive.email.sizeKb;
		store.setProperty(
			propertyKey(directive.threadId),
			JSON.stringify({
				category,
				summary,
				highlights,
				keyDetail,
				sizeKb,
			} satisfies TriageSummary)
		);
	}
};

export const getTriageSummary = (
	threadId: string,
	store: TriageSummaryPropertyStore | undefined = defaultStore()
): TriageSummary | undefined => {
	if (!store) {
		return undefined;
	}

	const raw = store.getProperty(propertyKey(threadId));
	if (!raw) {
		return undefined;
	}

	try {
		const parsed = JSON.parse(raw) as Partial<TriageSummary>;
		if (
			typeof parsed.summary !== 'string' ||
			!Array.isArray(parsed.highlights) ||
			!parsed.highlights.every((highlight) => typeof highlight === 'string') ||
			typeof parsed.keyDetail !== 'string'
		) {
			return undefined;
		}

		return {
			...(typeof parsed.category === 'string'
				? { category: parsed.category as TriageCategory }
				: {}),
			summary: parsed.summary,
			highlights: parsed.highlights,
			keyDetail: parsed.keyDetail,
			...(typeof parsed.sizeKb === 'number' ? { sizeKb: parsed.sizeKb } : {}),
		};
	} catch {
		return undefined;
	}
};

export const removeTriageSummary = (
	threadId: string,
	store: TriageSummaryPropertyStore | undefined = defaultStore()
): void => {
	if (!store) {
		return;
	}

	store.deleteProperty(propertyKey(threadId));
};
