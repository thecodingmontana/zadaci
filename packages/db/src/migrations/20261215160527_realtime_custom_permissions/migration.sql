-- A project's chat follows the workspace's custom permissions too, as the app does (projectRight):
-- an admin can narrow "full access to every project" or "see projects shared with the workspace",
-- and the live chat now follows. Same rules as before otherwise.
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'realtime')
		OR NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
		RETURN;
	END IF;

	-- can() from packages/shared/src/lib/permissions.ts: an admin's custom list for a permission
	-- wins over the role's default, except for the owner
	CREATE OR REPLACE FUNCTION zadaci_private.can_do(role text, settings jsonb, perm text, fallback boolean)
	RETURNS boolean
	LANGUAGE sql
	IMMUTABLE
	SET search_path = pg_temp
	AS $fn$
		SELECT CASE
			WHEN role <> 'owner' AND jsonb_typeof(settings -> 'permOverrides' -> perm) = 'array'
				THEN (settings -> 'permOverrides' -> perm) ? role
			ELSE fallback
		END
	$fn$;
	REVOKE ALL ON FUNCTION zadaci_private.can_do(text, jsonb, text, boolean) FROM public, anon;
	GRANT EXECUTE ON FUNCTION zadaci_private.can_do(text, jsonb, text, boolean) TO authenticated;

	CREATE OR REPLACE FUNCTION zadaci_private.can_join(topic text, uid text)
	RETURNS boolean
	LANGUAGE sql
	STABLE
	SECURITY DEFINER
	SET search_path = public, pg_temp
	AS $fn$
		SELECT CASE
			WHEN can_join.uid IS NULL OR can_join.uid = '' THEN false
			WHEN can_join.topic LIKE 'user:%' THEN substr(can_join.topic, 6) = can_join.uid
			WHEN can_join.topic LIKE 'ws:%' THEN EXISTS (
				SELECT 1 FROM app_workspace_members m
				WHERE m.workspace_id = substr(can_join.topic, 4)
					AND m.user_id = can_join.uid
					AND m.deleted_at IS NULL
			)
			WHEN can_join.topic LIKE 'chat:%' THEN EXISTS (
				SELECT 1
				FROM app_chat_channel c
				JOIN app_workspace_members m
					ON m.workspace_id = c.workspace_id
					AND m.user_id = can_join.uid
					AND m.deleted_at IS NULL
				JOIN app_workspace w ON w.id = c.workspace_id
				WHERE c.id = substr(can_join.topic, 6)
					AND c.archived_at IS NULL
					AND CASE
						WHEN c.team_id IS NOT NULL THEN EXISTS (
							SELECT 1 FROM app_team_members tm
							JOIN app_team t ON t.id = tm.team_id AND t.deleted_at IS NULL
							WHERE tm.team_id = c.team_id
								AND tm.member_id = m.id
								AND tm.deleted_at IS NULL
						)
						WHEN c.follows_project THEN EXISTS (
							SELECT 1 FROM app_project p
							WHERE p.id = c.project_id
								AND p.deleted_at IS NULL
								AND (
									zadaci_private.can_do(m.role::text, w.settings, 'manageAllProjects',
										m.role::text IN ('owner', 'moderator'))
									OR p.lead_id = m.id
									OR (p.access = 'workspace' AND zadaci_private.can_do(m.role::text,
										w.settings, 'viewAllProjects', m.role::text <> 'guest'))
									OR EXISTS (
										SELECT 1 FROM app_project_members pm
										WHERE pm.project_id = p.id
											AND pm.member_id = m.id
											AND pm.deleted_at IS NULL
									)
								)
						)
						WHEN NOT c.private THEN true
						ELSE EXISTS (
							SELECT 1 FROM app_chat_member cm
							WHERE cm.channel_id = c.id AND cm.member_id = m.id
						)
					END
			)
			ELSE false
		END
	$fn$;
END $$;
