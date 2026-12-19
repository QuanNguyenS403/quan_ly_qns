import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const SHEETS_READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const DEFAULT_KEY_REL_PATH = path.join('secrets', 'google-service-account.json');
const DEFAULT_MULTI_DIR_NAME = 'google-service-accounts';

const tokenCache = new Map();

export function clearServiceAccountTokenCache() {
  tokenCache.clear();
}

export function resolveDefaultServiceAccountPath(cwd = process.cwd()) {
  const configured = (process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH || '').trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(cwd, configured);
  }
  return path.resolve(cwd, DEFAULT_KEY_REL_PATH);
}

export function resolveServiceAccountsDir(options = {}) {
  const baseKeyPath = options.keyPath || resolveDefaultServiceAccountPath(options.cwd || process.cwd());
  return options.accountsDir || path.join(path.dirname(baseKeyPath), DEFAULT_MULTI_DIR_NAME);
}

function sanitizeAccountFilename(clientEmail) {
  const safe = String(clientEmail || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_');
  return `${safe || 'service-account'}.json`;
}

export function parseServiceAccountJson(rawInput) {
  let obj = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      throw new Error('Nội dung JSON Service Account trống.');
    }
    let jsonText = trimmed;
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
      // Support base64-encoded JSON
      try {
        jsonText = Buffer.from(trimmed, 'base64').toString('utf8').trim();
      } catch {
        throw new Error('Định dạng JSON Service Account không hợp lệ.');
      }
    }
    try {
      obj = JSON.parse(jsonText);
    } catch {
      throw new Error('Không thể phân tích cú pháp JSON Service Account.');
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('Dữ liệu Service Account phải là một JSON object hợp lệ.');
  }
  if (obj.type && obj.type !== 'service_account') {
    throw new Error(`Loại credential không đúng (${obj.type}). Cần file JSON của Service Account (type = "service_account").`);
  }

  const clientEmail = String(obj.client_email || '').trim();
  const privateKey = String(obj.private_key || '').replace(/\\n/g, '\n').trim();
  if (!clientEmail || !clientEmail.includes('@')) {
    throw new Error('Thiếu trường client_email hợp lệ trong Service Account JSON.');
  }
  if (!privateKey || !privateKey.includes('BEGIN') || !privateKey.includes('PRIVATE KEY')) {
    throw new Error('Thiếu trường private_key hợp lệ trong Service Account JSON.');
  }

  // Validate RSA/PKCS8 private key can actually sign
  try {
    const signer = crypto.createSign('RSA-SHA256');
    signer.update('qns-health-check');
    signer.sign(privateKey);
  } catch {
    throw new Error('private_key trong Service Account JSON không hợp lệ hoặc bị hỏng.');
  }

  return {
    type: 'service_account',
    project_id: String(obj.project_id || '').trim(),
    private_key_id: String(obj.private_key_id || '').trim(),
    private_key: privateKey,
    client_email: clientEmail,
    client_id: String(obj.client_id || '').trim(),
    token_uri: String(obj.token_uri || DEFAULT_TOKEN_URI).trim() || DEFAULT_TOKEN_URI,
  };
}

export function parseServiceAccountEntries(rawInput) {
  if (Array.isArray(rawInput)) {
    if (rawInput.length === 0) {
      throw new Error('Danh sách Service Account trống.');
    }
    return rawInput.map((item) => parseServiceAccountJson(item));
  }
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      throw new Error('Nội dung JSON Service Account trống.');
    }
    let decoded = trimmed;
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
      try {
        decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
      } catch {
        // let parseServiceAccountJson report invalid JSON
      }
    }
    if (decoded.startsWith('[')) {
      let arr;
      try {
        arr = JSON.parse(decoded);
      } catch {
        throw new Error('Không thể phân tích cú pháp mảng JSON Service Account.');
      }
      if (!Array.isArray(arr) || arr.length === 0) {
        throw new Error('Mảng JSON Service Account trống hoặc không hợp lệ.');
      }
      return arr.map((item) => parseServiceAccountJson(item));
    }
  }
  return [parseServiceAccountJson(rawInput)];
}

export function loadAllServiceAccountCredentials(options = {}) {
  const cwd = options.cwd || process.cwd();
  const byEmail = new Map();

  const addCred = (cred, source, keyPath = null) => {
    const key = cred.client_email.toLowerCase();
    if (!byEmail.has(key)) {
      byEmail.set(key, { ...cred, source, keyPath });
    }
  };

  const envJson = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim();
  if (envJson) {
    try {
      for (const parsed of parseServiceAccountEntries(envJson)) {
        addCred(parsed, 'env_json', null);
      }
    } catch {
      // ignore invalid env json
    }
  }

  const envEmail = (process.env.GOOGLE_CLIENT_EMAIL || '').trim();
  const envKey = (process.env.GOOGLE_PRIVATE_KEY || '').trim();
  if (envEmail && envKey) {
    try {
      const parsed = parseServiceAccountJson({
        type: 'service_account',
        client_email: envEmail,
        private_key: envKey,
        project_id: process.env.GOOGLE_PROJECT_ID || '',
      });
      addCred(parsed, 'env_pair', null);
    } catch {
      // ignore invalid env pair
    }
  }

  const accountsDir = resolveServiceAccountsDir(options);
  if (accountsDir && fs.existsSync(accountsDir)) {
    const files = fs
      .readdirSync(accountsDir)
      .filter((f) => f.toLowerCase().endsWith('.json'))
      .sort();
    for (const file of files) {
      const fullPath = path.join(accountsDir, file);
      try {
        const raw = fs.readFileSync(fullPath, 'utf8');
        const parsed = parseServiceAccountJson(raw);
        addCred(parsed, 'file', fullPath);
      } catch {
        // skip unreadable or invalid files
      }
    }
  }

  const legacyPath = options.keyPath || resolveDefaultServiceAccountPath(cwd);
  if (legacyPath && fs.existsSync(legacyPath)) {
    try {
      const raw = fs.readFileSync(legacyPath, 'utf8');
      const parsed = parseServiceAccountJson(raw);
      addCred(parsed, 'file', legacyPath);
    } catch {
      // ignore invalid legacy file
    }
  }

  return [...byEmail.values()];
}

export function loadServiceAccountCredentials(options = {}) {
  return loadAllServiceAccountCredentials(options)[0] || null;
}

export function getServiceAccountStatus(options = {}) {
  const allCreds = loadAllServiceAccountCredentials(options);
  const resolvedPath = resolveDefaultServiceAccountPath(options.cwd || process.cwd());
  const accounts = allCreds.map((c) => ({
    clientEmail: c.client_email,
    projectId: c.project_id,
    privateKeyId: c.private_key_id,
    source: c.source,
    fileName: c.keyPath ? path.basename(c.keyPath) : null,
    removable: c.source === 'file',
  }));

  if (allCreds.length === 0) {
    return {
      configured: false,
      count: 0,
      source: null,
      clientEmail: '',
      projectId: '',
      privateKeyId: '',
      keyPath: resolvedPath,
      accounts: [],
    };
  }

  const primary = allCreds[0];
  return {
    configured: true,
    count: allCreds.length,
    source: primary.source,
    clientEmail: primary.client_email,
    projectId: primary.project_id,
    privateKeyId: primary.private_key_id,
    keyPath: primary.keyPath || resolvedPath,
    accounts,
  };
}

export function saveServiceAccountCredentialsFile(rawInput, options = {}) {
  const entries = parseServiceAccountEntries(rawInput);
  const legacyPath = options.keyPath || resolveDefaultServiceAccountPath(options.cwd || process.cwd());
  const accountsDir = resolveServiceAccountsDir(options);
  fs.mkdirSync(accountsDir, { recursive: true });

  // Check if legacy single file already belongs to one of the uploaded emails
  let legacyEmail = '';
  if (legacyPath && fs.existsSync(legacyPath)) {
    try {
      legacyEmail = parseServiceAccountJson(fs.readFileSync(legacyPath, 'utf8')).client_email.toLowerCase();
    } catch {
      legacyEmail = '';
    }
  }

  const savedEmails = [];
  for (const parsed of entries) {
    const emailLower = parsed.client_email.toLowerCase();
    const targetPath =
      legacyEmail && legacyEmail === emailLower
        ? legacyPath
        : path.join(accountsDir, sanitizeAccountFilename(parsed.client_email));

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, JSON.stringify(parsed, null, 2), { encoding: 'utf8', mode: 0o600 });
    savedEmails.push(parsed.client_email);
  }

  clearServiceAccountTokenCache();
  const status = getServiceAccountStatus(options);
  return {
    ...status,
    savedEmails,
    savedCount: savedEmails.length,
  };
}

export function deleteServiceAccountCredentialsFile(options = {}) {
  const cwd = options.cwd || process.cwd();
  const legacyPath = options.keyPath || resolveDefaultServiceAccountPath(cwd);
  const accountsDir = resolveServiceAccountsDir(options);
  const targetEmail = options.clientEmail ? String(options.clientEmail).trim().toLowerCase() : '';

  let removed = false;
  const removedEmails = [];

  if (legacyPath && fs.existsSync(legacyPath)) {
    let matchesLegacy = !targetEmail;
    let emailInLegacy = '';
    try {
      emailInLegacy = parseServiceAccountJson(fs.readFileSync(legacyPath, 'utf8')).client_email;
      if (targetEmail && emailInLegacy.toLowerCase() === targetEmail) {
        matchesLegacy = true;
      }
    } catch {
      matchesLegacy = !targetEmail;
    }
    if (matchesLegacy) {
      fs.unlinkSync(legacyPath);
      removed = true;
      if (emailInLegacy) removedEmails.push(emailInLegacy);
    }
  }

  if (accountsDir && fs.existsSync(accountsDir)) {
    for (const file of fs.readdirSync(accountsDir).filter((f) => f.toLowerCase().endsWith('.json'))) {
      const fullPath = path.join(accountsDir, file);
      let emailInFile = '';
      try {
        emailInFile = parseServiceAccountJson(fs.readFileSync(fullPath, 'utf8')).client_email;
      } catch {
        emailInFile = '';
      }
      const matches = !targetEmail || emailInFile.toLowerCase() === targetEmail || file === sanitizeAccountFilename(targetEmail);
      if (matches) {
        fs.unlinkSync(fullPath);
        removed = true;
        if (emailInFile) removedEmails.push(emailInFile);
      }
    }
  }

  clearServiceAccountTokenCache();
  return {
    removed,
    removedEmails,
    keyPath: legacyPath,
    status: getServiceAccountStatus(options),
  };
}

export function createServiceAccountJwtAssertion(
  creds,
  scope = SHEETS_READONLY_SCOPE,
  nowSeconds = Math.floor(Date.now() / 1000)
) {
  const header = { alg: 'RS256', typ: 'JWT' };
  if (creds.private_key_id) {
    header.kid = creds.private_key_id;
  }
  const payload = {
    iss: creds.client_email,
    scope,
    aud: creds.token_uri || DEFAULT_TOKEN_URI,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  };

  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = signer.sign(creds.private_key).toString('base64url');
  return `${signingInput}.${signature}`;
}

export async function getServiceAccountAccessToken(creds, options = {}) {
  const scope = options.scope || SHEETS_READONLY_SCOPE;
  const fetchFn = options.fetchFn || fetch;
  const forceRefresh = Boolean(options.forceRefresh);
  const cacheKey = `${creds.client_email}:${scope}`;

  const cached = tokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.accessToken;
  }

  const assertion = createServiceAccountJwtAssertion(creds, scope);
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetchFn(creds.token_uri || DEFAULT_TOKEN_URI, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'QNS-Dashboard-Sync/1.0',
    },
    body: body.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const detail = data.error_description || data.error || `HTTP ${res.status}`;
    const err = new Error(`Không thể lấy Access Token từ Google OAuth2: ${detail}`);
    err.status = res.status;
    throw err;
  }

  const expiresInSec = Number(data.expires_in) || 3600;
  tokenCache.set(cacheKey, {
    accessToken: data.access_token,
    expiresAt: Date.now() + expiresInSec * 1000,
  });
  return data.access_token;
}

async function fetchGoogleSheetsJson(url, creds, options = {}) {
  const fetchFn = options.fetchFn || fetch;
  let token = await getServiceAccountAccessToken(creds, { fetchFn });

  let res = await fetchFn(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'QNS-Dashboard-Sync/1.0',
    },
  });

  if (res.status === 401) {
    token = await getServiceAccountAccessToken(creds, { fetchFn, forceRefresh: true });
    res = await fetchFn(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'QNS-Dashboard-Sync/1.0',
      },
    });
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiMsg = json?.error?.message || `HTTP ${res.status}`;
    const err = new Error(apiMsg);
    err.status = res.status;
    err.apiError = json?.error || null;
    throw err;
  }
  return json;
}

function extractGoogleCellValue(cell) {
  if (!cell || typeof cell !== 'object') return null;
  const ev = cell.effectiveValue;
  if (ev) {
    if (ev.numberValue !== undefined) return ev.numberValue;
    if (ev.stringValue !== undefined) return ev.stringValue;
    if (ev.boolValue !== undefined) return String(ev.boolValue);
    if (ev.errorValue !== undefined) return cell.formattedValue ?? null;
  }
  if (cell.formattedValue !== undefined) return cell.formattedValue;
  return null;
}

export function gridDataToAoa(sheetObj) {
  const rowData = sheetObj?.data?.[0]?.rowData || [];
  const rawRows = rowData.map((r) => {
    const vals = r?.values || [];
    const mapped = vals.map(extractGoogleCellValue);
    let lastNonEmpty = -1;
    for (let i = mapped.length - 1; i >= 0; i--) {
      const v = mapped[i];
      if (v !== null && v !== undefined && String(v).trim() !== '') {
        lastNonEmpty = i;
        break;
      }
    }
    return lastNonEmpty >= 0 ? mapped.slice(0, lastNonEmpty + 1) : [];
  });

  while (rawRows.length > 0 && rawRows[rawRows.length - 1].length === 0) {
    rawRows.pop();
  }
  return rawRows;
}

export async function fetchSpreadsheetTabsWithServiceAccount(spreadsheetId, creds, options = {}) {
  const fields = encodeURIComponent(
    'properties.title,sheets(properties.title,data.rowData.values(effectiveValue,formattedValue))'
  );
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?includeGridData=true&fields=${fields}`;
  const json = await fetchGoogleSheetsJson(url, creds, options);

  const tabs = (json.sheets || []).map((s) => ({
    sheetName: s.properties?.title || 'Sheet',
    aoa: gridDataToAoa(s),
  }));

  return {
    title: json.properties?.title || spreadsheetId,
    tabs,
  };
}

export async function verifySheetAccessWithServiceAccount(spreadsheetId, creds, options = {}) {
  const fields = encodeURIComponent('spreadsheetId,properties.title,sheets.properties.title');
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=${fields}`;
  const json = await fetchGoogleSheetsJson(url, creds, options);
  return {
    spreadsheetId: json.spreadsheetId || spreadsheetId,
    title: json.properties?.title || '',
    tabNames: (json.sheets || []).map((s) => s.properties?.title).filter(Boolean),
  };
}
