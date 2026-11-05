export interface ActionsPageUrlProvider {
	getActionsPageUrl(): string;
}

const defaultActionsPageUrlProvider: ActionsPageUrlProvider = {
	getActionsPageUrl(): string {
		if (
			typeof PropertiesService === 'undefined' ||
			!PropertiesService.getScriptProperties
		) {
			throw new Error(
				'PropertiesService is not available; cannot read ACTIONS_PAGE_URL from Script Properties.'
			);
		}

		const url = PropertiesService.getScriptProperties()
			.getProperty('ACTIONS_PAGE_URL')
			?.trim();
		if (!url) {
			throw new Error(
				'ACTIONS_PAGE_URL is required. Set it in Project Settings > Script properties to the deployed Web App /exec URL (see README).'
			);
		}
		if (
			!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(
				url
			)
		) {
			throw new Error(
				'ACTIONS_PAGE_URL is invalid. Set it in Project Settings > Script properties to https://script.google.com/macros/s/<deployment-id>/exec without query parameters or a fragment (see README).'
			);
		}

		return url;
	},
};

export const getActionsPageUrl = (
	provider: ActionsPageUrlProvider = defaultActionsPageUrlProvider
): string => provider.getActionsPageUrl();
