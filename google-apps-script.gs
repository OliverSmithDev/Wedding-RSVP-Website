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

    if (!name || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || !['day', 'evening'].includes(guestType) ||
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
      return json_(true);
    } finally {
      lock.releaseLock();
    }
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