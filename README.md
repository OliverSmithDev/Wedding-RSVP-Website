# Wedding RSVP Website
Wedding website EM/Louis

## RSVP collection and admin

Guest replies are sent to a Google Sheet through `google-apps-script.gs`. Guests do not need a Google or Claude account. The couple needs a Google account to create and own the response sheet.

1. Create a Google Sheet and open **Extensions > Apps Script**.
2. Replace the script editor contents with `google-apps-script.gs` and save.
3. In Apps Script, open **Project Settings > Script Properties** and add `ADMIN_PASSWORD` with a long, unique passphrase and `SPREADSHEET_ID` with the ID from your Sheet URL (`/spreadsheets/d/ID/edit`).
4. Choose **Deploy > New deployment > Web app**. Set **Execute as** to yourself and **Who has access** to **Anyone**, then deploy and approve the requested permissions.
5. Copy the deployed web app URL ending in `/exec` into `RSVP_ENDPOINT` in `index.html`.

The main invitation offers both RSVP types. For separate QR codes, use the published site URL with `?guest=day#rsvp` for Day guests and `?guest=evening#rsvp` for Evening guests. Both URLs use the same form, but each submission is tagged with its invitation type.

The form asks for each party member's full name and does not request email addresses. The party-size selector controls how many required name fields appear; this applies to accepted and declined replies. When a party accepts, each guest gets expandable dietary-needs and allergy menus below their name. Each menu allows multiple choices; selecting `None` clears the other choices, and `Other` requires details. Email addresses already saved on older responses remain visible in the admin portal.

The response sheet is private to its owner. The public web app accepts anonymous RSVP submissions; its admin read endpoint requires the `ADMIN_PASSWORD` property. Use a unique admin passphrase and do not share the spreadsheet itself. To change the Apps Script after deployment, update the existing deployment to a new version.

The admin portal stores Day and Evening invited totals separately in the `TOTAL_INVITED_DAY` and `TOTAL_INVITED_EVENING` script properties. Its charts split responses by invitation type and accepted/declined party size. Admins can remove a single response or clear all response rows; both actions require confirmation and preserve the header and invited totals. The Sheet includes a `Guest dietary needs` column containing one dietary value per attendee. After replacing `google-apps-script.gs`, deploy a new version of the existing web app deployment for these features to take effect.
