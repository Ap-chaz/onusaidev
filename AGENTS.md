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

## Onus AI architecture
- Keep this app frontend-only; external auth/data traffic lives exclusively in `src/services/api.ts` so a Node/Express service can be connected without rewriting screens.
- Keep the exact API DTOs in `src/types/api.ts`; fixed demo data lives in `src/mocks/` (`legalData.ts`, `corpus.ts`, `studyData.ts`). Mocks persist only to browser localStorage (`onus.` prefix, via `src/mocks/store.ts`); they are never server-owned state, and accounts/passwords are not persisted.
- Authenticate with the explicit external/mock adapter, not a provisioned identity provider; real access control must be enforced by the external service.
- Use `src/components` for shared screen UI and real file routes for each public/app path; the app parent renders Outlet only inside its mock/external auth gate.
- Keep the botanical landing styles separate from the parchment workspace in `src/styles.css`; use only semantic tokens and workspace font weights 400/500.
- Demo verification is illustrative, not live legal verification; unsupported topics must refuse and source summaries must not be presented as verbatim judgments.
- Size study controls and card grids using the `.app-main` inline-size container, not viewport width alone, because the desktop sidebar reduces usable space; short-height layouts must keep the send action reachable and avoid sticky composers covering answers.
