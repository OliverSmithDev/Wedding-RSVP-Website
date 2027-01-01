# Wedding RSVP Website
Wedding website EM/Louis

## RSVP collection and admin

Guest replies are sent to a Google Sheet through `google-apps-script.gs`. Guests do not need a Google or Claude account. The couple needs a Google account to create and own the response sheet.

1. Create a Google Sheet and open **Extensions > Apps Script**.
2. Replace the script editor contents with `google-apps-script.gs` and save.
3. In Apps Script, open **Project Settings > Script Properties** and add `ADMIN_PASSWORD` with a long, unique passphrase and `SPREADSHEET_ID` with the ID from your Sheet URL (`/spreadsheets/d/ID/edit`).
4. Choose **Deploy > New deployment > Web app**. Set **Execute as** to yourself and **Who has access** to **Anyone**, then deploy and approve the requested permissions.
5. Copy the deployed web app URL ending in `/exec` into `RSVP_ENDPOINT` in `index.html`.

The main invitation offers both RSVP types. Links to the separate RSVP pages are also available in the unlocked admin dashboard. For separate QR codes, use the published site URL with `?guest=day#rsvp` for Day guests and `?guest=evening#rsvp` for Evening guests. Both URLs use the same form, but each submission is tagged with its invitation type.

The form asks for each party member's full name and a contact email address. The party-size selector allows up to six guests and controls how many required name fields appear; this applies to accepted and declined replies. When a party accepts, each guest gets expandable dietary-needs and allergy menus below their name. Each menu allows multiple choices; selecting `None` clears the other choices, and `Other` requires details. After saving an RSVP, the script attempts to send a confirmation using MailApp from the account selected under **Execute as**. The account must have mail enabled and may be subject to Google's sending quota. The confirmation page reports whether the send was accepted by MailApp, not whether the email was delivered. If sending fails or the deployed script does not report its status, the RSVP remains saved and guests are asked not to submit again. Email addresses already saved on older responses remain visible in the admin portal.

The form suggests corrections for some common email-domain typos, including single-letter mistakes and swapped letters in common provider names, but guests can keep their original address. This does not verify that a domain or mailbox exists.

If a confirmation is missing, open **Apps Script > Executions**, select the relevant `doPost` execution and check its logs for `Confirmation email failed`. An execution may show **Completed** even if sending failed. Check the executing account's permissions and quota, and the recipient's spam folder. After changing Apps Script, deploy a new version and approve any newly requested permissions. Previously saved RSVPs are not emailed automatically.

The response sheet is private to its owner. The public web app accepts anonymous RSVP submissions; its admin read endpoint requires the `ADMIN_PASSWORD` property. Use a unique admin passphrase and do not share the spreadsheet itself. To change the Apps Script after deployment, update the existing deployment to a new version.

The admin portal stores Day and Evening invited totals separately in the `TOTAL_INVITED_DAY` and `TOTAL_INVITED_EVENING` script properties. Its charts split responses by invitation type and accepted/declined party size. Admins can remove a single response or clear all response rows; both actions require confirmation and preserve the header and invited totals. The Sheet includes a `Guest dietary needs` column containing one dietary value per attendee. After replacing `google-apps-script.gs`, deploy a new version of the existing web app deployment for these features to take effect.
