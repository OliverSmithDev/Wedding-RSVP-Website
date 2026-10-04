# Wedding RSVP Website
Wedding website EM/Louis

## RSVP collection and admin

Guest replies are sent to a Google Sheet through `google-apps-script.gs`. Guests do not need a Google or Claude account. The couple needs a Google account to create and own the response sheet.

1. Create a Google Sheet and open **Extensions > Apps Script**.
2. Replace the script editor contents with `google-apps-script.gs` and save.
3. In Apps Script, open **Project Settings > Script Properties** and add `ADMIN_PASSWORD` with a long, unique passphrase.
4. Choose **Deploy > New deployment > Web app**. Set **Execute as** to yourself and **Who has access** to **Anyone**, then deploy and approve the requested permissions.
5. Copy the deployed web app URL ending in `/exec` into `RSVP_ENDPOINT` in `index.html`.

The response sheet is private to its owner. The public web app accepts anonymous RSVP submissions; its admin read endpoint requires the `ADMIN_PASSWORD` property. Use a unique admin passphrase and do not share the spreadsheet itself. To change the Apps Script after deployment, update the existing deployment to a new version.

The admin portal's **Total guests invited** setting is stored in the `TOTAL_INVITED` script property. Each RSVP records the party size for both accepted and declined replies, so the reply chart and response rate count the people represented by each form. After replacing `google-apps-script.gs`, deploy a new version of the existing web app deployment for this setting and the party-size update to take effect.
