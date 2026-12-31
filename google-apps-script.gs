const SHEET_NAME = 'RSVP Responses';
const HEADERS = ['Submitted at', 'Name', 'Email', 'Reply', 'Guests', 'Dietary needs', 'Note', 'Invitation type', 'Guest names', 'Guest dietary needs', 'Guest allergies'];

function doPost(e) {
  try {
    const response = JSON.parse(e && e.postData && e.postData.contents || '{}');
    if (clean_(response.website, 200)) return json_(true);

    const name = clean_(response.name, 120);
    const email = clean_(response.email, 254);
    const attending = response.attending;
    const guests = Number(response.guests);
    const guestType = response.guestType;
    const guestNames = Array.isArray(response.guestNames) ? response.guestNames.map(name => clean_(name, 120)) : [];
    const guestDiets = Array.isArray(response.guestDiets) ? response.guestDiets.map(diet => clean_(diet, 200)) : [];
    const guestAllergies = Array.isArray(response.guestAllergies) ? response.guestAllergies.map(allergy => clean_(allergy, 200)) : [];
    const diet = clean_(response.diet, 120);
    const note = clean_(response.note, 1000);
    const validGuests = guests >= 1 && guests <= 4;
    const validGuestDiets = attending === 'yes' ? guestDiets.length === guests : guestDiets.length === 0;
    const validGuestAllergies = attending === 'yes' ? guestAllergies.length === guests : guestAllergies.length === 0;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || !['day', 'evening'].includes(guestType) ||
      guestNames.length !== guests || guestNames.some(guestName => !guestName) ||
      !['yes', 'no'].includes(attending) || !Number.isInteger(guests) || !validGuests || !validGuestDiets || !validGuestAllergies) {
      return json_(false);
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = getSheet_();
      const duplicateNames = findAcceptedDuplicates_(sheet, guestNames);
      if (duplicateNames.length) return json_(false, { duplicateNames: duplicateNames });
      sheet.appendRow([
        new Date(),
        safeCell_(name),
        safeCell_(email),
        attending === 'yes' ? 'Accepted' : 'Declined',
        guests,
        safeCell_(diet),
        safeCell_(note),
        guestType,
        JSON.stringify(guestNames.map(safeCell_)),
        JSON.stringify(guestDiets.map(safeCell_)),
        JSON.stringify(guestAllergies.map(safeCell_))
      ]);
    } finally {
      lock.releaseLock();
    }
    const emailSent = sendConfirmationEmail_(email, name, attending, guests, guestNames, guestType);
    return json_(true, { emailSent: emailSent });
  } catch (error) {
    console.error('RSVP submission failed:', error);
    return json_(false);
  }
}

function doGet(e) {
  const params = e && e.parameter || {};
  const callback = params.callback || '';
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(callback)) {
    return ContentService.createTextOutput('Invalid callback');
  }

  let result = { ok: false };
  try {
    const adminPassword = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
    if (params.action === 'challenge') {
      const nonce = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
      CacheService.getScriptCache().put('rsvp-admin-' + nonce, '1', 120);
      result = { ok: true, nonce: nonce };
    } else if (['responses', 'setTotal', 'setTotals', 'removeResponse', 'clearResponses'].includes(params.action) && adminPassword && params.timestamp && params.nonce && params.proof) {
      const cache = CacheService.getScriptCache();
      const nonceKey = 'rsvp-admin-' + params.nonce;
      const timestamp = Number(params.timestamp);
      const freshRequest = Number.isInteger(timestamp) && Math.abs(Date.now() - timestamp) <= 120000;
      if (freshRequest && /^[A-Za-z0-9]+$/.test(params.nonce) && !cache.get(nonceKey)) {
        const expected = hmacHex_(adminProofMessage_(params), adminPassword);
        if (constantTimeEquals_(expected, params.proof)) {
          cache.put(nonceKey, '1', 120);
          if (params.action === 'setTotal') {
            const total = Number(params.total);
            if (Number.isInteger(total) && total >= 1 && total <= 100000) {
              PropertiesService.getScriptProperties().setProperty('TOTAL_INVITED', String(total));
              result = { ok: true, totalInvited: total };
            }
          } else if (params.action === 'setTotals') {
            const day = Number(params.day), evening = Number(params.evening);
            if (Number.isInteger(day) && day >= 0 && day <= 100000 &&
                Number.isInteger(evening) && evening >= 0 && evening <= 100000 && day + evening > 0) {
              const properties = PropertiesService.getScriptProperties();
              properties.setProperties({ TOTAL_INVITED_DAY: String(day), TOTAL_INVITED_EVENING: String(evening) });
              properties.deleteProperty('TOTAL_INVITED');
              result = { ok: true, totalInvitedDay: day, totalInvitedEvening: evening };
            }
          } else if (params.action === 'removeResponse') {
            const sheet = getSheet_();
            const rowNumber = Number(params.rowNumber);
            if (Number.isInteger(rowNumber) && rowNumber >= 2 && rowNumber <= sheet.getLastRow()) {
              sheet.deleteRow(rowNumber);
              result = { ok: true };
            }
          } else if (params.action === 'clearResponses') {
            const sheet = getSheet_();
            const lastRow = sheet.getLastRow();
            if (lastRow > 1) sheet.deleteRows(2, lastRow - 1);
            result = { ok: true };
          } else {
            const sheet = getSheet_();
            const lastRow = sheet.getLastRow();
            const values = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues() : [];
            result = {
              ok: true,
              totalInvitedDay: Number(PropertiesService.getScriptProperties().getProperty('TOTAL_INVITED_DAY')) || 0,
              totalInvitedEvening: Number(PropertiesService.getScriptProperties().getProperty('TOTAL_INVITED_EVENING')) || 0,
              totalInvitedLegacy: Number(PropertiesService.getScriptProperties().getProperty('TOTAL_INVITED')) || 0,
              rows: values.map((row, index) => ({
                rowNumber: index + 2,
                at: row[0] instanceof Date ? row[0].toISOString() : String(row[0]),
                name: String(row[1]),
                email: String(row[2]),
                attending: row[3] === 'Accepted' ? 'yes' : 'no',
                guests: Number(row[4]) || 0,
                diet: String(row[5]),
                note: String(row[6]),
                guestType: String(row[7] || ''),
                guestNames: parseGuestNames_(row[8], row[1]),
                guestDiets: parseGuestDiets_(row[9]),
                guestAllergies: parseGuestDiets_(row[10])
              }))
            };
          }
        }
      }
    }
  } catch (error) {
    console.error('Admin request failed:', error);
    result = { ok: false };
  }

  return ContentService.createTextOutput(callback + '(' + JSON.stringify(result) + ');')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function getSheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  const spreadsheet = spreadsheetId
    ? SpreadsheetApp.openById(spreadsheetId)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error('Set SPREADSHEET_ID in Apps Script project properties.');
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);
  else sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  return sheet;
}

function parseGuestNames_(value, fallbackName) {
  try {
    const names = JSON.parse(String(value || '[]'));
    return Array.isArray(names) ? names.map(String) : [String(fallbackName || '')];
  } catch (error) {
    return fallbackName ? [String(fallbackName)] : [];
  }
}

function findAcceptedDuplicates_(sheet, guestNames) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const acceptedNames = new Set();
  sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues().forEach(row => {
    if (row[3] !== 'Accepted') return;
    parseGuestNames_(row[8], row[1]).forEach(name => acceptedNames.add(normalizeGuestName_(name)));
  });
  const duplicates = [];
  const reported = new Set();
  guestNames.forEach(name => {
    const normalized = normalizeGuestName_(name);
    if (acceptedNames.has(normalized) && !reported.has(normalized)) {
      duplicates.push(name);
      reported.add(normalized);
    }
  });
  return duplicates;
}

function normalizeGuestName_(name) {
  return String(name || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Run this from the Apps Script editor to send a sample confirmation email to your own Google account.
function testConfirmationEmail() {
  console.log('Emails left today: ' + MailApp.getRemainingDailyQuota());
  const sent = sendConfirmationEmail_(Session.getEffectiveUser().getEmail(), 'Alex Sample', 'yes', 2, ['Alex Sample', 'Sam Sample'], 'day');
  if (!sent) throw new Error('Test email failed. See the log above.');
  console.log('Test email sent to your own Google account.');
}

function sendConfirmationEmail_(email, name, attending, guests, guestNames, guestType) {
  const accepted = attending === 'yes';
  const guestList = guestNames.join(', ');
  const subject = 'RSVP received - Emily and Louis';
  const body = accepted
    ? 'Dear ' + name + ',\n\nThank you! We have received your RSVP for ' + guests + ' guest' + (guests === 1 ? '' : 's') + ' (' + guestType + ' invitation).\n\n' +
      'We have recorded: ' + guestList + '.\n\nWe look forward to celebrating with you on 12 August 2027 at Marleybrook House.\n\nWith love,\nEmily and Louis'
    : 'Dear ' + name + ',\n\nThank you for letting us know. We have received your regretful response for ' + guests + ' guest' + (guests === 1 ? '' : 's') + ' (' + guestType + ' invitation).\n\n' +
      'You will be missed on 12 August 2027.\n\nWith love,\nEmily and Louis';
  try {
    MailApp.sendEmail({
      to: email,
      subject: subject,
      body: body,
      htmlBody: confirmationHtml_(name, accepted, guestNames, guestType),
      name: 'Emily and Louis'
    });
    return true;
  } catch (error) {
    console.error('Confirmation email failed:', error);
    return false;
  }
}

// Email apps ignore <style> blocks and CSS variables, so the layout uses tables and inline styles.
function confirmationHtml_(name, accepted, guestNames, guestType) {
  const serif = "font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif;";
  const sans = "font-family:Jost,'Helvetica Neue',Arial,sans-serif;";
  const photo = 'https://lemonadepictures.co.uk/wp-content/uploads/2024/04/best-kent-wedding-venue-marleybrook8-1024x682.jpg';
  const directions = 'https://www.google.com/maps/search/?api=1&query=Marleybrook+House%2C+Stourmouth+Road%2C+Canterbury%2C+Kent+CT3+1HP';

  const detailRow = (label, value) =>
    '<tr><td width="110" valign="top" style="' + sans + 'padding:12px 0;border-bottom:1px solid #DCE2D5;font-size:15px;line-height:1.6;font-weight:500;color:#145C43">' + label + '</td>' +
    '<td valign="top" style="' + sans + 'padding:12px 0;border-bottom:1px solid #DCE2D5;font-size:15px;line-height:1.6;color:#64766A">' + value + '</td></tr>';

  const timings = guestType === 'day'
    ? detailRow('By 12 noon', 'Guests arrive') + detailRow('12:45 pm', 'Ceremony on the lawn')
    : detailRow('5:30&ndash;6:00 pm', 'Evening guests arrive');

  const details = accepted
    ? '<p style="' + serif + 'margin:28px 0 4px;font-size:26px;color:#32836F">Your party</p>' +
      '<div style="' + sans + 'background:#E2EEDC;border-radius:8px;padding:14px 18px;font-size:16px;line-height:1.8;color:#293E32">' +
      guestNames.map(escapeHtml_).join('<br>') + '</div>' +
      '<p style="' + serif + 'margin:28px 0 4px;font-size:26px;color:#145C43">The details</p>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
      detailRow('Date', 'Thursday, 12 August 2027') +
      timings +
      detailRow('Midnight', 'Carriages') +
      detailRow('Venue', 'Marleybrook House<br>Stourmouth Road, Canterbury<br>Kent CT3 1HP') +
      '</table>' +
      '<p style="margin:28px 0 0;text-align:center"><a href="' + directions + '" style="' + sans + 'display:inline-block;background:#F0BF4F;color:#294438;text-decoration:none;font-size:16px;font-weight:500;padding:14px 34px;border-radius:999px">Get directions</a></p>'
    : '';

  return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"></head>' +
    '<body style="margin:0;padding:0;background:#FFF9EF">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FFF9EF"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="max-width:560px;border:1px solid #DCE2D5">' +
    '<tr><td><img src="' + photo + '" width="560" alt="Marleybrook House" style="display:block;width:100%;height:auto;border:0"></td></tr>' +
    '<tr><td align="center" style="padding:28px 24px 0">' +
    '<div style="' + serif + 'font-style:italic;font-size:52px;line-height:1;color:#263E32">Emily</div>' +
    '<div style="' + serif + 'font-size:24px;line-height:1.4;color:#145C43">and</div>' +
    '<div style="' + serif + 'font-style:italic;font-size:52px;line-height:1;color:#263E32">Louis</div>' +
    '<div style="' + sans + 'margin-top:14px;font-size:16px;color:#64766A">12 August 2027 &middot; Marleybrook House</div>' +
    '<div style="width:60px;height:3px;background:#F0BF4F;margin:22px auto 0;font-size:0">&nbsp;</div>' +
    '</td></tr>' +
    '<tr><td style="padding:24px 24px 32px">' +
    '<p style="' + serif + 'margin:0 0 12px;text-align:center;font-style:italic;font-size:32px;color:#145C43">' + (accepted ? 'We can&rsquo;t wait to see you' : 'You will be missed') + '</p>' +
    '<p style="' + sans + 'margin:0;text-align:center;font-size:16px;line-height:1.7;color:#293E32">Dear ' + escapeHtml_(name) + ',<br>' +
    (accepted ? 'Thank you! We have received your RSVP.' : 'Thank you for letting us know. We have received your response.') + '</p>' +
    details +
    '</td></tr>' +
    '<tr><td align="center" bgcolor="#145C43" style="padding:22px;' + serif + 'font-style:italic;font-size:24px;color:#FFF9EF">With love,<br>Emily and Louis</td></tr>' +
    '</table></td></tr></table></body></html>';
}

function escapeHtml_(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function clean_(value, maxLength) {
  return String(value == null ? '' : value).trim().slice(0, maxLength);
}

function safeCell_(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function hmacHex_(nonce, password) {
  return Utilities.computeHmacSha256Signature(nonce, password)
    .map(byte => (byte + 256).toString(16).slice(-2))
    .join('');
}

function constantTimeEquals_(expected, actual) {
  if (expected.length !== actual.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= expected.charCodeAt(index) ^ actual.charCodeAt(index);
  }
  return difference === 0;
}

function json_(ok, details) {
  return ContentService.createTextOutput(JSON.stringify(Object.assign({ ok: ok }, details || {})))
    .setMimeType(ContentService.MimeType.JSON);
}

function parseGuestDiets_(value) {
  try {
    const diets = JSON.parse(String(value || '[]'));
    return Array.isArray(diets) ? diets.map(String) : [];
  } catch (error) {
    return [];
  }
}

function adminProofMessage_(params) {
  const signedKeys = ['action', 'day', 'evening', 'rowNumber', 'total']
    .filter(key => Object.prototype.hasOwnProperty.call(params, key))
    .sort();
  const signedPayload = signedKeys.map(key => key + '=' + params[key]).join('&');
  return params.timestamp + '|' + params.nonce + '|' + signedPayload;
}