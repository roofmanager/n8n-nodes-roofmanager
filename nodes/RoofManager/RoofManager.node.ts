import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const BASE_URL = 'https://www.roofmanager.ca/v1';

/** The most GET /reports returns per page; further pages follow `next_cursor`. */
const REPORTS_PAGE_SIZE = 50;

/** The most GET /customers, /leads and /jobs return. These endpoints have no paging. */
const CRM_LIST_MAX = 200;

// ── Field definitions ──────────────────────────────────────────────────────

const resourceField: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Account', value: 'account' },
		{ name: 'Address', value: 'address' },
		{ name: 'Customer', value: 'customer' },
		{ name: 'Job', value: 'job' },
		{ name: 'Lead', value: 'lead' },
		{ name: 'Roof Report', value: 'report' },
	],
	default: 'report',
};

const operationFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get the account',
				description: 'Get the account name, mode (live or test) and report credit balance',
			},
		],
		default: 'get',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['address'] } },
		options: [
			{
				name: 'Check',
				value: 'check',
				action: 'Check an address',
				description:
					'Find the building an address lands on (free). Returns the resolved address, a map link and an address token for ordering.',
			},
		],
		default: 'check',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['report'] } },
		options: [
			{
				name: 'Cancel',
				value: 'cancel',
				action: 'Cancel a roof report',
				description: 'Cancel a report that is still queued; the credit is returned',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get a roof report',
				description: 'Get the status of a report, and its summary and PDF link when ready',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many roof reports',
				description: 'List reports ordered through the API',
			},
			{
				name: 'Get Measurements',
				value: 'getMeasurements',
				action: 'Get roof measurements',
				description: 'Areas, edges, faces, materials and waste of a finished report',
			},
			{
				name: 'Order',
				value: 'order',
				action: 'Order a roof report',
				description:
					'Order a roof measurement report for a house (uses one report credit on a live key)',
			},
		],
		default: 'order',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['customer'] } },
		options: [
			{
				name: 'Add Note',
				value: 'addNote',
				action: 'Add a note to a customer',
				description: 'Log a call, text, email, meeting, site visit or note',
			},
			{ name: 'Create', value: 'create', action: 'Create a customer', description: 'Add a customer' },
			{ name: 'Get', value: 'get', action: 'Get a customer', description: 'Get one customer' },
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many customers',
				description: 'Search customers by name, email, phone or address',
			},
			{ name: 'Update', value: 'update', action: 'Update a customer', description: 'Edit a customer' },
		],
		default: 'create',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['lead'] } },
		options: [
			{ name: 'Create', value: 'create', action: 'Create a lead', description: 'Add a lead' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many leads', description: 'List leads' },
			{ name: 'Update', value: 'update', action: 'Update a lead', description: 'Update a lead' },
		],
		default: 'create',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['job'] } },
		options: [
			{ name: 'Create', value: 'create', action: 'Create a job', description: 'Create a job' },
			{ name: 'Get', value: 'get', action: 'Get a job', description: 'Get one job' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many jobs', description: 'List jobs' },
		],
		default: 'create',
	},
];

const addressFields: INodeProperties[] = [
	{
		displayName: 'Address',
		name: 'address',
		type: 'string',
		required: true,
		default: '',
		placeholder: '11153 Saskatchewan Dr NW, Edmonton, AB T6G 2S1',
		description: 'Full street address with city and state or province (Canada or the United States)',
		displayOptions: { show: { resource: ['address'], operation: ['check'] } },
	},
];

const reportFields: INodeProperties[] = [
	{
		displayName: 'Address',
		name: 'address',
		type: 'string',
		required: true,
		default: '',
		placeholder: '11153 Saskatchewan Dr NW, Edmonton, AB T6G 2S1',
		description: 'Full street address with city and state or province (Canada or the United States)',
		displayOptions: { show: { resource: ['report'], operation: ['order'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['report'], operation: ['order'] } },
		options: [
			{
				displayName: 'Address Token',
				name: 'address_token',
				type: 'string',
				typeOptions: { password: true },
				default: '',
				description:
					'Token from Address → Check (valid 15 minutes). Leave empty and the node checks the address itself and orders at the building it finds.',
			},
			{
				displayName: 'Allow Duplicate',
				name: 'allow_duplicate',
				type: 'boolean',
				default: false,
				description:
					'Whether to order a second report for an address that already has one queued',
			},
			{
				displayName: 'Client Reference',
				name: 'client_reference',
				type: 'string',
				default: '',
				description:
					'Your own ID for this job (for example the CRM job number). Ordering again with the same value returns the existing report instead of charging again.',
			},
			{
				displayName: 'Email Report',
				name: 'email_report',
				type: 'boolean',
				default: true,
				description: 'Whether to also email the account when the report is ready',
			},
			{
				displayName: 'Latitude',
				name: 'latitude',
				type: 'number',
				typeOptions: { numberPrecision: 7 },
				default: 0,
				description: 'A point on the roof itself. Send together with Longitude.',
			},
			{
				displayName: 'Longitude',
				name: 'longitude',
				type: 'number',
				typeOptions: { numberPrecision: 7 },
				default: 0,
				description: 'Send together with Latitude',
			},
			{
				displayName: 'Notes',
				name: 'notes',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				description: 'Notes for the person tracing the roof',
			},
			{
				displayName: 'Strict Address',
				name: 'strict_address',
				type: 'boolean',
				default: false,
				description:
					'Whether to refuse the order (no charge) unless the address resolves to a specific rooftop',
			},
		],
	},
	{
		displayName: 'Job ID',
		name: 'jobId',
		type: 'string',
		required: true,
		default: '',
		description: 'The job_id returned when the report was ordered',
		displayOptions: { show: { resource: ['report'], operation: ['get', 'getMeasurements', 'cancel'] } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['report'], operation: ['getMeasurements'] } },
		options: [
			{
				displayName: 'Sections',
				name: 'sections',
				type: 'multiOptions',
				default: ['summary'],
				description:
					'Which parts of the measurements to return. Only the summary is returned when this option is not added.',
				options: [
					{ name: 'Areas', value: 'areas' },
					{ name: 'Edges', value: 'edges' },
					{ name: 'Faces', value: 'faces' },
					{ name: 'Materials', value: 'materials' },
					{ name: 'Summary', value: 'summary' },
					{ name: 'Waste', value: 'waste' },
				],
			},
			{
				displayName: 'Units',
				name: 'units',
				type: 'options',
				default: 'imperial',
				description: 'Units of the measurements. Imperial is used when this option is not added.',
				options: [
					{ name: 'Imperial (Sq Ft, Ft)', value: 'imperial' },
					{ name: 'Metric (M², M)', value: 'metric' },
				],
			},
		],
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['report'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Client Reference',
				name: 'client_reference',
				type: 'string',
				default: '',
				description: 'Only the report ordered with this client reference',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				default: 'ready',
				options: [
					{ name: 'Cancelled', value: 'cancelled' },
					{ name: 'Failed', value: 'failed' },
					{ name: 'Queued', value: 'queued' },
					{ name: 'Ready', value: 'ready' },
				],
			},
		],
	},
];

const customerFieldOptions: INodeProperties[] = [
	{ displayName: 'Address', name: 'address', type: 'string', default: '' },
	{ displayName: 'City', name: 'city', type: 'string', default: '' },
	{ displayName: 'Company', name: 'company', type: 'string', default: '' },
	{
		displayName: 'Email',
		name: 'email',
		type: 'string',
		placeholder: 'name@email.com',
		default: '',
	},
	{ displayName: 'Notes', name: 'notes', type: 'string', typeOptions: { rows: 3 }, default: '' },
	{ displayName: 'Phone', name: 'phone', type: 'string', default: '' },
	{ displayName: 'Postal Code', name: 'postal_code', type: 'string', default: '' },
	{ displayName: 'Province or State', name: 'province', type: 'string', default: '' },
	{ displayName: 'Source', name: 'source', type: 'string', default: '' },
	{ displayName: 'Tags', name: 'tags', type: 'string', default: '', description: 'Comma-separated' },
];

const customerStatusOptions = [
	{ name: 'Completed', value: 'completed' },
	{ name: 'Contacted', value: 'contacted' },
	{ name: 'Inactive', value: 'inactive' },
	{ name: 'Job Approved', value: 'job_approved' },
	{ name: 'Lead', value: 'lead' },
	{ name: 'Quote Sent', value: 'quote_sent' },
];

const customerFields: INodeProperties[] = [
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		description: 'Full name',
		displayOptions: { show: { resource: ['customer'], operation: ['create'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['customer'], operation: ['create'] } },
		options: [
			...customerFieldOptions,
			{
				displayName: 'Allow Duplicate',
				name: 'allow_duplicate',
				type: 'boolean',
				default: false,
				description:
					'Whether to add the customer even if one with the same email or phone exists (otherwise the existing customer is returned)',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				default: 'lead',
				options: customerStatusOptions,
			},
		],
	},
	{
		displayName: 'Customer ID',
		name: 'customerId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['customer'], operation: ['get', 'update', 'addNote'] } },
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['customer'], operation: ['update'] } },
		options: [{ displayName: 'Name', name: 'name', type: 'string', default: '' }, ...customerFieldOptions],
	},
	{
		displayName: 'Kind',
		name: 'kind',
		type: 'options',
		required: true,
		default: 'note',
		options: [
			{ name: 'Call', value: 'call' },
			{ name: 'Email', value: 'email' },
			{ name: 'Meeting', value: 'meeting' },
			{ name: 'Note', value: 'note' },
			{ name: 'Other', value: 'other' },
			{ name: 'Site Visit', value: 'site_visit' },
			{ name: 'Text', value: 'text' },
		],
		displayOptions: { show: { resource: ['customer'], operation: ['addNote'] } },
	},
	{
		displayName: 'Note',
		name: 'note',
		type: 'string',
		typeOptions: { rows: 3 },
		required: true,
		default: '',
		displayOptions: { show: { resource: ['customer'], operation: ['addNote'] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['customer'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Search',
				name: 'search',
				type: 'string',
				default: '',
				description: 'Name, email, phone or address',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				default: 'lead',
				options: customerStatusOptions,
			},
		],
	},
];

const leadStatusOptions = [
	{ name: 'Appointment', value: 'appointment' },
	{ name: 'Contacted', value: 'contacted' },
	{ name: 'Lost', value: 'lost' },
	{ name: 'New', value: 'new' },
	{ name: 'Quoted', value: 'quoted' },
	{ name: 'Won', value: 'won' },
];

const leadFieldOptions: INodeProperties[] = [
	{ displayName: 'Address', name: 'address', type: 'string', default: '' },
	{
		displayName: 'Email',
		name: 'email',
		type: 'string',
		placeholder: 'name@email.com',
		default: '',
	},
	{
		displayName: 'Estimated Value',
		name: 'est_value',
		type: 'number',
		default: 0,
	},
	{ displayName: 'Notes', name: 'notes', type: 'string', typeOptions: { rows: 3 }, default: '' },
	{ displayName: 'Phone', name: 'phone', type: 'string', default: '' },
	{ displayName: 'Source', name: 'source', type: 'string', default: '' },
	{ displayName: 'Status', name: 'status', type: 'options', default: 'new', options: leadStatusOptions },
];

const leadFields: INodeProperties[] = [
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['lead'], operation: ['create'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['lead'], operation: ['create'] } },
		options: leadFieldOptions,
	},
	{
		displayName: 'Lead ID',
		name: 'leadId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['lead'], operation: ['update'] } },
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['lead'], operation: ['update'] } },
		options: [{ displayName: 'Name', name: 'name', type: 'string', default: '' }, ...leadFieldOptions],
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['lead'], operation: ['getAll'] } },
		options: [
			{ displayName: 'Status', name: 'status', type: 'options', default: 'new', options: leadStatusOptions },
		],
	},
];

const jobFields: INodeProperties[] = [
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['job'], operation: ['create'] } },
	},
	{
		displayName: 'Scheduled Date',
		name: 'scheduledDate',
		type: 'string',
		required: true,
		default: '',
		placeholder: '2026-12-15',
		description: 'YYYY-MM-DD',
		displayOptions: { show: { resource: ['job'], operation: ['create'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['job'], operation: ['create'] } },
		options: [
			{
				displayName: 'Crew Size',
				name: 'crew_size',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 50 },
				default: 1,
			},
			{
				displayName: 'Customer ID',
				name: 'crm_customer_id',
				type: 'number',
				default: 0,
				description: 'Roof Manager customer this job is for',
			},
			{
				displayName: 'Job Type',
				name: 'job_type',
				type: 'string',
				default: 'install',
				description: 'For example install, repair or inspection',
			},
			{ displayName: 'Notes', name: 'notes', type: 'string', typeOptions: { rows: 3 }, default: '' },
			{ displayName: 'Property Address', name: 'property_address', type: 'string', default: '' },
			{
				displayName: 'Scheduled Time',
				name: 'scheduled_time',
				type: 'string',
				default: '',
				placeholder: '08:30',
				description: 'HH:MM, 24-hour',
			},
		],
	},
	{
		displayName: 'Job ID',
		name: 'jobId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['job'], operation: ['get'] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['job'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Month',
				name: 'month',
				type: 'string',
				default: '',
				placeholder: '2026-12',
				description: 'Only jobs scheduled in this month (YYYY-MM)',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				default: 'scheduled',
				options: [
					{ name: 'Cancelled', value: 'cancelled' },
					{ name: 'Completed', value: 'completed' },
					{ name: 'In Progress', value: 'in_progress' },
					{ name: 'Postponed', value: 'postponed' },
					{ name: 'Scheduled', value: 'scheduled' },
				],
			},
		],
	},
];

const listFields: INodeProperties[] = [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['report'], operation: ['getAll'] } },
	},
	{
		// Any number works here: the node reads as many pages as it takes.
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['report'], operation: ['getAll'], returnAll: [false] } },
	},
	{
		// No Return All here: the API has no cursor or page parameter for customers,
		// leads and jobs, only a limit of up to 200.
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: CRM_LIST_MAX },
		default: 50,
		description: 'Max number of results to return',
		hint: 'The Roof Manager API does not page this list, so 200 is the most it can return',
		displayOptions: { show: { resource: ['customer', 'job', 'lead'], operation: ['getAll'] } },
	},
];

// ── Helpers ────────────────────────────────────────────────────────────────

function clean(obj: IDataObject): IDataObject {
	const out: IDataObject = {};
	for (const [k, v] of Object.entries(obj)) {
		if (v === '' || v === undefined || v === null) continue;
		out[k] = v;
	}
	return out;
}

async function roofManagerRequest(
	ctx: IExecuteFunctions,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
	idempotencyKey?: string,
): Promise<IDataObject> {
	try {
		return (await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'roofManagerApi', {
			method,
			url: `${BASE_URL}${path}`,
			body,
			qs,
			json: true,
			headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
		})) as IDataObject;
	} catch (error) {
		throw new NodeApiError(ctx.getNode(), error as JsonObject);
	}
}

/** GET /reports, following `next_cursor` until there are no more pages or `max` is reached. */
async function listReports(
	ctx: IExecuteFunctions,
	filters: IDataObject,
	max: number,
): Promise<IDataObject[]> {
	const reports: IDataObject[] = [];
	let cursor: string | undefined;
	while (reports.length < max) {
		const qs: IDataObject = {
			...filters,
			limit: Math.min(REPORTS_PAGE_SIZE, max - reports.length),
		};
		if (cursor) qs.cursor = cursor;
		const page = await roofManagerRequest(ctx, 'GET', '/reports', undefined, qs);
		reports.push(...((page.results as IDataObject[] | undefined) ?? []));
		const next = page.next_cursor as string | null | undefined;
		if (!next || next === cursor) break;
		cursor = next;
	}
	return reports;
}

/** GET /customers, /leads or /jobs: one request, because these endpoints have no paging. */
async function listCrm(
	ctx: IExecuteFunctions,
	key: 'customers' | 'leads' | 'jobs',
	itemIndex: number,
): Promise<IDataObject[]> {
	const qs = clean(ctx.getNodeParameter('filters', itemIndex, {}) as IDataObject);
	qs.limit = Math.min(ctx.getNodeParameter('limit', itemIndex, 50) as number, CRM_LIST_MAX);
	const res = await roofManagerRequest(ctx, 'GET', `/${key}`, undefined, qs);
	return (res[key] as IDataObject[] | undefined) ?? [];
}

// ── Node ───────────────────────────────────────────────────────────────────

export class RoofManager implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Roof Manager',
		name: 'roofManager',
		icon: { light: 'file:../../icons/roofmanager.svg', dark: 'file:../../icons/roofmanager.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Order roof measurement reports and work with customers, leads and jobs in Roof Manager',
		defaults: { name: 'Roof Manager' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'roofManagerApi', required: true }],
		properties: [
			resourceField,
			...operationFields,
			...addressFields,
			...listFields,
			...reportFields,
			...customerFields,
			...leadFields,
			...jobFields,
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;

		for (let i = 0; i < items.length; i++) {
			try {
				// One key per node, item and execution: if n8n retries this item, the API
				// returns the first result instead of ordering or writing twice.
				const idem = `n8n-${this.getExecutionId()}-${this.getNode().id}-${i}`.slice(0, 128);
				let result: IDataObject | IDataObject[];

				if (resource === 'account') {
					result = await roofManagerRequest(this, 'GET', '/account');
				} else if (resource === 'address') {
					const address = this.getNodeParameter('address', i) as string;
					result = await roofManagerRequest(this, 'POST', '/address/preview', { address });
				} else if (resource === 'report') {
					if (operation === 'order') {
						const address = this.getNodeParameter('address', i) as string;
						const extra = clean(this.getNodeParameter('additionalFields', i, {}) as IDataObject);
						let addressToken = String(extra.address_token ?? '');
						if (!extra.latitude || !extra.longitude) {
							delete extra.latitude;
							delete extra.longitude;
						}
						let preview: IDataObject | undefined;
						if (!addressToken) {
							preview = await roofManagerRequest(this, 'POST', '/address/preview', { address });
							if (preview.address_match === 'unresolved' && !extra.latitude) {
								throw new NodeOperationError(
									this.getNode(),
									`Roof Manager could not find this address: ${String(preview.advice ?? address)}`,
									{ itemIndex: i },
								);
							}
							addressToken = String(preview.address_token ?? '');
						}
						const order = await roofManagerRequest(
							this,
							'POST',
							'/reports',
							{ ...extra, address, address_token: addressToken, idempotency_key: idem },
							undefined,
							idem,
						);
						result = preview
							? { ...order, map_preview_url: preview.map_preview_url ?? null }
							: order;
					} else if (operation === 'get') {
						const jobId = encodeURIComponent(this.getNodeParameter('jobId', i) as string);
						result = await roofManagerRequest(this, 'GET', `/reports/${jobId}`);
					} else if (operation === 'getMeasurements') {
						const jobId = encodeURIComponent(this.getNodeParameter('jobId', i) as string);
						const options = this.getNodeParameter('options', i, {}) as IDataObject;
						const sections = (options.sections as string[] | undefined) ?? ['summary'];
						const units = (options.units as string | undefined) ?? 'imperial';
						result = await roofManagerRequest(this, 'GET', `/reports/${jobId}/measurements`, undefined, {
							sections: sections.length ? sections.join(',') : 'all',
							units,
						});
					} else if (operation === 'cancel') {
						const jobId = encodeURIComponent(this.getNodeParameter('jobId', i) as string);
						result = await roofManagerRequest(this, 'DELETE', `/reports/${jobId}`);
					} else {
						const qs = clean(this.getNodeParameter('filters', i, {}) as IDataObject);
						const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
						const max = returnAll ? Infinity : (this.getNodeParameter('limit', i, 50) as number);
						result = await listReports(this, qs, max);
					}
				} else if (resource === 'customer') {
					if (operation === 'create') {
						const body = {
							name: this.getNodeParameter('name', i) as string,
							...clean(this.getNodeParameter('additionalFields', i, {}) as IDataObject),
							idempotency_key: idem,
						};
						result = await roofManagerRequest(this, 'POST', '/customers', body, undefined, idem);
					} else if (operation === 'get') {
						const id = encodeURIComponent(this.getNodeParameter('customerId', i) as string);
						result = await roofManagerRequest(this, 'GET', `/customers/${id}`);
					} else if (operation === 'update') {
						const id = encodeURIComponent(this.getNodeParameter('customerId', i) as string);
						const body = clean(this.getNodeParameter('updateFields', i, {}) as IDataObject);
						result = await roofManagerRequest(
							this,
							'PATCH',
							`/customers/${id}`,
							{ ...body, idempotency_key: idem },
							undefined,
							idem,
						);
					} else if (operation === 'addNote') {
						const id = encodeURIComponent(this.getNodeParameter('customerId', i) as string);
						const body = {
							kind: this.getNodeParameter('kind', i) as string,
							note: this.getNodeParameter('note', i) as string,
							idempotency_key: idem,
						};
						result = await roofManagerRequest(this, 'POST', `/customers/${id}/notes`, body, undefined, idem);
					} else {
						result = await listCrm(this, 'customers', i);
					}
				} else if (resource === 'lead') {
					if (operation === 'create') {
						const body = {
							name: this.getNodeParameter('name', i) as string,
							...clean(this.getNodeParameter('additionalFields', i, {}) as IDataObject),
							idempotency_key: idem,
						};
						result = await roofManagerRequest(this, 'POST', '/leads', body, undefined, idem);
					} else if (operation === 'update') {
						const id = encodeURIComponent(this.getNodeParameter('leadId', i) as string);
						const body = clean(this.getNodeParameter('updateFields', i, {}) as IDataObject);
						result = await roofManagerRequest(
							this,
							'PATCH',
							`/leads/${id}`,
							{ ...body, idempotency_key: idem },
							undefined,
							idem,
						);
					} else {
						result = await listCrm(this, 'leads', i);
					}
				} else if (resource === 'job') {
					if (operation === 'create') {
						const extra = clean(this.getNodeParameter('additionalFields', i, {}) as IDataObject);
						if (!extra.crm_customer_id) delete extra.crm_customer_id;
						const body = {
							title: this.getNodeParameter('title', i) as string,
							scheduled_date: this.getNodeParameter('scheduledDate', i) as string,
							...extra,
							idempotency_key: idem,
						};
						result = await roofManagerRequest(this, 'POST', '/jobs', body, undefined, idem);
					} else if (operation === 'get') {
						const id = encodeURIComponent(this.getNodeParameter('jobId', i) as string);
						result = await roofManagerRequest(this, 'GET', `/jobs/${id}`);
					} else {
						result = await listCrm(this, 'jobs', i);
					}
				} else {
					throw new NodeOperationError(this.getNode(), `Unknown resource: ${resource}`, {
						itemIndex: i,
					});
				}

				const executionData = this.helpers.constructExecutionMetaData(
					this.helpers.returnJsonArray(result),
					{ itemData: { item: i } },
				);
				returnData.push(...executionData);
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
