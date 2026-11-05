import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { getActionsPageUrl } from '../src/Gmail/actionsPageUrlProvider';

test('getActionsPageUrl returns the URL from the provider', () => {
	const url = getActionsPageUrl({
		getActionsPageUrl: () => 'https://script.google.com/macros/s/abc/exec',
	});

	assert.equal(url, 'https://script.google.com/macros/s/abc/exec');
});

const withGlobals = (
	values: Record<string, unknown>,
	run: () => void
): void => {
	const originals = Object.keys(values).map(
		(key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
	);
	for (const [key, value] of Object.entries(values)) {
		Object.defineProperty(globalThis, key, {
			configurable: true,
			writable: true,
			value,
		});
	}
	try {
		run();
	} finally {
		for (const [key, descriptor] of originals) {
			if (descriptor) {
				Object.defineProperty(globalThis, key, descriptor);
			} else {
				Reflect.deleteProperty(globalThis, key);
			}
		}
	}
};

const propertiesService = (value: string | null) => ({
	getScriptProperties: () => ({
		getProperty: (key: string) => {
			assert.equal(key, 'ACTIONS_PAGE_URL');
			return value;
		},
	}),
});

test('default provider uses the configured URL, trims whitespace, and ignores ScriptApp', () => {
	const url = 'https://script.google.com/macros/s/configured-id_123/exec';
	withGlobals(
		{
			PropertiesService: propertiesService(` \n${url}\t `),
			ScriptApp: {
				getService: () => {
					throw new Error('Must not discover a URL');
				},
			},
		},
		() => assert.equal(getActionsPageUrl(), url)
	);
});

test('default provider fails explicitly when PropertiesService is unavailable', () => {
	withGlobals({ PropertiesService: undefined }, () => {
		assert.throws(
			() => getActionsPageUrl(),
			/PropertiesService.*ACTIONS_PAGE_URL/
		);
	});
});

for (const value of [null, '', ' \n\t ']) {
	test(`default provider rejects missing configuration: ${JSON.stringify(value)}`, () => {
		withGlobals({ PropertiesService: propertiesService(value) }, () => {
			assert.throws(
				() => getActionsPageUrl(),
				/ACTIONS_PAGE_URL is required.*Project Settings/
			);
		});
	});
}

for (const value of [
	'https://script.google.com/macros/s/id/dev',
	'http://script.google.com/macros/s/id/exec',
	'https://script.google.com.evil.example/macros/s/id/exec',
	'https://example.com/macros/s/id/exec',
	'https://script.google.com/macros/s//exec',
	'https://script.google.com/macros/s/id/exec?test=1',
	'https://script.google.com/macros/s/id/exec#fragment',
	'https://script.google.com/macros/s/id/exec/extra',
]) {
	test(`default provider rejects invalid URL: ${value}`, () => {
		withGlobals({ PropertiesService: propertiesService(value) }, () => {
			assert.throws(
				() => getActionsPageUrl(),
				/ACTIONS_PAGE_URL is invalid.*Project Settings/
			);
		});
	});
}
