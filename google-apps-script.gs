const SHEET_NAME = 'RSVP Responses';
const HEADERS = ['Submitted at', 'Name', 'Email', 'Reply', 'Guests', 'Dietary needs', 'Note'];

function doPost(e) {
  try {
    const response = JSON.parse(e && e.postData && e.postData.contents || '{}');
    if (clean_(response.website, 200)) return json_(true);

    const name = clean_(response.name, 120);
    const email = clean_(response.email, 254);
    const attending = response.attending;
    const guests = Number(response.guests);
    const diet = clean_(response.diet, 120);
    const note = clean_(response.note, 1000);
    const validGuests = guests >= 1 && guests <= 4;

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !['yes', 'no'].includes(attending) || !Number.isInteger(guests) || !validGuests) {
      return json_(false);
    }

    const sheet = getSheet_();
    sheet.appendRow([
      new Date(),
      safeCell_(name),
      safeCell_(email),
      attending === 'yes' ? 'Accepted' : 'Declined',
      guests,
      safeCell_(diet),
      safeCell_(note)
    ]);
    return json_(true);
  } catch (error) {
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
    } else if ((params.action === 'responses' || params.action === 'setTotal') && adminPassword && params.nonce && params.proof) {
      const cache = CacheService.getScriptCache();
      const challengeKey = 'rsvp-admin-' + params.nonce;
      if (cache.get(challengeKey)) {
        cache.remove(challengeKey);
        const expected = hmacHex_(params.nonce, adminPassword);
        if (constantTimeEquals_(expected, params.proof)) {
          if (params.action === 'setTotal') {
            const total = Number(params.total);
            if (Number.isInteger(total) && total >= 1 && total <= 100000) {
              PropertiesService.getScriptProperties().setProperty('TOTAL_INVITED', String(total));
              result = { ok: true, totalInvited: total };
            }
          } else {
            const sheet = getSheet_();
            const lastRow = sheet.getLastRow();
            const values = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues() : [];
            result = {
              ok: true,
              totalInvited: Number(PropertiesService.getScriptProperties().getProperty('TOTAL_INVITED')) || 0,
              rows: values.map(row => ({
                at: row[0] instanceof Date ? row[0].toISOString() : String(row[0]),
                name: String(row[1]),
                email: String(row[2]),
                attending: row[3] === 'Accepted' ? 'yes' : 'no',
                guests: Number(row[4]) || 0,
                diet: String(row[5]),
                note: String(row[6])
              }))
            };
          }
        }
      }
    }
  } catch (error) {
    result = { ok: false };
  }

  return ContentService.createTextOutput(callback + '(' + JSON.stringify(result) + ');')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function getSheet_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);
  return sheet;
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

function json_(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok: ok }))
    .setMimeType(ContentService.MimeType.JSON);
}