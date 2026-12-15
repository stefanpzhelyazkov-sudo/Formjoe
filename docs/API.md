# FormJoe API and MCP

Every venue owner creates API keys in **API, MCP and embed**. Each key belongs to one venue.

## REST — `https://<project>.supabase.co/functions/v1/api/v1`
Header: `x-api-key: fj_live_…` (or `Authorization: Bearer fj_live_…`)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/catalog?lang=en\|bg` | — | spaces, setups, F&B, extras, rooms with prices |
| POST | `/spaces/search` | `{date, startTime, endTime, guests}` | best-fitting spaces, reasons, rent estimate |
| POST | `/quote` | Selection (below) | lines, VAT split, totals, rule issues |
| POST | `/inquiries` | `{firstName, lastName, email, company?, date?, startTime?, endTime?, guests?, brief?, locale?, sendEmail?}` | `{id, clientUrl}` |
| GET | `/inquiries/:id` | — | status and latest offer total |

Selection:
```json
{ "date": "2027-03-12", "startTime": "09:30", "endTime": "17:00", "guests": 25,
  "spaceId": "…", "setupStyleId": "…", "overtimeHours": 0,
  "items":  [{ "itemId": "…", "qty": 25 }],
  "menus":  [{ "menuId": "…", "qty": 25, "dishIds": ["…"] }],
  "extras": [{ "extraId": "…", "qty": 1, "optionId": "…" }],
  "rooms":  [{ "roomTypeId": "…", "occupancy": "single", "rooms": 3, "nights": 1, "breakfast": true }] }
```
Amounts in responses are in currency units (e.g. 12.5 = €12.50). The pricing engine is the
same one the client flow uses.

## MCP — `https://<project>.supabase.co/functions/v1/mcp`
Streamable HTTP (stateless), with the API key as the Bearer token. Tools: `get_venue_catalog`,
`search_spaces`, `quote_event`, `create_inquiry`, `get_inquiry_status`. Agents are told to
price only through `quote_event`.

## Embed
```html
<div id="formjoe"></div>
<script src="https://formjoe.com/embed.js" data-venue="kitchen59" async></script>
```
Optional attributes are `data-lang="bg"` and `data-target="element-id"`. Add the website's
origin under Settings → Allowed websites.
