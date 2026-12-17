import { useMutation, useQuery } from "@apollo/client/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { InvlooLogo } from "#/components/invloo-logo";
import { ConfirmModal } from "#/components/q/confirm";
import {
	DISCONNECT_INVLOO,
	INVLOO_ACCOUNT,
} from "@zadaci/shared/graphql/invloo-operations";
import { toast } from "#/lib/toast";
import { SRow } from "./ui";

/** Off to Invloo to connect your account, then back to this page. */
export const connectInvloo = () => {
	location.href = `/api/invloo/connect?${new URLSearchParams({ back: location.pathname + location.search })}`;
};

/** Back from Invloo (?invloo=account|cancelled|failed): say how it went, once. */
export function useInvlooResult() {
	const { invloo } = useSearch({ strict: false }) as { invloo?: string };
	const navigate = useNavigate();
	useEffect(() => {
		if (!invloo) return;
		if (invloo === "account") toast.success("Invloo connected");
		else if (invloo === "cancelled") toast.info("You didn't connect Invloo");
		else
			toast.error("Couldn't connect Invloo", {
				desc: "Invloo didn't let Zadaci in. Try again.",
			});
		void navigate({
			to: ".",
			search: (s: Record<string, unknown>) => ({ ...s, invloo: undefined }),
			replace: true,
		});
	}, [invloo, navigate]);
}

/** Settings → Connected apps: your Invloo account, to make draft invoices from tracked time. */
export function InvlooAccountRow() {
	useInvlooResult();
	const { data } = useQuery(INVLOO_ACCOUNT, {
		fetchPolicy: "cache-and-network",
	});
	const [disconnect] = useMutation(DISCONNECT_INVLOO, {
		refetchQueries: ["InvlooAccount"],
		awaitRefetchQueries: true,
	});
	const [confirming, setConfirming] = useState(false);
	// not turned on on this server: nothing to connect
	if (!data?.invlooReady) return null;
	const account = data.invlooAccount;
	return (
		<SRow
			t={
				<span className="row" style={{ gap: 8 }}>
					<InvlooLogo className="size-4 shrink-0" />
					Invloo
				</span>
			}
			d={
				account?.needsReconnect
					? "Invloo turned down the saved sign-in. Connect it again."
					: account
						? `Connected${account.email ? ` as ${account.email}` : ""}. Make a draft invoice from a project's ⋯ → Billing.`
						: "Turn a project's tracked time into a draft invoice in Invloo. You send it from Invloo."
			}
		>
			{(!account || account.needsReconnect) && (
				<button
					type="button"
					className="btn btn-primary btn-sm"
					onClick={connectInvloo}
				>
					{account ? "Reconnect Invloo" : "Connect Invloo"}
				</button>
			)}
			{/* also when a reconnect is needed: forgetting it never needs Invloo's say-so */}
			{account && (
				<button
					type="button"
					className="btn btn-secondary btn-sm"
					onClick={() => setConfirming(true)}
				>
					Disconnect
				</button>
			)}
			<ConfirmModal
				open={confirming}
				onOpenChange={setConfirming}
				title="Disconnect Invloo?"
				ok="Disconnect"
				danger
				body="We delete your Invloo access here and revoke Zadaci at Invloo. Draft invoices you made stay in Invloo, and their links stay on your projects."
				onConfirm={() =>
					toast
						.promise(disconnect(), {
							loading: "Disconnecting Invloo…",
							success: "Invloo disconnected",
							error: "Couldn't disconnect it",
						})
						.catch(() => {})
				}
			/>
		</SRow>
	);
}
