import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { getPendingActionCount } from '../src/Gmail/pendingActions';
import {
	getTriageSummary,
	removeTriageSummary,
	saveTriageSummaries,
	pruneResolvedTriageSummaries,
	type TriageSummaryPropertyStore,
} from '../src/Gmail/pendingTriageSummaries';
import type { TriageExecutionDirective } from '../src/types/Gmail/triage';

const createPropertyStore = (): TriageSummaryPropertyStore & {
	properties: Map<string, string>;
} => {
	const properties = new Map<string, string>();
	return {
		properties,
		getProperties: () => Object.fromEntries(properties),
		getProperty: (key) => properties.get(key) ?? null,
		setProperty: (key, value) => properties.set(key, value),
		deleteProperty: (key) => properties.delete(key),
	};
};

const createDirective = (threadId: string): TriageExecutionDirective => ({
	threadId,
	classification: {
		id: threadId,
		category: 'triage/newsletters',
		timeSensitive: false,
		actionRequired: false,
		summary: 'Weekly product updates and announcements.',
		highlights: ['Release notes', 'Upcoming webinar'],
		keyDetail: 'Webinar Friday',
	},
	email: {
		id: threadId,
		sender: 'news@example.com',
		senderDomain: 'example.com',
		subject: 'Weekly update',
		snippet: '',
		hasAttachment: false,
		attachmentTypes: [],
		attachmentIcons: [],
		ageInDays: 1,
		sizeKb: 1,
		date: new Date(),
	},
	actionType: 'apply-label-only',
	triageLabel: 'triage/newsletters',
	reason: 'Newsletter',
});

test('getPendingActionCount delegates to the injected provider', () => {
	const count = getPendingActionCount({ countPending: () => 7 });
	assert.equal(count, 7);
});

test('getPendingActionCount returns zero when nothing is pending', () => {
	const count = getPendingActionCount({ countPending: () => 0 });
	assert.equal(count, 0);
});

test('getPendingActionCount throws a clear error when GmailApp is unavailable and no provider is given', () => {
	assert.throws(() => getPendingActionCount(), /GmailApp is not available/u);
});

test('triage summaries persist by thread ID and are removed after resolution', () => {
	const store = createPropertyStore();

	saveTriageSummaries([createDirective('thread-1')], store);
	assert.deepEqual(getTriageSummary('thread-1', store), {
		category: 'triage/newsletters',
		summary: 'Weekly product updates and announcements.',
		highlights: ['Release notes', 'Upcoming webinar'],
		keyDetail: 'Webinar Friday',
		sizeKb: 1,
	});

	removeTriageSummary('thread-1', store);
	assert.equal(getTriageSummary('thread-1', store), undefined);
});

test('resolved-summary cleanup preserves pending threads across pages and unrelated properties', () => {
	const store = createPropertyStore();
	saveTriageSummaries(
		[
			createDirective('early'),
			createDirective('late'),
			createDirective('stale'),
		],
		store
	);
	store.setProperty('ACTIONS_PAGE_URL', 'configured-url');
	store.setProperty('GEMINI_API_KEY', 'test-key');

	const firstPage = Array.from({ length: 100 }, (_, index) => ({
		getId: () => (index === 0 ? 'early' : `other-${index}`),
	}));
	const starts: number[] = [];
	const removed = pruneResolvedTriageSummaries(
		(query, start, max) => {
			assert.equal(query, 'label:"Digest/Pending-Action" -in:trash');
			assert.equal(max, 100);
			starts.push(start);
			return start === 0 ? firstPage : [{ getId: () => 'late' }];
		},
		store,
		(threadId) => {
			assert.equal(threadId, 'stale');
			return null;
		}
	);

	assert.deepEqual(starts, [0, 100]);
	assert.equal(removed, 1);
	assert.ok(getTriageSummary('early', store));
	assert.ok(getTriageSummary('late', store));
	assert.equal(getTriageSummary('stale', store), undefined);
	assert.equal(store.getProperty('ACTIONS_PAGE_URL'), 'configured-url');
	assert.equal(store.getProperty('GEMINI_API_KEY'), 'test-key');
});

test('resolved-summary cleanup deletes nothing when a later pending search page fails', () => {
	const store = createPropertyStore();
	saveTriageSummaries([createDirective('unseen')], store);

	assert.throws(
		() =>
			pruneResolvedTriageSummaries(
				(_query, start) => {
					if (start > 0) {
						throw new Error('Search unavailable');
					}
					return Array.from({ length: 100 }, (_, index) => ({
						getId: () => `other-${index}`,
					}));
				},
				store,
				() => {
					assert.fail('Thread lookup must not run after search failure');
				}
			),
		/Search unavailable/
	);
	assert.ok(getTriageSummary('unseen', store));
});

test('resolved-summary cleanup retains a pending thread missed by a changing search result', () => {
	const store = createPropertyStore();
	saveTriageSummaries(
		[createDirective('still-pending'), createDirective('resolved')],
		store
	);

	const removed = pruneResolvedTriageSummaries(
		() => [],
		store,
		(threadId) =>
			threadId === 'still-pending'
				? {
						isInTrash: () => false,
						getLabels: () => [{ getName: () => 'Digest/Pending-Action' }],
					}
				: null
	);

	assert.equal(removed, 1);
	assert.ok(getTriageSummary('still-pending', store));
	assert.equal(getTriageSummary('resolved', store), undefined);
});
