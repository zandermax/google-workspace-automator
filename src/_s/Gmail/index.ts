const driveTriggerFunctions = ['deleteOldUntitledSpreadsheets'] as const;

const gmailTriggerFunctions = [
	'aiSorter',
	'cleanupResolvedTriageSummaries',
	'deleteBotSmsEmails',
	'deleteOldInvites',
	'deleteOldPromos',
	'deleteOldUnread',
	'deleteOldUpdates',
	'dryRunAiSorter',
	'dryRunSortInbox',
	'labelDigestForRecycle',
	'recycle',
] as const;

export type TriggerFunction = (
	typeof driveTriggerFunctions | typeof gmailTriggerFunctions
)[number];
