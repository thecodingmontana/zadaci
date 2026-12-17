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
	status: string | null;
	number: string | null;
	hours: number;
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

export const INVOICE_PREVIEW: TypedDocumentNode<
	{ invoicePreview: InvoiceLine[] },
	{ slug: string; projectId: string; by: "task" | "person"; rateMinor: number }
> = gql`
	query InvoicePreview(
		$slug: String!
		$projectId: ID!
		$by: String!
		$rateMinor: Int!
	) {
		invoicePreview(
			slug: $slug
			projectId: $projectId
			by: $by
			rateMinor: $rateMinor
		) {
			description
			quantity
			unitPriceMinor
			totalMinor
		}
	}
`;

export const PROJECT_INVOICES: TypedDocumentNode<
	{
		workspace: {
			id: string;
			project: { id: string; invlooInvoices: ProjectInvoice[] } | null;
		} | null;
	},
	{ slug: string; projectId: string }
> = gql`
	query ProjectInvoices($slug: String!, $projectId: ID!) {
		workspace(slug: $slug) {
			id
			project(id: $projectId) {
				id
				invlooInvoices {
					id
					link
					createdAt
					status
					number
					hours
				}
			}
		}
	}
`;

export const CREATE_INVLOO_INVOICE: TypedDocumentNode<
	{ createInvlooInvoice: { id: string; link: string } },
	{
		slug: string;
		projectId: string;
		workspace: string;
		contactId: string;
		currency: string;
		by: "task" | "person";
		rateMinor: number;
	}
> = gql`
	mutation CreateInvlooInvoice(
		$slug: String!
		$projectId: ID!
		$workspace: String!
		$contactId: ID!
		$currency: String!
		$by: String!
		$rateMinor: Int!
	) {
		createInvlooInvoice(
			slug: $slug
			projectId: $projectId
			workspace: $workspace
			contactId: $contactId
			currency: $currency
			by: $by
			rateMinor: $rateMinor
		) {
			id
			link
		}
	}
`;
