import { gql, type TypedDocumentNode } from "@apollo/client";

// Invloo, the invoicing app (see invloo.server.ts): your connected account, and draft invoices
// made from a project's tracked time.

export type InvoiceLine = {
	description: string;
	quantity: number;
	unitPriceMinor: number;
	totalMinor: number;
};
export type ProjectInvoice = {
	id: string;
	link: string;
	createdAt: string;
	totalMinor: number;
	currency: string;
	hours: number;
	status: string | null;
	number: string | null;
};
export type ProjectBilling = {
	workspace: string;
	contactId: string;
	contactName: string;
	currency: string;
	method: string;
	rateMinor: number | null;
};

export const INVLOO_ACCOUNT: TypedDocumentNode<
	{
		invlooReady: boolean;
		invlooAccount: { email: string | null; needsReconnect: boolean } | null;
	},
	Record<string, never>
> = gql`
	query InvlooAccount {
		invlooReady
		invlooAccount {
			email
			needsReconnect
		}
	}
`;

export const DISCONNECT_INVLOO: TypedDocumentNode<
	{ disconnectInvloo: boolean },
	Record<string, never>
> = gql`
	mutation DisconnectInvloo {
		disconnectInvloo
	}
`;

export const INVLOO_WORKSPACES: TypedDocumentNode<
	{
		invlooWorkspaces: { slug: string; name: string; currency: string | null }[];
	},
	Record<string, never>
> = gql`
	query InvlooWorkspaces {
		invlooWorkspaces {
			slug
			name
			currency
		}
	}
`;

export const INVLOO_CONTACTS: TypedDocumentNode<
	{ invlooContacts: { id: string; name: string }[] },
	{ workspace: string; query?: string }
> = gql`
	query InvlooContacts($workspace: String!, $query: String) {
		invlooContacts(workspace: $workspace, query: $query) {
			id
			name
		}
	}
`;

export const PROJECT_BILLING: TypedDocumentNode<
	{
		projectBilling: {
			setup: ProjectBilling | null;
			ready: {
				label: string;
				totalMinor: number;
				currency: string;
				lines: InvoiceLine[];
			} | null;
			alreadyInvoicedMinor: number;
			invoices: ProjectInvoice[];
		};
	},
	{ slug: string; projectId: string }
> = gql`
	query ProjectBilling($slug: String!, $projectId: ID!) {
		projectBilling(slug: $slug, projectId: $projectId) {
			setup {
				workspace
				contactId
				contactName
				currency
				method
				rateMinor
			}
			ready {
				label
				totalMinor
				currency
				lines {
					description
					quantity
					unitPriceMinor
					totalMinor
				}
			}
			alreadyInvoicedMinor
			invoices {
				id
				link
				createdAt
				totalMinor
				currency
				hours
				status
				number
			}
		}
	}
`;

export const SET_PROJECT_BILLING: TypedDocumentNode<
	{ setProjectBilling: ProjectBilling },
	{
		slug: string;
		projectId: string;
		workspace: string;
		contactId: string;
		contactName: string;
		currency: string;
		rateMinor: number;
	}
> = gql`
	mutation SetProjectBilling(
		$slug: String!
		$projectId: ID!
		$workspace: String!
		$contactId: ID!
		$contactName: String!
		$currency: String!
		$rateMinor: Int!
	) {
		setProjectBilling(
			slug: $slug
			projectId: $projectId
			workspace: $workspace
			contactId: $contactId
			contactName: $contactName
			currency: $currency
			rateMinor: $rateMinor
		) {
			workspace
			contactId
			contactName
			currency
			method
			rateMinor
		}
	}
`;

export const CREATE_INVLOO_INVOICE: TypedDocumentNode<
	{ createInvlooInvoice: { id: string; link: string } },
	{ slug: string; projectId: string }
> = gql`
	mutation CreateInvlooInvoice($slug: String!, $projectId: ID!) {
		createInvlooInvoice(slug: $slug, projectId: $projectId) {
			id
			link
		}
	}
`;

/** the mobile app's way in: Invloo's approval page, which answers to zadaci://invloo */
export const INVLOO_CONNECT_URL: TypedDocumentNode<
	{ invlooConnectUrl: string },
	Record<string, never>
> = gql`
	query InvlooConnectUrl {
		invlooConnectUrl
	}
`;

/** the app's half of connecting: "account", "cancelled", "failed" or "expired" */
export const FINISH_INVLOO_CONNECT: TypedDocumentNode<
	{ finishInvlooConnect: string },
	{ code?: string; state: string }
> = gql`
	mutation FinishInvlooConnect($code: String, $state: String!) {
		finishInvlooConnect(code: $code, state: $state)
	}
`;
