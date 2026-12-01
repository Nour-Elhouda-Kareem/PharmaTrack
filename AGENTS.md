<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Stock, sales and purchase writes go only through the Postgres functions `complete_sale`, `create_purchase`, `receive_purchase`, `adjust_stock`; tables are read-only to the browser. Why: keeps FEFO, no-negative-stock and movement logging atomic.
- Pure rules (expiry status, FEFO preview, totals, validation) live in `src/lib/pharmacy.ts` with tests in `src/test/pharmacy.test.ts`; reads live in `src/lib/queries.ts` under the `["pharma", …]` key prefix. Why: one invalidation refreshes everything.
- Signed-in screens live under `src/routes/_authenticated/`; list filters and search text stay in URL search params.
- Roles (`manager`, `pharmacist`) are in `user_roles`; first sign-up becomes manager, others need a role from the Staff page.
