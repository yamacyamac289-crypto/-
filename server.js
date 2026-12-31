import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import * as XLSX from 'xlsx';

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_VERCEL = Boolean(process.env.VERCEL);
const BUNDLED_DATA_DIR = path.resolve(__dirname, 'data');
const SEED_DB_PATH = path.join(BUNDLED_DATA_DIR, 'platform-db.json');
const DATA_DIR = IS_VERCEL ? path.join('/tmp', 'miraj-data') : BUNDLED_DATA_DIR;
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const PUBLIC_DIR = path.resolve(__dirname, 'public');
const DB_PATH = path.join(DATA_DIR, 'platform-db.json');

const ALLOWED_UPLOAD_TYPES = {
  'application/pdf': { ext: '.pdf', kind: 'pdf' },
  'image/png': { ext: '.png', kind: 'image' },
  'image/jpeg': { ext: '.jpg', kind: 'image' },
  'image/webp': { ext: '.webp', kind: 'image' },
  'image/gif': { ext: '.gif', kind: 'image' },
  'video/mp4': { ext: '.mp4', kind: 'video' },
  'video/webm': { ext: '.webm', kind: 'video' },
  'audio/mpeg': { ext: '.mp3', kind: 'file' },
  'audio/wav': { ext: '.wav', kind: 'file' },
};

function hashPassword(password, salt) {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { hash: derived, salt: usedSalt };
}

function verifyPassword(password, hash, salt) {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function normalizeEmail(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().slice(0, 160);
}

function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function normalizeCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\u061C\uFEFF]/g, '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim()
    .replace(/\s+/g, '-')
    .toUpperCase()
    .slice(0, 48);
}

function createDefaultRolePasscodes() {
  const monitorPass = process.env.MONITOR_PASSCODE || '123';
  const editorPass = process.env.EDITOR_PASSCODE || '1234';
  const adminPass = process.env.ADMIN_PASSCODE || '12345';
  return {
    monitor: hashPassword(monitorPass),
    editor: hashPassword(editorPass),
    admin: hashPassword(adminPass),
  };
}

function normalizePasscodeDigits(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\u061C\uFEFF]/g, '')
    .trim()
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function verifyRolePasscode(passcode) {
  const trimmed = normalizePasscodeDigits(passcode);
  if (!trimmed) return null;

  // Allow explicit environment variable overrides to take precedence
  const envMap = [
    ['admin', process.env.ADMIN_PASSCODE],
    ['editor', process.env.EDITOR_PASSCODE],
    ['monitor', process.env.MONITOR_PASSCODE],
  ];
  for (const [role, envVal] of envMap) {
    if (envVal && envVal.length > 0) {
      const a = Buffer.from(trimmed, 'utf8');
      const b = Buffer.from(envVal, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return role;
      }
    }
  }

  const codes = db.rolePasscodes || {};
  for (const role of ['admin', 'editor', 'monitor']) {
    const entry = codes[role];
    if (entry?.hash && entry?.salt && verifyPassword(trimmed, entry.hash, entry.salt)) {
      return role;
    }
  }
  return null;
}

function stripBidi(raw) {
  return String(raw ?? '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\u061C\uFEFF]/g, '')
    .trim();
}

function toAsciiDigits(raw) {
  return stripBidi(raw)
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function normalizeHeaderKey(raw) {
  return toAsciiDigits(raw)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[_\-./\\:()\[\]{}#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractEmailFromCell(raw) {
  let str = stripBidi(raw).replace(/^mailto:/i, '').trim();
  if (!str) return '';
  // Extract email inside angle brackets like "Sara Hani <sara@gmail.com>" or embedded in text
  const match = str.match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/);
  if (!match) return '';
  const candidate = normalizeEmail(match[0]);
  return isValidEmail(candidate) ? candidate : '';
}

function extractCodeFromCell(raw) {
  let str = toAsciiDigits(raw);
  if (!str) return '';
  // Strip accidental Excel float suffix like "1212.0"
  if (/^\d+\.0+$/.test(str)) str = str.replace(/\.0+$/, '');
  const code = normalizeCode(str);
  return code;
}

function looksLikeCodeValue(raw) {
  const str = toAsciiDigits(raw);
  if (!str || str.includes('@')) return false;
  if (/^\d+\.0+$/.test(str)) return true;
  // Exclude long mobile phone numbers only during blind guessing unless header says code
  if (/^(\+?\d{11,15})$/.test(str.replace(/[\s\-()]/g, ''))) return false;
  // Short-to-medium alphanumeric / numeric / hyphen / underscore codes (e.g. 12, 1212, STU-1001, A-25)
  if (/^[A-Za-z0-9][A-Za-z0-9\-_]{0,39}$/.test(str)) {
    // Pure short English word like "male", "active", "yes", "no", "pass", "ok" shouldn't beat real codes
    if (/^(yes|no|true|false|ok|male|female|active|pending|done|pass|fail|student|admin|test|note|notes|group|class)$/i.test(str)) {
      return false;
    }
    return true;
  }
  return false;
}

function looksLikeNameValue(raw) {
  const str = stripBidi(raw);
  if (!str || str.length < 2 || str.length > 100) return false;
  if (str.includes('@') || /^https?:\/\//i.test(str)) return false;
  // Reject pure numbers or code-like tokens
  const ascii = toAsciiDigits(str);
  if (/^[0-9\s\-_./+()]+$/.test(ascii)) return false;
  if (/^[A-Za-z0-9\-_]+$/.test(ascii) && /\d/.test(ascii)) return false;
  // Must contain Arabic or Latin letters
  if (!/[\u0600-\u06FFa-zA-Z]/.test(str)) return false;
  if (/^(yes|no|true|false|ok|male|female|active|pending|done|pass|fail|ذكر|انثى|أنثى|نشط|مفعل|مفعل|نعم|لا|ناجح|راسب|طالب|طالبة|ممتاز|جيد)$/i.test(str)) {
    return false;
  }
  return true;
}

function scoreHeaderRole(rawHeader) {
  const h = normalizeHeaderKey(rawHeader);
  if (!h) return { email: 0, code: 0, name: 0, password: 0 };

  const scores = { email: 0, code: 0, name: 0, password: 0 };

  // Email keywords
  const exactEmail = ['email', 'e mail', 'mail', 'gmail', 'correo', 'ايميل', 'الايميل', 'اميل', 'ميل', 'بريد', 'البريد', 'البريد الالكتروني', 'بريد الكتروني', 'بريد الطالب', 'ايميل الطالب', 'جيميل'];
  const partialEmail = ['email', 'mail', 'gmail', 'correo', 'ايميل', 'اميل', 'بريد', 'جيميل', 'الكتروني', 'إلكتروني'];
  if (exactEmail.includes(h)) scores.email += 100;
  else if (partialEmail.some((k) => h.includes(k))) scores.email += 65;

  // Code keywords
  const exactCode = ['code', 'access code', 'accesscode', 'student code', 'studentcode', 'user id', 'userid', 'student id', 'studentid', 'id', 'codigo', 'roll', 'roll no', 'كود', 'الكود', 'كود الطالب', 'كود الدخول', 'كود المتعلم', 'الرمز', 'رمز', 'رمز الدخول', 'رقم الطالب', 'رقم القيد', 'الرقم الجامعي', 'رقم تعريفي', 'معرف', 'المعرف', 'الرقم', 'رقم'];
  const partialCode = ['code', 'codigo', 'roll', 'uid', 'كود', 'رمز', 'معرف', 'قيد', 'اكواد', 'أكواد', 'id', 'رقم'];
  const ignoreAsCode = ['تليفون', 'هاتف', 'موبايل', 'جوال', 'واتس', 'phone', 'mobile', 'tel', 'whatsapp', 'مسلسل', 'م', 'no'];
  if (ignoreAsCode.some((k) => h === k || (k.length > 2 && h.includes(k)))) {
    scores.code -= 40;
  } else if (exactCode.includes(h)) {
    scores.code += 100;
  } else if (partialCode.some((k) => h.includes(k))) {
    scores.code += 60;
  }

  // Name keywords
  const exactName = ['name', 'full name', 'fullname', 'student name', 'studentname', 'nombre', 'الاسم', 'اسم', 'اسم الطالب', 'الاسم الكامل', 'الاسم بالكامل', 'الاسم رباعي', 'الاسم ثلاثي', 'اسم المتعلم', 'الاسم الثنائي', 'اسم العضو', 'اسم المشارك', 'اسم الشخص'];
  const partialName = ['name', 'nombre', 'اسم', 'الاسم', 'رباعي', 'ثلاثي', 'متعلم', 'طالب', 'مشارك'];
  const notName = ['ايميل', 'بريد', 'email', 'mail', 'كود', 'code', 'id', 'مستخدم', 'username', 'ملف', 'file'];
  if (exactName.includes(h)) {
    scores.name += 100;
  } else if (partialName.some((k) => h.includes(k)) && !notName.some((k) => h.includes(k))) {
    scores.name += 60;
  }

  // Password keywords
  const exactPass = ['password', 'pass', 'pwd', 'passcode', 'clave', 'باسورد', 'الباسورد', 'كلمه السر', 'كلمة السر', 'كلمه المرور', 'كلمة المرور', 'الرقم السري', 'رقم سري'];
  const partialPass = ['password', 'passcode', 'pwd', 'باسورد', 'السر', 'المرور', 'سري', 'clave'];
  if (exactPass.includes(h)) scores.password += 100;
  else if (partialPass.some((k) => h.includes(k))) scores.password += 65;

  return scores;
}

function parseSingleMatrix(matrix, sheetLabel) {
  const cleanMatrix = (Array.isArray(matrix) ? matrix : [])
    .map((r) => (Array.isArray(r) ? r.map((c) => stripBidi(c)) : []))
    .filter((r) => r.some((c) => c !== ''));

  if (cleanMatrix.length === 0) {
    return { rows: [], skipped: [], detectedColumns: null };
  }

  // Determine maximum column count across rows
  let colCount = 0;
  for (const r of cleanMatrix) {
    if (r.length > colCount) colCount = r.length;
  }

  // 1. Find header row within first 10 non-empty rows (if any!)
  let headerRowIdx = -1;
  let bestHeaderScore = 0;
  const searchLimit = Math.min(10, cleanMatrix.length);
  for (let ri = 0; ri < searchLimit; ri += 1) {
    const row = cleanMatrix[ri];
    // Skip rows that already look like student data containing an email address
    const emailCellsInRow = row.filter((c) => Boolean(extractEmailFromCell(c))).length;
    if (emailCellsInRow > 0) continue;

    let rowScore = 0;
    let matchedRoles = 0;
    for (let ci = 0; ci < row.length; ci += 1) {
      const s = scoreHeaderRole(row[ci]);
      const best = Math.max(s.email, s.code, s.name, s.password);
      if (best >= 60) {
        rowScore += best;
        matchedRoles += 1;
      }
    }
    if (matchedRoles >= 2 && rowScore > bestHeaderScore) {
      bestHeaderScore = rowScore;
      headerRowIdx = ri;
    }
  }

  const headerRow = headerRowIdx >= 0 ? cleanMatrix[headerRowIdx] : [];
  const dataStartIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  const dataRows = cleanMatrix.slice(dataStartIdx);

  if (dataRows.length === 0) {
    return { rows: [], skipped: [{ row: 1, reason: 'الشيت يحتوي على عناوين فقط دون صفوف بيانات.' }], detectedColumns: null };
  }

  // 2. Score every column using BOTH header name AND actual cell contents!
  const colProfiles = Array.from({ length: colCount }, (_, ci) => {
    const header = headerRowIdx >= 0 ? headerRow[ci] || '' : '';
    const hScore = scoreHeaderRole(header);
    const values = dataRows.map((r) => r[ci] || '').filter(Boolean);
    const total = Math.max(1, values.length);

    let emailHits = 0;
    let codeHits = 0;
    let nameHits = 0;
    let multiWordNameHits = 0;
    let serialCounterHits = 0;
    let numericValues = [];

    values.forEach((v, idx) => {
      if (extractEmailFromCell(v)) emailHits += 1;
      if (looksLikeCodeValue(v)) codeHits += 1;
      if (looksLikeNameValue(v)) {
        nameHits += 1;
        if (v.split(/\s+/).length >= 2) multiWordNameHits += 1;
      }
      const ascii = toAsciiDigits(v).replace(/\.0+$/, '');
      if (/^\d+$/.test(ascii)) {
        const num = Number(ascii);
        numericValues.push(num);
        if (num === idx + 1) serialCounterHits += 1;
      }
    });

    const emailRatio = emailHits / total;
    const codeRatio = codeHits / total;
    const nameRatio = nameHits / total;
    const uniqueCount = new Set(values.map((v) => v.toLowerCase())).size;
    const uniquenessRatio = uniqueCount / total;
    const isLikelySerialIndex =
      values.length >= 2 &&
      serialCounterHits === values.length &&
      numericValues.every((n, i) => i === 0 || n === numericValues[i - 1] + 1) &&
      hScore.code < 90;

    return {
      ci,
      header,
      emailScore: hScore.email + emailRatio * 120,
      codeScore:
        hScore.code +
        codeRatio * 80 +
        uniquenessRatio * 20 -
        emailRatio * 150 -
        (multiWordNameHits / total) * 60 -
        (isLikelySerialIndex ? 50 : 0),
      nameScore:
        hScore.name +
        nameRatio * 80 +
        (multiWordNameHits / total) * 35 -
        emailRatio * 150 -
        (hScore.code >= 60 ? 60 : 0),
      passwordScore: hScore.password,
      emailHits,
      codeHits,
      nameHits,
    };
  });

  const pickBestCol = (scoreKey, used, minScore) => {
    let best = null;
    for (const p of colProfiles) {
      if (used.has(p.ci)) continue;
      if (p[scoreKey] < minScore) continue;
      if (!best || p[scoreKey] > best[scoreKey]) best = p;
    }
    return best ? best.ci : -1;
  };

  const used = new Set();
  const emailCol = pickBestCol('emailScore', used, 40);
  if (emailCol >= 0) used.add(emailCol);
  const passwordCol = pickBestCol('passwordScore', used, 60);
  if (passwordCol >= 0) used.add(passwordCol);
  const codeCol = pickBestCol('codeScore', used, 35);
  if (codeCol >= 0) used.add(codeCol);
  const nameCol = pickBestCol('nameScore', used, 35);
  if (nameCol >= 0) used.add(nameCol);

  const rows = [];
  const skipped = [];

  dataRows.forEach((rawRow, offset) => {
    const rowNum = dataStartIdx + offset + 1;
    const nonEmpty = rawRow.filter(Boolean);
    if (nonEmpty.length === 0) return;

    // Skip repeated header rows inside the middle of a merged sheet
    const looksLikeRepeatedHeader =
      nonEmpty.every((cell) => !extractEmailFromCell(cell)) &&
      nonEmpty.filter((cell) => {
        const s = scoreHeaderRole(cell);
        return Math.max(s.email, s.code, s.name, s.password) >= 70;
      }).length >= 2;
    if (looksLikeRepeatedHeader) return;

    let email = emailCol >= 0 ? extractEmailFromCell(rawRow[emailCol]) : '';
    let code =
      codeCol >= 0 && (headerRowIdx >= 0 || looksLikeCodeValue(rawRow[codeCol]))
        ? extractCodeFromCell(rawRow[codeCol])
        : '';
    let name =
      nameCol >= 0 && looksLikeNameValue(rawRow[nameCol])
        ? sanitizeText(stripBidi(rawRow[nameCol]), 120)
        : '';
    const password = passwordCol >= 0 ? toAsciiDigits(rawRow[passwordCol]).slice(0, 120) : '';

    // Smart per-row fallback: inspect every cell in the row regardless of column order
    const usedCellIdx = new Set();
    if (email && emailCol >= 0) usedCellIdx.add(emailCol);
    if (code && codeCol >= 0) usedCellIdx.add(codeCol);
    if (name && nameCol >= 0) usedCellIdx.add(nameCol);
    if (passwordCol >= 0) usedCellIdx.add(passwordCol);

    if (!email) {
      for (let i = 0; i < rawRow.length; i += 1) {
        const found = extractEmailFromCell(rawRow[i]);
        if (found) {
          email = found;
          usedCellIdx.add(i);
          break;
        }
      }
    }
    if (!code) {
      for (let i = 0; i < rawRow.length; i += 1) {
        if (usedCellIdx.has(i)) continue;
        if (looksLikeCodeValue(rawRow[i])) {
          code = extractCodeFromCell(rawRow[i]);
          usedCellIdx.add(i);
          break;
        }
      }
    }
    if (!name || extractEmailFromCell(name)) {
      name = '';
      // Prefer multi-word human name cell first
      for (let i = 0; i < rawRow.length; i += 1) {
        if (usedCellIdx.has(i)) continue;
        const val = rawRow[i];
        if (looksLikeNameValue(val) && val.split(/\s+/).length >= 2) {
          name = sanitizeText(stripBidi(val), 120);
          usedCellIdx.add(i);
          break;
        }
      }
      if (!name) {
        for (let i = 0; i < rawRow.length; i += 1) {
          if (usedCellIdx.has(i)) continue;
          if (looksLikeNameValue(rawRow[i])) {
            name = sanitizeText(stripBidi(rawRow[i]), 120);
            usedCellIdx.add(i);
            break;
          }
        }
      }
    }

    if (!code && !email) {
      skipped.push({ row: rowNum, reason: 'لم يتم العثور على كود أو بريد إلكتروني في الصف.' });
      return;
    }
    if (!code) {
      skipped.push({ row: rowNum, reason: `البريد (${email}) بدون كود طالب.` });
      return;
    }
    if (!email || !isValidEmail(email)) {
      skipped.push({ row: rowNum, reason: `الكود (${code}) لا يحتوي على بريد إلكتروني صالح.` });
      return;
    }

    rows.push({
      code,
      email,
      name: name || email.split('@')[0],
      password: password.length >= 3 ? password : '',
      sourceSheet: sanitizeText(sheetLabel, 100) || 'Excel Sheet',
    });
  });

  const colLabel = (ci) => {
    if (ci < 0) return null;
    return headerRow[ci] || `عمود ${ci + 1}`;
  };

  return {
    rows,
    skipped,
    detectedColumns: {
      sheetName: sheetLabel,
      headerRowNumber: headerRowIdx >= 0 ? headerRowIdx + 1 : null,
      codeColumn: colLabel(codeCol),
      emailColumn: colLabel(emailCol),
      nameColumn: colLabel(nameCol),
      passwordColumn: colLabel(passwordCol),
    },
  };
}

function parseApprovedSpreadsheetRows(buffer, fallbackName = 'Excel Sheet') {
  const workbook = XLSX.read(buffer, { type: 'buffer', codepage: 65001 });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    return {
      rows: [],
      skipped: [{ row: 1, reason: 'الملف لا يحتوي على أي ورقة عمل.' }],
      detectedColumns: null,
    };
  }

  let bestResult = null;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
    const parsed = parseSingleMatrix(matrix, workbook.SheetNames.length > 1 ? `${fallbackName} (${sheetName})` : fallbackName);
    if (!bestResult || parsed.rows.length > bestResult.rows.length) {
      bestResult = parsed;
    }
  }

  return (
    bestResult || {
      rows: [],
      skipped: [{ row: 1, reason: 'تعذّر قراءة بيانات الشيت.' }],
      detectedColumns: null,
    }
  );
}

function safeUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function createDefaultBranding() {
  return {
    logoUrl: '',
    heroImageUrl: '/src/assets/images/hero_academy_learning_1798577945214.jpg',
    authTitle: { ar: '', en: '', es: '' },
    authSubtitle: { ar: '', en: '', es: '' },
    nonProfitNote: { ar: '', en: '', es: '' },
    roadmapHeading: { ar: '', en: '', es: '' },
    roadmapSub: { ar: '', en: '', es: '' },
    footerNote: { ar: '', en: '', es: '' },
    primaryColor: '#0f766e',
    lightBgColor: '#f8fafc',
    darkBgColor: '#020617',
  };
}

function sanitizeHexColor(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function sanitizeBrandingLocalized(raw, maxLen = 400) {
  const obj = typeof raw === 'object' && raw !== null ? raw : {};
  return {
    ar: sanitizeText(obj.ar, maxLen),
    en: sanitizeText(obj.en, maxLen),
    es: sanitizeText(obj.es, maxLen),
  };
}

function mergeBranding(existing, incoming) {
  const defaults = createDefaultBranding();
  const base = existing && typeof existing === 'object' ? { ...defaults, ...existing } : defaults;
  if (!incoming || typeof incoming !== 'object') return base;
  const next = { ...base };
  if (incoming.logoUrl !== undefined) {
    next.logoUrl = incoming.logoUrl ? safeUrl(incoming.logoUrl) : '';
  }
  if (incoming.heroImageUrl !== undefined) {
    next.heroImageUrl = incoming.heroImageUrl
      ? safeUrl(incoming.heroImageUrl) || defaults.heroImageUrl
      : defaults.heroImageUrl;
  }
  for (const key of ['authTitle', 'authSubtitle', 'nonProfitNote', 'roadmapHeading', 'roadmapSub', 'footerNote']) {
    if (incoming[key] !== undefined) {
      next[key] = sanitizeBrandingLocalized(incoming[key], key === 'authSubtitle' || key === 'roadmapSub' ? 600 : 220);
    }
  }
  if (incoming.primaryColor !== undefined) {
    next.primaryColor = sanitizeHexColor(incoming.primaryColor, base.primaryColor || defaults.primaryColor);
  }
  if (incoming.lightBgColor !== undefined) {
    next.lightBgColor = sanitizeHexColor(incoming.lightBgColor, base.lightBgColor || defaults.lightBgColor);
  }
  if (incoming.darkBgColor !== undefined) {
    next.darkBgColor = sanitizeHexColor(incoming.darkBgColor, base.darkBgColor || defaults.darkBgColor);
  }
  return next;
}

// Convert YouTube, Google Drive, and Vimeo URLs into browser-embeddable player URLs
function normalizeVideoUrl(rawUrl) {
  const urlStr = safeUrl(rawUrl);
  if (!urlStr) return { videoType: 'direct', videoUrl: '' };

  if (urlStr.startsWith('/')) {
    return { videoType: 'direct', videoUrl: urlStr };
  }

  try {
    const u = new URL(urlStr);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();

    // YouTube watch, shorts, live, or youtu.be links
    if (host === 'youtu.be') {
      const id = u.pathname.replace('/', '').split('/')[0];
      if (id) {
        return {
          videoType: 'embed',
          videoUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1`,
        };
      }
    }
    if (host.includes('youtube.com')) {
      if (u.pathname.startsWith('/embed/')) {
        return { videoType: 'embed', videoUrl: urlStr };
      }
      const v = u.searchParams.get('v');
      if (v) {
        return {
          videoType: 'embed',
          videoUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}?rel=0&modestbranding=1`,
        };
      }
      const shortsMatch = u.pathname.match(/^\/(shorts|live)\/([^/?#]+)/);
      if (shortsMatch) {
        return {
          videoType: 'embed',
          videoUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(shortsMatch[2])}?rel=0&modestbranding=1`,
        };
      }
    }

    // Google Drive file links
    if (host === 'drive.google.com') {
      const fileMatch = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch ? fileMatch[1] : u.searchParams.get('id');
      if (id) {
        return {
          videoType: 'embed',
          videoUrl: `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`,
        };
      }
    }

    // Vimeo links
    if (host === 'vimeo.com') {
      const vimeoMatch = u.pathname.match(/\/(\d+)/);
      if (vimeoMatch) {
        return {
          videoType: 'embed',
          videoUrl: `https://player.vimeo.com/video/${encodeURIComponent(vimeoMatch[1])}`,
        };
      }
    }

    // Direct video file extension check
    if (/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(u.pathname)) {
      return { videoType: 'direct', videoUrl: urlStr };
    }
  } catch {
    // Fallback below
  }

  return { videoType: 'embed', videoUrl: urlStr };
}

function sanitizeText(raw, maxLen = 500) {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function sanitizeLocalized(raw, fallback = '') {
  const obj = typeof raw === 'object' && raw !== null ? raw : {};
  const ar = sanitizeText(obj.ar, 1200) || fallback;
  const en = sanitizeText(obj.en, 1200) || ar;
  const es = sanitizeText(obj.es, 1200) || en;
  return { ar, en, es };
}

function sanitizeAttachments(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList.slice(0, 20).map((item, idx) => {
    const obj = typeof item === 'object' && item !== null ? item : {};
    const type = ['pdf', 'image', 'file'].includes(obj.type) ? obj.type : 'file';
    const url = safeUrl(obj.url);
    return {
      id: sanitizeText(obj.id, 60) || `att-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
      name: sanitizeText(obj.name, 160) || `مرفق ${idx + 1}`,
      type,
      url,
      sizeBytes: Math.max(0, Number(obj.sizeBytes) || 0),
      uploadedAt: sanitizeText(obj.uploadedAt, 64) || new Date().toISOString(),
    };
  }).filter((a) => Boolean(a.url));
}

function formatDayLabel(iso) {
  try {
    return new Intl.DateTimeFormat('ar-EG', { weekday: 'long' }).format(new Date(iso));
  } catch {
    return new Date(iso).toDateString();
  }
}

function generateId(prefix) {
  return `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
}

function generateAccessCode(role) {
  const prefix = role === 'admin' ? 'ADM' : role === 'editor' ? 'EDT' : role === 'monitor' ? 'MON' : 'STU';
  return `${prefix}-${crypto.randomInt(1000, 9999)}`;
}

function createInitialDb() {
  const studentPass = hashPassword('student123');
  const student2Pass = hashPassword('sara123');
  const monitorPass = hashPassword('monitor123');
  const editorPass = hashPassword('editor123');
  const adminPass = hashPassword('admin123');

  const earlier1 = new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString();
  const earlier2 = new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString();
  const earlier3 = new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString();

  return {
    users: [
      {
        id: 'usr-admin',
        name: 'أحمد المنصور (المدير)',
        email: 'admin@miraj.edu',
        accessCode: 'ADM-9001',
        passwordHash: adminPass.hash,
        passwordSalt: adminPass.salt,
        role: 'admin',
        active: true,
        createdAt: earlier1,
        lastLoginAt: null,
      },
      {
        id: 'usr-editor',
        name: 'ندى الشريف (محررة المحتوى)',
        email: 'editor@miraj.edu',
        accessCode: 'EDT-3001',
        passwordHash: editorPass.hash,
        passwordSalt: editorPass.salt,
        role: 'editor',
        active: true,
        createdAt: earlier1,
        lastLoginAt: null,
      },
      {
        id: 'usr-monitor',
        name: 'كريم عبدالله (مراقب الطلاب)',
        email: 'monitor@miraj.edu',
        accessCode: 'MON-2001',
        passwordHash: monitorPass.hash,
        passwordSalt: monitorPass.salt,
        role: 'monitor',
        active: true,
        createdAt: earlier1,
        lastLoginAt: null,
      },
      {
        id: 'usr-student-1',
        name: 'يوسف حسن',
        email: 'student@miraj.edu',
        accessCode: 'STU-1001',
        passwordHash: studentPass.hash,
        passwordSalt: studentPass.salt,
        role: 'student',
        active: true,
        createdAt: earlier1,
        lastLoginAt: earlier3,
      },
      {
        id: 'usr-student-2',
        name: 'سارة محمد',
        email: 'sara@miraj.edu',
        accessCode: 'STU-1002',
        passwordHash: student2Pass.hash,
        passwordSalt: student2Pass.salt,
        role: 'student',
        active: true,
        createdAt: earlier1,
        lastLoginAt: earlier2,
      },
    ],
    categories: [
      {
        id: 'cat-foundations',
        order: 1,
        title: { ar: 'المسار التأسيسي', en: 'Foundations Track', es: 'Ruta de Fundamentos' },
        description: {
          ar: 'مدخل منظم لبناء الفهم الأساسي ومهارات التعلّم الذاتي خطوة بخطوة.',
          en: 'A structured introduction to core concepts and self-paced study habits.',
          es: 'Una introducción estructurada a los conceptos básicos y hábitos de estudio.',
        },
        imageUrl: '/src/assets/images/track_foundations_1798577945595.jpg',
        hidden: false,
      },
      {
        id: 'cat-practical',
        order: 2,
        title: { ar: 'المسار التطبيقي', en: 'Applied Practice Track', es: 'Ruta Práctica Aplicada' },
        description: {
          ar: 'تطبيق عملي للمفاهيم عبر أمثلة واقعية وتدريبات موجهة بعد كل درس.',
          en: 'Hands-on exercises and practical demonstrations after every lecture.',
          es: 'Ejercicios prácticos y demostraciones reales después de cada lección.',
        },
        imageUrl: '/src/assets/images/track_practical_1798577946535.jpg',
        hidden: false,
      },
      {
        id: 'cat-mastery',
        order: 3,
        title: { ar: 'مسار الإتقان والتقييم', en: 'Mastery & Assessment Track', es: 'Ruta de Dominio y Evaluación' },
        description: {
          ar: 'مراجعة شاملة واختبارات تقييمية متقدمة لقياس مدى استيعابك للمحتوى.',
          en: 'Comprehensive reviews and final evaluations to confirm your mastery.',
          es: 'Revisiones completas y evaluaciones finales para confirmar tu dominio.',
        },
        imageUrl: '/src/assets/images/track_mastery_1798577947535.jpg',
        hidden: false,
      },
    ],
    lessons: [
      {
        id: 'les-1',
        categoryId: 'cat-foundations',
        order: 1,
        lectureNumber: 1,
        title: {
          ar: 'الدرس الأول: مدخل إلى التعلّم المنظم وأهداف المنصة',
          en: 'Lesson 1: Introduction to Structured Learning',
          es: 'Lección 1: Introducción al Aprendizaje Estructurado',
        },
        description: {
          ar: 'تعرّف على طريقة عمل المسار المتتابع وكيفية استغلال الفيديو والملفات المرفقة والاختبار القصير لتثبيت المعلومة دون تشتت.',
          en: 'Learn how the sequential roadmap works and how pairing focused video, PDFs, and short quizzes strengthens retention.',
          es: 'Aprende cómo funciona la ruta secuencial y cómo combinar video, archivos y cuestionarios.',
        },
        durationSeconds: 45,
        videoType: 'direct',
        videoUrl: '/videos/lesson-1.mp4',
        downloadable: true,
        watchThresholdPercent: 70,
        hidden: false,
        attachments: [
          {
            id: 'att-seed-1',
            name: 'ملخص مرئي للدرس الأول (صورة توضيحية)',
            type: 'image',
            url: '/src/assets/images/hero_academy_learning_1798577945214.jpg',
            sizeBytes: 185000,
            uploadedAt: earlier1,
          },
        ],
        quizTitle: {
          ar: 'اختبار الدرس الأول: مبادئ التعلّم المنظم',
          en: 'Lesson 1 Quiz: Learning Principles',
          es: 'Cuestionario 1: Principios de Aprendizaje',
        },
        quizType: 'internal',
        googleFormUrl: '',
        passScorePercent: 60,
        questions: [
          {
            id: 'q-1-1',
            type: 'mcq',
            prompt: {
              ar: 'ما الهدف الرئيسي من فتح الدروس بشكل متتابع بعد كل اختبار؟',
              en: 'What is the main purpose of unlocking lessons sequentially after each quiz?',
              es: '¿Cuál es el objetivo principal de desbloquear las lecciones secuencialmente?',
            },
            options: [
              { ar: 'ضمان فهم الدرس الحالي قبل الانتقال للدرس التالي', en: 'Ensure mastery of the current lesson before moving on', es: 'Asegurar el dominio de la lección actual antes de avanzar' },
              { ar: 'تعقيد تجربة الاستخدام فقط', en: 'Make navigation harder', es: 'Complicar la navegación' },
              { ar: 'إخفاء مدة الفيديو عن المتعلم', en: 'Hide video duration from learners', es: 'Ocultar la duración del video' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'التتابع يبني المعرفة بشكل تراكمي ويضمن عدم فوات الأساسيات.',
              en: 'Sequential mastery builds cumulative knowledge without missing foundations.',
              es: 'El dominio secuencial construye conocimiento sólido paso a paso.',
            },
          },
          {
            id: 'q-1-2',
            type: 'tf',
            prompt: {
              ar: 'يمكنك إغلاق المنصة ثم العودة لاحقاً وسيبقى الفيديو محفوظاً عند آخر دقيقة توقفت عندها.',
              en: 'You can close the platform and return later; the video resumes where you paused.',
              es: 'Puedes cerrar la plataforma y volver más tarde; el video continuará donde lo dejaste.',
            },
            options: [
              { ar: 'صحيح', en: 'True', es: 'Verdadero' },
              { ar: 'خطأ', en: 'False', es: 'Falso' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'تحفظ المنصة موضع التشغيل محلياً في متصفحك لتوفير الوقت والإنترنت.',
              en: 'The platform saves playback position locally in your browser.',
              es: 'La plataforma guarda la posición de reproducción en tu navegador.',
            },
          },
          {
            id: 'q-1-3',
            type: 'mcq',
            prompt: {
              ar: 'أي من الخيارات التالية متاح داخل مشغّل الفيديو؟',
              en: 'Which of the following controls is available in the video player?',
              es: '¿Cuál de estos controles está disponible en el reproductor?',
            },
            options: [
              { ar: 'التقديم والتأخير، التحكم في السرعة، والتنزيل على الجهاز', en: 'Seek forward/back, speed control, and download', es: 'Adelantar/retroceder, velocidad y descarga' },
              { ar: 'تشغيل إجباري بدون إيقاف مؤقت', en: 'Forced playback without pause', es: 'Reproducción forzada sin pausa' },
              { ar: 'سرعة واحدة فقط طوال الدرس', en: 'Single fixed playback speed', es: 'Una sola velocidad fija' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'يتيح لك المشغّل التحكم الكامل في الوتيرة المناسبة لاستيعابك.',
              en: 'You have full control over playback speed, seeking, and downloads.',
              es: 'Tienes control total sobre la velocidad, avance y descarga.',
            },
          },
        ],
      },
      {
        id: 'les-2',
        categoryId: 'cat-foundations',
        order: 2,
        lectureNumber: 2,
        title: {
          ar: 'الدرس الثاني: مهارات التلخيص وتدوين الملاحظات الذكية',
          en: 'Lesson 2: Smart Note-Taking and Summarization',
          es: 'Lección 2: Toma de Apuntes y Resumen Inteligente',
        },
        description: {
          ar: 'استراتيجيات عملية لتحويل المحاضرة المرئية إلى خريطة مفاهيم واضحة يسهل مراجعتها قبل الاختبار.',
          en: 'Practical techniques to turn video lectures into concise visual summaries for fast review.',
          es: 'Técnicas prácticas para convertir las clases en resúmenes claros y fáciles de repasar.',
        },
        durationSeconds: 45,
        videoType: 'direct',
        videoUrl: '/videos/lesson-2.mp4',
        downloadable: true,
        watchThresholdPercent: 70,
        hidden: false,
        attachments: [
          {
            id: 'att-seed-2',
            name: 'مخطط المسار التأسيسي (صورة)',
            type: 'image',
            url: '/src/assets/images/track_foundations_1798577945595.jpg',
            sizeBytes: 145000,
            uploadedAt: earlier1,
          },
        ],
        quizTitle: {
          ar: 'اختبار الدرس الثاني: تدوين الملاحظات',
          en: 'Lesson 2 Quiz: Note-Taking',
          es: 'Cuestionario 2: Toma de Apuntes',
        },
        quizType: 'internal',
        googleFormUrl: '',
        passScorePercent: 60,
        questions: [
          {
            id: 'q-2-1',
            type: 'mcq',
            prompt: {
              ar: 'ما أفضل وقت لمراجعة ملاحظاتك السريعة؟',
              en: 'When is the best time to review your concise notes?',
              es: '¿Cuál es el mejor momento para repasar tus apuntes?',
            },
            options: [
              { ar: 'مباشرة بعد انتهاء الفيديو وقبل بدء الاختبار', en: 'Right after finishing the video and before the quiz', es: 'Justo después del video y antes del cuestionario' },
              { ar: 'بعد مرور عام كامل', en: 'After a full year', es: 'Después de un año completo' },
              { ar: 'لا حاجة للمراجعة مطلقاً', en: 'Review is never needed', es: 'Nunca es necesario repasar' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'المراجعة الفورية ترفع معدل الاستبقاء في الذاكرة طويلة المدى.',
              en: 'Immediate review reinforces long-term memory retention.',
              es: 'El repaso inmediato fortalece la retención a largo plazo.',
            },
          },
          {
            id: 'q-2-2',
            type: 'tf',
            prompt: {
              ar: 'كتابة كل كلمة يقولها المحاضر حرفياً أفضل من تلخيص الأفكار الرئيسية بأسلوبك.',
              en: 'Transcribing every word verbatim is better than summarizing key ideas in your own words.',
              es: 'Copiar cada palabra literalmente es mejor que resumir las ideas principales.',
            },
            options: [
              { ar: 'صحيح', en: 'True', es: 'Verdadero' },
              { ar: 'خطأ', en: 'False', es: 'Falso' },
            ],
            correctIndex: 1,
            explanation: {
              ar: 'التلخيص بأسلوبك الشخصي يحفّز الفهم العميق ويوفر وقت المراجعة.',
              en: 'Summarizing in your own words builds deeper comprehension.',
              es: 'Resumir con tus propias palabras mejora la comprensión.',
            },
          },
        ],
      },
      {
        id: 'les-3',
        categoryId: 'cat-practical',
        order: 3,
        lectureNumber: 3,
        title: {
          ar: 'الدرس الثالث: إدارة الوقت والتركيز أثناء الدراسة عن بُعد',
          en: 'Lesson 3: Time Management & Remote Focus',
          es: 'Lección 3: Gestión del Tiempo y Concentración',
        },
        description: {
          ar: 'كيف تصمم جلسات دراسة قصيرة ومنتجة وتقيس زمن إنجازك للاختبارات والتطبيقات.',
          en: 'How to structure productive study sprints and track completion timing across sessions.',
          es: 'Cómo estructurar sesiones productivas de estudio y medir tu tiempo de práctica.',
        },
        durationSeconds: 45,
        videoType: 'direct',
        videoUrl: '/videos/lesson-3.mp4',
        downloadable: true,
        watchThresholdPercent: 70,
        hidden: false,
        attachments: [],
        quizTitle: {
          ar: 'اختبار الدرس الثالث: إدارة الوقت',
          en: 'Lesson 3 Quiz: Time Management',
          es: 'Cuestionario 3: Gestión del Tiempo',
        },
        quizType: 'internal',
        googleFormUrl: '',
        passScorePercent: 60,
        questions: [
          {
            id: 'q-3-1',
            type: 'mcq',
            prompt: {
              ar: 'ما هي الميزة الأساسية لتقسيم الدراسة إلى جلسات تركيز قصيرة (مثل 25 دقيقة)؟',
              en: 'What is the main benefit of short focused study blocks (e.g., 25 minutes)?',
              es: '¿Cuál es el principal beneficio de los bloques cortos de estudio?',
            },
            options: [
              { ar: 'تقليل الإرهاق الذهني ورفع جودة التركيز', en: 'Reduce fatigue and improve concentration', es: 'Reducir el cansancio y mejorar el enfoque' },
              { ar: 'إضاعة المزيد من الوقت', en: 'Waste more time', es: 'Perder más tiempo' },
              { ar: 'منع المتعلم من فهم الأسئلة', en: 'Prevent understanding questions', es: 'Impedir entender las preguntas' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'الفترات المركزة تليها استراحة قصيرة تحافظ على نشاط الذهن.',
              en: 'Focused intervals followed by short breaks sustain cognitive energy.',
              es: 'Los intervalos enfocados seguidos de pausas mantienen la energía mental.',
            },
          },
          {
            id: 'q-3-2',
            type: 'tf',
            prompt: {
              ar: 'تتيح المنصة تعديل حجم الخط والوضع الداكن لراحة العين أثناء الدراسة الليلية.',
              en: 'The platform allows adjusting font size and dark mode for comfortable night reading.',
              es: 'La plataforma permite ajustar el tamaño de fuente y el modo oscuro.',
            },
            options: [
              { ar: 'صحيح', en: 'True', es: 'Verdadero' },
              { ar: 'خطأ', en: 'False', es: 'Falso' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'من صفحة التحكم الشخصية يمكنك تخصيص الخط والوضع الداكن واللغة واتجاه النص.',
              en: 'You can customize font size, dark mode, language, and direction in Profile settings.',
              es: 'Puedes personalizar fuente, tema oscuro, idioma y dirección en tu perfil.',
            },
          },
        ],
      },
      {
        id: 'les-4',
        categoryId: 'cat-practical',
        order: 4,
        lectureNumber: 4,
        title: {
          ar: 'الدرس الرابع: التفكير التحليلي وحل المشكلات خطوة بخطوة',
          en: 'Lesson 4: Analytical Thinking & Problem Solving',
          es: 'Lección 4: Pensamiento Analítico y Resolución',
        },
        description: {
          ar: 'تقسيم التحديات المعقدة إلى أجزاء صغيرة قابلة للفهم والاختبار والتطبيق العملي.',
          en: 'Breaking down complex challenges into manageable, testable steps.',
          es: 'Dividir desafíos complejos en pasos manejables y verificables.',
        },
        durationSeconds: 45,
        videoType: 'direct',
        videoUrl: '/videos/lesson-4.mp4',
        downloadable: true,
        watchThresholdPercent: 70,
        hidden: false,
        attachments: [],
        quizTitle: {
          ar: 'اختبار الدرس الرابع: التفكير التحليلي',
          en: 'Lesson 4 Quiz: Analytical Thinking',
          es: 'Cuestionario 4: Pensamiento Analítico',
        },
        quizType: 'internal',
        googleFormUrl: '',
        passScorePercent: 60,
        questions: [
          {
            id: 'q-4-1',
            type: 'mcq',
            prompt: {
              ar: 'ما الخطوة الأولى عند مواجهة مشكلة تعليمية مركبة؟',
              en: 'What is the first step when facing a complex learning problem?',
              es: '¿Cuál es el primer paso ante un problema complejo?',
            },
            options: [
              { ar: 'فهم المطلوب وتقسيم المشكلة إلى أجزاء صغيرة', en: 'Understand the goal and break it into smaller parts', es: 'Entender el objetivo y dividirlo en partes' },
              { ar: 'الانتقال مباشرة للتخمين العشوائي', en: 'Jump straight to random guessing', es: 'Adivinar al azar' },
              { ar: 'تجاهل المعطيات المتاحة', en: 'Ignore given information', es: 'Ignorar la información disponible' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'تفكيك المشكلة يجعل الحل أوضح وأسرع وأكثر دقة.',
              en: 'Decomposition makes solutions clearer, faster, and more accurate.',
              es: 'Descomponer el problema hace la solución más clara y precisa.',
            },
          },
          {
            id: 'q-4-2',
            type: 'mcq',
            prompt: {
              ar: 'كيف تستفيد من عرض شرح الإجابة بعد تسليم الاختبار؟',
              en: 'How do answer explanations after quiz submission help?',
              es: '¿Cómo ayudan las explicaciones tras enviar el cuestionario?',
            },
            options: [
              { ar: 'تصحيح المفاهيم الخاطئة وتثبيت الفهم الصحيح', en: 'Correct misconceptions and reinforce right reasoning', es: 'Corregir errores y reforzar el razonamiento' },
              { ar: 'ليس لها أي فائدة تعليمية', en: 'They have no learning value', es: 'No aportan valor educativo' },
              { ar: 'تحذف تقدمك السابق', en: 'They erase prior progress', es: 'Borran el progreso previo' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'التغذية الراجعة الفورية جزء أساسي من التعلّم النشط.',
              en: 'Immediate feedback is central to active learning.',
              es: 'La retroalimentación inmediata es clave en el aprendizaje activo.',
            },
          },
        ],
      },
      {
        id: 'les-5',
        categoryId: 'cat-mastery',
        order: 5,
        lectureNumber: 5,
        title: {
          ar: 'الدرس الخامس: المراجعة التكاملية وربط المفاهيم',
          en: 'Lesson 5: Integrative Review & Synthesis',
          es: 'Lección 5: Revisión Integral y Síntesis',
        },
        description: {
          ar: 'تجميع ما تعلمته في المسارين التأسيسي والتطبيقي لبناء صورة متكاملة قبل التقييم النهائي.',
          en: 'Connect everything from the foundations and applied tracks ahead of the final assessment.',
          es: 'Conecta todo lo aprendido antes de la evaluación final.',
        },
        durationSeconds: 45,
        videoType: 'direct',
        videoUrl: '/videos/lesson-5.mp4',
        downloadable: true,
        watchThresholdPercent: 70,
        hidden: false,
        attachments: [],
        quizTitle: {
          ar: 'اختبار الدرس الخامس: المراجعة التكاملية',
          en: 'Lesson 5 Quiz: Integrative Review',
          es: 'Cuestionario 5: Revisión Integral',
        },
        quizType: 'internal',
        googleFormUrl: '',
        passScorePercent: 60,
        questions: [
          {
            id: 'q-5-1',
            type: 'tf',
            prompt: {
              ar: 'ربط المفاهيم الجديدة بما سبق تعلمه يساعد على تذكرها لفترة أطول.',
              en: 'Connecting new concepts to prior knowledge strengthens long-term recall.',
              es: 'Conectar conceptos nuevos con conocimientos previos mejora la memoria.',
            },
            options: [
              { ar: 'صحيح', en: 'True', es: 'Verdadero' },
              { ar: 'خطأ', en: 'False', es: 'Falso' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'بناء شبكة علاقات بين المفاهيم هو جوهر التعلّم العميق.',
              en: 'Building mental connections between ideas is the core of deep learning.',
              es: 'Construir conexiones mentales es la base del aprendizaje profundo.',
            },
          },
          {
            id: 'q-5-2',
            type: 'mcq',
            prompt: {
              ar: 'ما هي البيانات التي يتم توثيقها للطالب عند إتمام الاختبار؟',
              en: 'What data is recorded when a student completes a quiz?',
              es: '¿Qué datos se registran cuando un estudiante completa un cuestionario?',
            },
            options: [
              { ar: 'التاريخ والوقت، حالة الاجتياز، الدرجة، وزمن الحل', en: 'Date/time, pass status, score, and duration spent', es: 'Fecha/hora, estado, puntuación y tiempo empleado' },
              { ar: 'اسم المتصفح فقط', en: 'Browser name only', es: 'Solo el nombre del navegador' },
              { ar: 'لا يتم حفظ أي بيانات', en: 'Nothing is saved', es: 'No se guarda ningún dato' },
            ],
            correctIndex: 0,
            explanation: {
              ar: 'يمكن للمشرف متابعة هذه السجلات ومزامنتها أو تصديرها إلى Google Sheets.',
              en: 'Monitors can review these records and export or sync them to Google Sheets.',
              es: 'Los monitores pueden revisar estos registros y exportarlos a Google Sheets.',
            },
          },
        ],
      },
      {
        id: 'les-6',
        categoryId: 'cat-mastery',
        order: 6,
        lectureNumber: 6,
        title: {
          ar: 'الدرس السادس: المشروع الختامي واستمارة التقييم (Google Form)',
          en: 'Lesson 6: Capstone & Google Form Evaluation',
          es: 'Lección 6: Evaluación Final en Google Form',
        },
        description: {
          ar: 'مثال عملي على درس مرتبط باختبار خارجي عبر نماذج جوجل (Google Forms)، ويمكن للمحرر تعديل الرابط وإرفاق ملفات PDF أو صور من استوديو المحتوى.',
          en: 'A practical example linking a lesson to a Google Form quiz; editors can paste any real Form URL and attach PDFs or images.',
          es: 'Un ejemplo práctico vinculado a Google Forms; los editores pueden añadir el enlace real y adjuntar PDF o imágenes.',
        },
        durationSeconds: 45,
        videoType: 'direct',
        videoUrl: '/videos/lesson-6.mp4',
        downloadable: true,
        watchThresholdPercent: 70,
        hidden: false,
        attachments: [],
        quizTitle: {
          ar: 'استمارة التقييم النهائي (Google Form)',
          en: 'Final Evaluation Form (Google Form)',
          es: 'Formulario de Evaluación Final (Google Form)',
        },
        quizType: 'google_form',
        googleFormUrl: '',
        passScorePercent: 100,
        questions: [],
      },
    ],
    videoProgress: [
      {
        userId: 'usr-student-1',
        lessonId: 'les-1',
        maxSeconds: 45,
        lastSeconds: 45,
        durationSeconds: 45,
        percent: 100,
        completed: true,
        firstWatchedAt: earlier2,
        lastWatchedAt: earlier2,
      },
      {
        userId: 'usr-student-1',
        lessonId: 'les-2',
        maxSeconds: 22,
        lastSeconds: 22,
        durationSeconds: 45,
        percent: 49,
        completed: false,
        firstWatchedAt: earlier3,
        lastWatchedAt: earlier3,
      },
      {
        userId: 'usr-student-2',
        lessonId: 'les-1',
        maxSeconds: 45,
        lastSeconds: 45,
        durationSeconds: 45,
        percent: 100,
        completed: true,
        firstWatchedAt: earlier2,
        lastWatchedAt: earlier2,
      },
    ],
    quizAttempts: [
      {
        id: 'qa-seed-1',
        userId: 'usr-student-1',
        lessonId: 'les-1',
        quizType: 'internal',
        quizTitle: 'اختبار الدرس الأول: مبادئ التعلّم المنظم',
        scorePercent: 100,
        correctCount: 3,
        totalQuestions: 3,
        passed: true,
        startedAt: new Date(new Date(earlier2).getTime() + 1000 * 60 * 5).toISOString(),
        submittedAt: new Date(new Date(earlier2).getTime() + 1000 * 60 * 7 + 1000 * 24).toISOString(),
        durationSeconds: 144,
        answers: [0, 0, 0],
      },
      {
        id: 'qa-seed-2',
        userId: 'usr-student-2',
        lessonId: 'les-1',
        quizType: 'internal',
        quizTitle: 'اختبار الدرس الأول: مبادئ التعلّم المنظم',
        scorePercent: 67,
        correctCount: 2,
        totalQuestions: 3,
        passed: true,
        startedAt: new Date(new Date(earlier2).getTime() + 1000 * 60 * 12).toISOString(),
        submittedAt: new Date(new Date(earlier2).getTime() + 1000 * 60 * 16 + 1000 * 5).toISOString(),
        durationSeconds: 245,
        answers: [0, 0, 1],
      },
    ],
    activityLogs: [
      {
        id: 'log-seed-1',
        userId: 'usr-student-1',
        userName: 'يوسف حسن',
        userEmail: 'student@miraj.edu',
        accessCode: 'STU-1001',
        eventType: 'video_completed',
        lessonId: 'les-1',
        lessonTitle: 'الدرس الأول: مدخل إلى التعلّم المنظم وأهداف المنصة',
        quizTitle: null,
        scorePercent: null,
        durationSeconds: 45,
        timestamp: earlier2,
        dayLabel: formatDayLabel(earlier2),
        syncedToSheet: false,
      },
      {
        id: 'log-seed-2',
        userId: 'usr-student-1',
        userName: 'يوسف حسن',
        userEmail: 'student@miraj.edu',
        accessCode: 'STU-1001',
        eventType: 'quiz_passed',
        lessonId: 'les-1',
        lessonTitle: 'الدرس الأول: مدخل إلى التعلّم المنظم وأهداف المنصة',
        quizTitle: 'اختبار الدرس الأول: مبادئ التعلّم المنظم',
        scorePercent: 100,
        durationSeconds: 144,
        timestamp: new Date(new Date(earlier2).getTime() + 1000 * 60 * 7 + 1000 * 24).toISOString(),
        dayLabel: formatDayLabel(earlier2),
        syncedToSheet: false,
      },
      {
        id: 'log-seed-3',
        userId: 'usr-student-2',
        userName: 'سارة محمد',
        userEmail: 'sara@miraj.edu',
        accessCode: 'STU-1002',
        eventType: 'quiz_passed',
        lessonId: 'les-1',
        lessonTitle: 'الدرس الأول: مدخل إلى التعلّم المنظم وأهداف المنصة',
        quizTitle: 'اختبار الدرس الأول: مبادئ التعلّم المنظم',
        scorePercent: 67,
        durationSeconds: 245,
        timestamp: new Date(new Date(earlier2).getTime() + 1000 * 60 * 16 + 1000 * 5).toISOString(),
        dayLabel: formatDayLabel(earlier2),
        syncedToSheet: false,
      },
      {
        id: 'log-seed-4',
        userId: 'usr-student-1',
        userName: 'يوسف حسن',
        userEmail: 'student@miraj.edu',
        accessCode: 'STU-1001',
        eventType: 'video_started',
        lessonId: 'les-2',
        lessonTitle: 'الدرس الثاني: مهارات التلخيص وتدوين الملاحظات الذكية',
        quizTitle: null,
        scorePercent: null,
        durationSeconds: 22,
        timestamp: earlier3,
        dayLabel: formatDayLabel(earlier3),
        syncedToSheet: false,
      },
    ],
    sheetsConfig: {
      webhookUrl: '',
      spreadsheetUrl: '',
      autoSync: true,
      lastSyncAt: null,
      lastSyncStatus: 'idle',
      lastSyncMessage: '',
    },
    settings: {
      platformNameAr: 'منصة مِعراج للتعلّم المفتوح',
      platformNameEn: 'Miraj Open Academy',
      platformNameEs: 'Academia Abierta Miraj',
      defaultWatchThresholdPercent: 70,
      allowSelfRegistration: true,
      allowCodeOnlyLogin: true,
      requireApprovedStudentCode: true,
      branding: createDefaultBranding(),
    },
    rolePasscodes: createDefaultRolePasscodes(),
    approvedStudents: [
      {
        id: 'alw-seed-1',
        code: 'STU-1001',
        email: 'student@miraj.edu',
        name: 'يوسف حسن',
        sourceSheet: 'القائمة الأساسية',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'alw-seed-2',
        code: 'STU-1002',
        email: 'sara@miraj.edu',
        name: 'سارة محمد',
        sourceSheet: 'القائمة الأساسية',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    sessions: [],
  };
}

function saveDb(data) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${DB_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  } catch (err) {
    console.warn('Warning: could not persist database to disk:', err?.message || err);
  }
}

function loadDb() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    if (!fs.existsSync(DB_PATH)) {
      if (IS_VERCEL && fs.existsSync(SEED_DB_PATH)) {
        try {
          fs.copyFileSync(SEED_DB_PATH, DB_PATH);
        } catch (copyErr) {
          console.warn('Warning: could not copy seed DB to /tmp:', copyErr?.message || copyErr);
        }
      }
      if (!fs.existsSync(DB_PATH)) {
        const initial = createInitialDb();
        saveDb(initial);
        return initial;
      }
    }
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.lessons)) {
      const initial = createInitialDb();
      saveDb(initial);
      return initial;
    }
    // Migrate missing attachments array or broken legacy sample video URLs
    let migrated = false;
    parsed.lessons.forEach((l, idx) => {
      if (!Array.isArray(l.attachments)) {
        l.attachments = [];
        migrated = true;
      }
      if (typeof l.videoUrl === 'string' && l.videoUrl.includes('commondatastorage.googleapis.com/gtv-videos-bucket/sample/')) {
        l.videoUrl = `/videos/lesson-${(idx % 6) + 1}.mp4`;
        l.durationSeconds = 45;
        migrated = true;
      }
      if (typeof l.googleFormUrl === 'string' && l.googleFormUrl.includes('EXAMPLE_FORM_ID')) {
        l.googleFormUrl = '';
        migrated = true;
      }
    });
    if (!Array.isArray(parsed.sessions)) parsed.sessions = [];
    if (!Array.isArray(parsed.revokedSessionIds)) parsed.revokedSessionIds = [];
    if (!parsed.settings || typeof parsed.settings !== 'object') {
      parsed.settings = createInitialDb().settings;
      migrated = true;
    }
    if (parsed.settings.requireApprovedStudentCode === undefined) {
      parsed.settings.requireApprovedStudentCode = true;
      migrated = true;
    }
    if (!parsed.settings.branding || typeof parsed.settings.branding !== 'object') {
      parsed.settings.branding = createDefaultBranding();
      migrated = true;
    }
    if (!parsed.rolePasscodes || typeof parsed.rolePasscodes !== 'object') {
      parsed.rolePasscodes = createDefaultRolePasscodes();
      migrated = true;
    }
    if (!Array.isArray(parsed.approvedStudents)) {
      const nowIso = new Date().toISOString();
      parsed.approvedStudents = parsed.users
        .filter((u) => u.role === 'student')
        .map((u) => ({
          id: generateId('alw'),
          code: normalizeCode(u.accessCode),
          email: normalizeEmail(u.email),
          name: u.name || u.email,
          sourceSheet: 'ترحيل تلقائي',
          createdAt: u.createdAt || nowIso,
          updatedAt: nowIso,
        }));
      migrated = true;
    }
    if (!parsed.meta || typeof parsed.meta !== 'object') {
      parsed.meta = {
        curriculumVersion: 1,
        updatedAt: new Date().toISOString(),
      };
      migrated = true;
    }
    if (migrated) saveDb(parsed);
    return parsed;
  } catch (err) {
    console.error('Failed to load DB, initializing fresh:', err);
    const initial = createInitialDb();
    saveDb(initial);
    return initial;
  }
}

let db = loadDb();

function getCurriculumMeta() {
  if (!db.meta || typeof db.meta !== 'object') {
    db.meta = {
      curriculumVersion: 1,
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    version: Number(db.meta.curriculumVersion) || 1,
    updatedAt: db.meta.updatedAt || new Date().toISOString(),
  };
}

function touchCurriculumVersion() {
  const curr = getCurriculumMeta();
  db.meta = {
    curriculumVersion: curr.version + 1,
    updatedAt: new Date().toISOString(),
  };
  return db.meta;
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    accessCode: user.accessCode,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function getOrderedVisibleLessons() {
  const catOrder = new Map(db.categories.filter((c) => !c.hidden).map((c) => [c.id, c.order]));
  return db.lessons
    .filter((l) => !l.hidden && catOrder.has(l.categoryId))
    .sort((a, b) => {
      const ca = catOrder.get(a.categoryId) ?? 999;
      const cb = catOrder.get(b.categoryId) ?? 999;
      if (ca !== cb) return ca - cb;
      return a.order - b.order;
    });
}

function hasPassedLesson(userId, lessonId) {
  return db.quizAttempts.some((a) => a.userId === userId && a.lessonId === lessonId && a.passed);
}

function isLessonUnlockedForUser(user, lessonId) {
  if (user.role === 'admin' || user.role === 'editor' || user.role === 'monitor') return true;
  const ordered = getOrderedVisibleLessons();
  const idx = ordered.findIndex((l) => l.id === lessonId);
  if (idx <= 0) return true;
  for (let i = 0; i < idx; i++) {
    if (!hasPassedLesson(user.id, ordered[i].id)) return false;
  }
  return true;
}

function sanitizeLessonForStudent(lesson) {
  return {
    ...lesson,
    attachments: Array.isArray(lesson.attachments) ? lesson.attachments : [],
    questions: lesson.questions.map((q) => ({
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      options: q.options,
    })),
  };
}

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function csvSafeCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replaceAll('"', '""')}"`;
}

async function pushRowToSheets(rows) {
  const url = safeUrl(db.sheetsConfig.webhookUrl);
  if (!url) return { ok: false, message: 'No Google Sheets webhook URL configured.' };
  const payload = {
    source: 'Miraj Open Academy',
    sentAt: new Date().toISOString(),
    rows: rows.map((r) => {
      const lesson = r.lessonId ? db.lessons.find((l) => l.id === r.lessonId) : null;
      return {
        studentName: r.userName,
        accessCode: r.accessCode,
        email: r.userEmail,
        lectureNumber: lesson?.lectureNumber ?? '',
        lessonTitle: r.lessonTitle ?? '',
        quizTitle: r.quizTitle ?? '',
        eventType: r.eventType,
        scorePercent: r.scorePercent ?? '',
        durationFormatted: r.durationSeconds !== null ? formatDuration(r.durationSeconds) : '',
        durationSeconds: r.durationSeconds ?? '',
        dayLabel: r.dayLabel,
        timestamp: r.timestamp,
      };
    }),
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      db.sheetsConfig.lastSyncAt = new Date().toISOString();
      db.sheetsConfig.lastSyncStatus = 'error';
      db.sheetsConfig.lastSyncMessage = `HTTP ${res.status}`;
      saveDb(db);
      return { ok: false, message: `Google Sheets endpoint returned HTTP ${res.status}` };
    }
    for (const r of rows) {
      const found = db.activityLogs.find((x) => x.id === r.id);
      if (found) found.syncedToSheet = true;
    }
    db.sheetsConfig.lastSyncAt = new Date().toISOString();
    db.sheetsConfig.lastSyncStatus = 'ok';
    db.sheetsConfig.lastSyncMessage = `Synced ${rows.length} row(s)`;
    saveDb(db);
    return { ok: true, message: `Synced ${rows.length} row(s) successfully.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    db.sheetsConfig.lastSyncAt = new Date().toISOString();
    db.sheetsConfig.lastSyncStatus = 'error';
    db.sheetsConfig.lastSyncMessage = msg;
    saveDb(db);
    return { ok: false, message: msg };
  }
}

function appendLog(entry) {
  const full = {
    ...entry,
    id: generateId('log'),
    dayLabel: formatDayLabel(entry.timestamp),
    syncedToSheet: false,
  };
  db.activityLogs.unshift(full);
  if (db.activityLogs.length > 2000) db.activityLogs = db.activityLogs.slice(0, 2000);
  saveDb(db);
  if (db.sheetsConfig.autoSync && db.sheetsConfig.webhookUrl) {
    void pushRowToSheets([full]);
  }
  return full;
}

let cachedSessionSecret = null;
let warnedMissingVercelSecret = false;

function getEnvSessionSecret() {
  const raw = typeof process.env.SESSION_SECRET === 'string'
    ? process.env.SESSION_SECRET.trim().replace(/^["']|["']$/g, '').trim()
    : '';
  return raw.length >= 16 ? raw : '';
}

function isVercelMissingSessionSecret() {
  return IS_VERCEL && !getEnvSessionSecret();
}

const MISSING_SESSION_SECRET_MSG =
  'الدخول على فيرسل متوقف حالياً لأن المتغير SESSION_SECRET غير مضاف بعد. افتح مشروعك في فيرسل ← الإعدادات ← متغيرات البيئة، أضف المتغير SESSION_SECRET بقيمة عشوائية طويلة، احفظ ثم أعد النشر.';

function ensureSessionConfig(res) {
  if (isVercelMissingSessionSecret()) {
    if (!warnedMissingVercelSecret) {
      warnedMissingVercelSecret = true;
      console.warn('[Miraj Auth] SESSION_SECRET is missing on Vercel. Multi-instance sessions will fail.');
    }
    res.status(503).json({
      error: MISSING_SESSION_SECRET_MSG,
      code: 'MISSING_SESSION_SECRET',
    });
    return false;
  }
  return true;
}

function getSessionSecret() {
  const envSecret = getEnvSessionSecret();
  if (envSecret) return envSecret;
  if (cachedSessionSecret) return cachedSessionSecret;
  const secretPath = path.join(DATA_DIR, '.session-secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) {
        cachedSessionSecret = existing;
        return existing;
      }
    }
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
    cachedSessionSecret = generated;
    return generated;
  } catch {
    cachedSessionSecret = crypto.randomBytes(32).toString('hex');
    return cachedSessionSecret;
  }
}

function signSessionPayload(payloadObj) {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `miraj.${payloadB64}.${sig}`;
}

function verifySignedSessionTokenDetailed(token) {
  if (typeof token !== 'string' || !token.startsWith('miraj.')) {
    return { ok: false, reason: 'malformed' };
  }
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed' };
  const [, payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  const a = Buffer.from(sigB64, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'invalid_signature' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Number(parsed.exp) <= Date.now()) {
      return { ok: false, reason: 'expired' };
    }
    if (Array.isArray(db.revokedSessionIds) && parsed.sid && db.revokedSessionIds.includes(parsed.sid)) {
      return { ok: false, reason: 'revoked' };
    }
    return { ok: true, payload: parsed };
  } catch {
    return { ok: false, reason: 'malformed' };
  }
}

function createSession(userId, staffSnapshot = null) {
  const sid = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  const expiresMs = now + 1000 * 60 * 60 * 24 * 180; // 180-day persistent login
  const token = signSessionPayload({
    sid,
    uid: userId,
    iat: now,
    exp: expiresMs,
    staff: staffSnapshot || null,
  });
  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
  if (db.sessions.length > 1000) {
    db.sessions = db.sessions.slice(-1000);
  }
  const sessionObj = {
    token,
    sid,
    userId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(expiresMs).toISOString(),
  };
  if (staffSnapshot) {
    sessionObj.staffSnapshot = staffSnapshot;
  }
  db.sessions.push(sessionObj);
  saveDb(db);
  return token;
}

function getActiveGoogleClientId() {
  return String(process.env.GOOGLE_CLIENT_ID || db.settings?.googleClientId || '').trim();
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً.' });
    return;
  }

  let session = db.sessions.find((s) => s.token === token && new Date(s.expiresAt).getTime() > Date.now());
  let verifiedPayload = null;
  if (!session) {
    const check = verifySignedSessionTokenDetailed(token);
    if (!check.ok) {
      if (check.reason === 'invalid_signature' && isVercelMissingSessionSecret()) {
        res.status(503).json({
          error: MISSING_SESSION_SECRET_MSG,
          code: 'MISSING_SESSION_SECRET',
        });
        return;
      }
      res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.' });
      return;
    }
    verifiedPayload = check.payload;
  }

  const staffSnap = session?.staffSnapshot || verifiedPayload?.staff || null;
  const createdAt = session?.createdAt || new Date(verifiedPayload?.iat || Date.now()).toISOString();
  const targetUserId = session?.userId || verifiedPayload?.uid;

  if (staffSnap) {
    req.currentUser = {
      ...staffSnap,
      active: true,
      createdAt,
      lastLoginAt: createdAt,
    };
    req.sessionToken = token;
    next();
    return;
  }
  const user = db.users.find((u) => u.id === targetUserId && u.active);
  if (!user) {
    res.status(401).json({ error: 'الحساب غير متاح حالياً، يرجى إعادة تسجيل الدخول.' });
    return;
  }
  req.currentUser = user;
  req.sessionToken = token;
  next();
}

function requireRole(roles) {
  return (req, res, next) => {
    if (!req.currentUser || !roles.includes(req.currentUser.role)) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    next();
  };
}

const app = express();
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  next();
});
app.use(express.json({ limit: '28mb' }));

// Serve uploaded PDFs, images, and local videos safely
app.use('/videos', express.static(path.join(PUBLIC_DIR, 'videos')));
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    setHeaders: (res, filePath) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (filePath.endsWith('.pdf')) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline');
      }
    },
  })
);

// Lightweight health check (never exposes secrets)
app.get('/api/health', (_req, res) => {
  const meta = getCurriculumMeta();
  res.json({
    ok: true,
    isVercel: IS_VERCEL,
    storageMode: IS_VERCEL ? 'ephemeral-vercel' : 'persistent-disk',
    sessionSecretConfigured: !isVercelMissingSessionSecret(),
    curriculumVersion: meta.version,
    updatedAt: meta.updatedAt,
  });
});

// Ultra-lightweight live version poll so open links sync edits within seconds
app.get('/api/curriculum/version', (_req, res) => {
  const meta = getCurriculumMeta();
  res.json(meta);
});

// Public platform metadata
app.get('/api/public/settings', (_req, res) => {
  const googleClientId = getActiveGoogleClientId();
  const meta = getCurriculumMeta();
  res.json({
    settings: db.settings,
    googleAuthEnabled: Boolean(googleClientId),
    googleClientId,
    storageMode: IS_VERCEL ? 'ephemeral-vercel' : 'persistent-disk',
    curriculumVersion: meta.version,
    updatedAt: meta.updatedAt,
  });
});

function findApprovedStudent({ email, code }) {
  const list = Array.isArray(db.approvedStudents) ? db.approvedStudents : [];
  if (code) {
    const normCode = normalizeCode(code);
    const byCode = list.find((s) => normalizeCode(s.code) === normCode);
    if (byCode) return byCode;
  }
  if (email) {
    const normEmail = normalizeEmail(email);
    const byEmail = list.find((s) => normalizeEmail(s.email) === normEmail);
    if (byEmail) return byEmail;
  }
  return null;
}

function ensureUserFromApproved(approvedRow, customPassword = '') {
  const normCode = normalizeCode(approvedRow.code);
  const normEmail = normalizeEmail(approvedRow.email);
  let user = db.users.find(
    (u) => normalizeCode(u.accessCode) === normCode || normalizeEmail(u.email) === normEmail
  );
  const now = new Date().toISOString();
  if (!user) {
    const { hash, salt } = hashPassword(customPassword || normCode);
    user = {
      id: generateId('usr'),
      name: approvedRow.name || normEmail.split('@')[0],
      email: normEmail,
      accessCode: normCode,
      passwordHash: hash,
      passwordSalt: salt,
      hasCustomPassword: Boolean(customPassword),
      role: 'student',
      active: true,
      createdAt: now,
      lastLoginAt: now,
    };
    db.users.push(user);
    saveDb(db);
  } else if (customPassword) {
    const { hash, salt } = hashPassword(customPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.hasCustomPassword = true;
    user.email = normEmail;
    user.accessCode = normCode;
    if (approvedRow.name) user.name = approvedRow.name;
    user.lastLoginAt = now;
    saveDb(db);
  }
  return user;
}

function issueStaffSession(role, rawName, res) {
  const roleDefaultName = {
    monitor: 'مراقب الطلاب',
    editor: 'معدل المحتوى',
    admin: 'المدير العام',
  };
  const rolePrefix = {
    monitor: 'MON',
    editor: 'EDT',
    admin: 'ADM',
  };
  const displayName = sanitizeText(rawName, 80) || roleDefaultName[role];
  const sessionNum = crypto.randomInt(1000, 9999);
  const now = new Date().toISOString();
  const snapshot = {
    id: `staff-${role}-${crypto.randomBytes(4).toString('hex')}`,
    name: displayName,
    email: `${role}@miraj.edu`,
    accessCode: `${rolePrefix[role]}-${sessionNum}`,
    role,
    active: true,
    createdAt: now,
    lastLoginAt: now,
  };
  if (!ensureSessionConfig(res)) return;
  const token = createSession(snapshot.id, snapshot);
  appendLog({
    userId: snapshot.id,
    userName: snapshot.name,
    userEmail: snapshot.email,
    accessCode: snapshot.accessCode,
    eventType: 'login',
    lessonId: null,
    lessonTitle: null,
    quizTitle: null,
    scorePercent: null,
    durationSeconds: null,
    timestamp: now,
  });
  res.json({ token, user: snapshot });
}

// Shared-password staff login (supports 50+ concurrent monitors/editors/admins)
app.post('/api/auth/staff-login', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayName = sanitizeText(req.body?.name, 80);
  if (!password.trim()) {
    res.status(400).json({ error: 'يرجى إدخال كلمة مرور الصلاحية.' });
    return;
  }
  const role = verifyRolePasscode(password);
  if (!role) {
    res.status(401).json({ error: 'كلمة مرور الصلاحية غير صحيحة.' });
    return;
  }
  issueStaffSession(role, displayName, res);
});

// Authentication (Email, Code, or Staff passcode)
app.post('/api/auth/login', (req, res) => {
  const mode = req.body?.mode === 'code' ? 'code' : req.body?.mode === 'staff' ? 'staff' : 'email';
  const rawIdentifier = sanitizeText(req.body?.identifier, 160);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (mode === 'staff') {
    const role = verifyRolePasscode(password);
    if (!role) {
      res.status(401).json({ error: 'كلمة مرور الصلاحية غير صحيحة.' });
      return;
    }
    issueStaffSession(role, rawIdentifier, res);
    return;
  }

  if (!rawIdentifier) {
    res.status(400).json({
      error: mode === 'code' ? 'يرجى إدخال كود الطالب.' : 'يرجى إدخال البريد الإلكتروني أو كود الطالب.',
    });
    return;
  }

  const requireApproved = db.settings.requireApprovedStudentCode !== false;
  let user = null;

  if (mode === 'code') {
    if (!db.settings.allowCodeOnlyLogin) {
      res.status(403).json({ error: 'تم تعطيل الدخول بالكود فقط من قِبل الإدارة.' });
      return;
    }
    const normCode = normalizeCode(rawIdentifier);
    user = db.users.find((u) => normalizeCode(u.accessCode) === normCode);

    // If not a staff account, strictly enforce the approved Excel sheet allowlist
    if (!user || user.role === 'student') {
      const approved = findApprovedStudent({ code: normCode });
      if (requireApproved && !approved) {
        if (verifyRolePasscode(rawIdentifier)) {
          res.status(400).json({
            error: 'كلمة مرور الصلاحية تُستخدم من تبويب «إدارة ومراقبة» وليس من تبويب كود الطالب.',
          });
          return;
        }
        res.status(403).json({
          error: 'هذا الكود غير مسجل في شيت الأكواد المعتمد. المنصة مغلقة لغير حاملي الأكواد المعتمدة.',
        });
        return;
      }
      if (!user && approved) {
        user = ensureUserFromApproved(approved);
      }
    }
    if (!user) {
      res.status(401).json({ error: 'كود الدخول غير مسجل.' });
      return;
    }
    if (password && user.hasCustomPassword !== false && !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'كلمة السر غير صحيحة.' });
      return;
    }
  } else {
    const looksLikeEmail = rawIdentifier.includes('@');
    const normEmail = normalizeEmail(rawIdentifier);
    const normCode = normalizeCode(rawIdentifier);

    if (looksLikeEmail && !isValidEmail(normEmail)) {
      res.status(400).json({ error: 'صيغة البريد الإلكتروني غير صحيحة. مثال: name@example.com' });
      return;
    }
    if (!password) {
      res.status(400).json({
        error: 'يرجى إدخال كلمة السر (أو كود الطالب للدخول الأول بعد رفع شيت الإكسل).',
      });
      return;
    }

    user = db.users.find((u) =>
      looksLikeEmail
        ? normalizeEmail(u.email) === normEmail
        : normalizeEmail(u.email) === normEmail || normalizeCode(u.accessCode) === normCode
    );

    const approved = findApprovedStudent(looksLikeEmail ? { email: normEmail } : { code: normCode });

    if ((!user || user.role === 'student') && requireApproved && !approved) {
      res.status(403).json({
        error: looksLikeEmail
          ? 'هذا البريد الإلكتروني غير مدرج في شيت الأكواد المعتمد. يرجى مراجعة معدل المحتوى لإضافتك.'
          : 'هذا الحساب غير مدرج في شيت الأكواد المعتمد.',
      });
      return;
    }

    if (!user && approved) {
      // First login for an Excel-imported student: allow their linked accessCode in password box
      if (normalizeCode(password) !== normalizeCode(approved.code)) {
        res.status(401).json({
          error: 'هذا البريد مسجل في شيت الإكسل ولم يُفعّل بعد. أدخل كود الطالب في خانة كلمة السر أو فعّل حسابك من تبويب (تسجيل وتفعيل طالب).',
        });
        return;
      }
      user = ensureUserFromApproved(approved);
    } else if (!user) {
      res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
      return;
    } else {
      const codeMatchesPending =
        user.role === 'student' &&
        user.hasCustomPassword === false &&
        normalizeCode(password) === normalizeCode(user.accessCode);
      if (!codeMatchesPending && !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
        res.status(401).json({ error: 'كلمة السر غير صحيحة.' });
        return;
      }
    }
  }

  if (!user.active) {
    res.status(403).json({ error: 'هذا الحساب موقوف حالياً.' });
    return;
  }

  if (!ensureSessionConfig(res)) return;
  user.lastLoginAt = new Date().toISOString();
  const token = createSession(user.id);
  appendLog({
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    accessCode: user.accessCode,
    eventType: 'login',
    lessonId: null,
    lessonTitle: null,
    quizTitle: null,
    scorePercent: null,
    durationSeconds: null,
    timestamp: user.lastLoginAt,
  });

  res.json({ token, user: publicUser(user) });
});

app.post('/api/auth/register', (req, res) => {
  if (!db.settings.allowSelfRegistration) {
    res.status(403).json({ error: 'التسجيل الذاتي موقوف حالياً.' });
    return;
  }
  const rawName = sanitizeText(req.body?.name, 120);
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const requestedCode = normalizeCode(req.body?.accessCode);
  const requireApproved = db.settings.requireApprovedStudentCode !== false;

  if (!email || !isValidEmail(email)) {
    res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح. مثال: name@example.com' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'كلمة السر يجب ألا تقل عن 6 أحرف.' });
    return;
  }

  let approved = null;
  if (requireApproved) {
    if (!requestedCode) {
      res.status(400).json({
        error: 'يجب إدخال كود الطالب المعتمد المربوط ببريدك الإلكتروني في شيت الإكسل لفتح المنصة.',
      });
      return;
    }
    approved = findApprovedStudent({ code: requestedCode });
    if (!approved) {
      res.status(403).json({
        error: 'هذا الكود غير مسجل في شيت الأكواد المعتمد. المنصة لا تفتح إلا لحاملي الأكواد المعتمدة.',
      });
      return;
    }
    if (normalizeEmail(approved.email) !== email) {
      res.status(403).json({
        error: 'هذا البريد الإلكتروني غير مطابق للبريد المربوط بهذا الكود في شيت الإكسل.',
      });
      return;
    }
  } else if (requestedCode) {
    approved = findApprovedStudent({ code: requestedCode });
  }

  const name = rawName || approved?.name || email.split('@')[0];

  const existingByEmail = db.users.find((u) => normalizeEmail(u.email) === email);
  const existingByCode = requestedCode
    ? db.users.find((u) => normalizeCode(u.accessCode) === requestedCode)
    : null;
  const existing = existingByEmail || existingByCode;

  if (existing) {
    if (existing.role !== 'student' || existing.hasCustomPassword !== false) {
      res.status(409).json({
        error: 'هذا الحساب مسجل ومفعّل بالفعل. يرجى تسجيل الدخول مباشرة.',
      });
      return;
    }
    // Student was previously auto-created from Excel/code login without a custom password; activate now
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    existing.name = name || existing.name;
    existing.email = email;
    if (requestedCode) existing.accessCode = requestedCode;
    existing.passwordHash = hash;
    existing.passwordSalt = salt;
    existing.hasCustomPassword = true;
    existing.lastLoginAt = now;
    saveDb(db);

    if (!ensureSessionConfig(res)) return;
    const token = createSession(existing.id);
    appendLog({
      userId: existing.id,
      userName: existing.name,
      userEmail: existing.email,
      accessCode: existing.accessCode,
      eventType: 'login',
      lessonId: null,
      lessonTitle: null,
      quizTitle: null,
      scorePercent: null,
      durationSeconds: null,
      timestamp: now,
    });
    res.status(200).json({ token, user: publicUser(existing) });
    return;
  }

  let code = requestedCode || generateAccessCode('student');
  while (db.users.some((u) => normalizeCode(u.accessCode) === code)) {
    code = generateAccessCode('student');
  }

  const { hash, salt } = hashPassword(password);
  const now = new Date().toISOString();
  const newUser = {
    id: generateId('usr'),
    name,
    email,
    accessCode: code,
    passwordHash: hash,
    passwordSalt: salt,
    hasCustomPassword: true,
    role: 'student',
    active: true,
    createdAt: now,
    lastLoginAt: now,
  };
  db.users.push(newUser);
  saveDb(db);
  if (!ensureSessionConfig(res)) return;
  const token = createSession(newUser.id);
  appendLog({
    userId: newUser.id,
    userName: newUser.name,
    userEmail: newUser.email,
    accessCode: newUser.accessCode,
    eventType: 'login',
    lessonId: null,
    lessonTitle: null,
    quizTitle: null,
    scorePercent: null,
    durationSeconds: null,
    timestamp: now,
  });

  res.status(201).json({ token, user: publicUser(newUser) });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  const existing = db.sessions.find((s) => s.token === req.sessionToken);
  const sid = existing?.sid || verifySignedSessionToken(req.sessionToken)?.sid;
  if (sid) {
    if (!Array.isArray(db.revokedSessionIds)) db.revokedSessionIds = [];
    if (!db.revokedSessionIds.includes(sid)) {
      db.revokedSessionIds.push(sid);
      if (db.revokedSessionIds.length > 500) {
        db.revokedSessionIds = db.revokedSessionIds.slice(-500);
      }
    }
  }
  db.sessions = db.sessions.filter((s) => s.token !== req.sessionToken);
  saveDb(db);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  // Sliding session refresh so active students stay logged in automatically
  const sess = db.sessions.find((s) => s.token === req.sessionToken);
  if (sess) {
    const newExpiry = Date.now() + 1000 * 60 * 60 * 24 * 180;
    if (new Date(sess.expiresAt).getTime() < newExpiry - 1000 * 60 * 60 * 24 * 7) {
      sess.expiresAt = new Date(newExpiry).toISOString();
      saveDb(db);
    }
  }
  res.json({ user: publicUser(req.currentUser), settings: db.settings });
});

// Google Sign-In verification (ready to connect via GOOGLE_CLIENT_ID or Admin Settings)
app.post('/api/auth/google', async (req, res) => {
  const clientId = getActiveGoogleClientId();
  if (!clientId) {
    res.status(503).json({
      error: 'خيار تسجيل الدخول بجوجل جاهز للربط. يرجى من المدير إدخال Google Client ID من الإعدادات لتفعيله.',
    });
    return;
  }
  const credential = typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';
  if (!credential) {
    res.status(400).json({ error: 'لم يتم استلام بيانات المصادقة من جوجل.' });
    return;
  }

  let payload;
  try {
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!verifyRes.ok) {
      res.status(401).json({ error: 'تعذّر التحقق من رمز دخول جوجل.' });
      return;
    }
    payload = await verifyRes.json();
  } catch {
    res.status(502).json({ error: 'حدث خطأ أثناء الاتصال بخدمة التحقق من جوجل.' });
    return;
  }

  if (payload.aud !== clientId) {
    res.status(401).json({ error: 'رمز دخول جوجل غير مطابق لإعدادات المنصة.' });
    return;
  }
  if (payload.email_verified !== 'true' && payload.email_verified !== true) {
    res.status(401).json({ error: 'بريد جوجل غير موثّق.' });
    return;
  }

  const email = normalizeEmail(payload.email);
  const googleName = sanitizeText(payload.name, 120) || email.split('@')[0];
  const requireApproved = db.settings.requireApprovedStudentCode !== false;

  let user = db.users.find((u) => normalizeEmail(u.email) === email);
  const approved = findApprovedStudent({ email });

  if ((!user || user.role === 'student') && requireApproved && !approved) {
    res.status(403).json({
      error: 'حساب جوجل هذا غير مدرج في شيت الأكواد المعتمد. يرجى مراجعة معدل المحتوى أو المدير لإضافته.',
    });
    return;
  }

  if (!user && approved) {
    user = ensureUserFromApproved(approved);
  } else if (!user) {
    const now = new Date().toISOString();
    const { hash, salt } = hashPassword(crypto.randomBytes(16).toString('hex'));
    let code = generateAccessCode('student');
    while (db.users.some((u) => normalizeCode(u.accessCode) === code)) {
      code = generateAccessCode('student');
    }
    user = {
      id: generateId('usr'),
      name: googleName,
      email,
      accessCode: code,
      passwordHash: hash,
      passwordSalt: salt,
      hasCustomPassword: false,
      role: 'student',
      active: true,
      createdAt: now,
      lastLoginAt: now,
    };
    db.users.push(user);
    saveDb(db);
  }

  if (!user.active) {
    res.status(403).json({ error: 'هذا الحساب موقوف حالياً.' });
    return;
  }

  if (!ensureSessionConfig(res)) return;
  user.lastLoginAt = new Date().toISOString();
  const token = createSession(user.id);
  appendLog({
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    accessCode: user.accessCode,
    eventType: 'login',
    lessonId: null,
    lessonTitle: null,
    quizTitle: null,
    scorePercent: null,
    durationSeconds: null,
    timestamp: user.lastLoginAt,
  });

  res.json({ token, user: publicUser(user) });
});

// Curriculum
app.get('/api/curriculum', requireAuth, (req, res) => {
  const user = req.currentUser;
  const isStaff = user.role === 'editor' || user.role === 'admin';
  const categories = [...db.categories]
    .filter((c) => isStaff || !c.hidden)
    .sort((a, b) => a.order - b.order);

  const visibleCatIds = new Set(categories.map((c) => c.id));
  const lessons = [...db.lessons]
    .filter((l) => (isStaff || !l.hidden) && visibleCatIds.has(l.categoryId))
    .sort((a, b) => a.order - b.order)
    .map((lesson) => (isStaff ? { ...lesson, attachments: lesson.attachments || [] } : sanitizeLessonForStudent(lesson)));

  const meta = getCurriculumMeta();
  res.json({
    categories,
    lessons,
    settings: db.settings,
    curriculumVersion: meta.version,
    updatedAt: meta.updatedAt,
  });
});

// Current User Progress
app.get('/api/progress/me', requireAuth, (req, res) => {
  const user = req.currentUser;
  const ordered = getOrderedVisibleLessons();
  const unlockMap = {};
  for (const lesson of ordered) {
    unlockMap[lesson.id] = isLessonUnlockedForUser(user, lesson.id);
  }
  const videoProgress = db.videoProgress.filter((vp) => vp.userId === user.id);
  const quizAttempts = db.quizAttempts
    .filter((qa) => qa.userId === user.id)
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

  res.json({ videoProgress, quizAttempts, unlockMap });
});

// Update Video Progress
app.post('/api/progress/video', requireAuth, (req, res) => {
  const user = req.currentUser;
  const lessonId = sanitizeText(req.body?.lessonId, 80);
  const lesson = db.lessons.find((l) => l.id === lessonId);
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }
  if (!isLessonUnlockedForUser(user, lessonId)) {
    res.status(403).json({ error: 'أنهِ الدرس والاختبار السابق لفتح هذا الدرس.' });
    return;
  }

  const rawCurrent = Number(req.body?.currentSeconds);
  const rawMax = Number(req.body?.maxSeconds);
  const durationSeconds = Math.max(1, Number.isFinite(Number(req.body?.durationSeconds)) && Number(req.body?.durationSeconds) > 0
    ? Number(req.body.durationSeconds)
    : (lesson.durationSeconds || 45));
  const currentSeconds = Number.isFinite(rawCurrent) ? Math.max(0, Math.min(rawCurrent, durationSeconds)) : 0;
  const incomingMax = Number.isFinite(rawMax) ? Math.max(0, Math.min(rawMax, durationSeconds)) : currentSeconds;
  const resetPosition = Boolean(req.body?.resetPosition);
  const forceComplete = Boolean(req.body?.markComplete);
  const now = new Date().toISOString();

  let record = db.videoProgress.find((vp) => vp.userId === user.id && vp.lessonId === lessonId);
  const wasCompleted = Boolean(record?.completed);
  const isNew = !record;

  if (!record) {
    record = {
      userId: user.id,
      lessonId,
      maxSeconds: Math.max(currentSeconds, incomingMax),
      lastSeconds: resetPosition ? 0 : currentSeconds,
      durationSeconds,
      percent: 0,
      completed: false,
      firstWatchedAt: now,
      lastWatchedAt: now,
    };
    db.videoProgress.push(record);
  } else {
    record.durationSeconds = durationSeconds;
    if (resetPosition) {
      record.lastSeconds = 0;
    } else if (forceComplete && currentSeconds === 0 && !Number.isFinite(rawCurrent)) {
      record.lastSeconds = durationSeconds;
    } else {
      record.lastSeconds = currentSeconds;
    }
    record.maxSeconds = Math.min(durationSeconds, Math.max(record.maxSeconds || 0, currentSeconds, incomingMax));
    record.lastWatchedAt = now;
  }

  record.percent = forceComplete
    ? 100
    : Math.min(100, Math.round((record.maxSeconds / record.durationSeconds) * 100));

  if (forceComplete) {
    record.maxSeconds = record.durationSeconds;
    if (currentSeconds === 0 && !resetPosition && req.body?.currentSeconds === undefined) {
      record.lastSeconds = record.durationSeconds;
    }
  }
  if (record.percent >= lesson.watchThresholdPercent || forceComplete) record.completed = true;
  saveDb(db);

  if (isNew) {
    appendLog({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      accessCode: user.accessCode,
      eventType: 'video_started',
      lessonId: lesson.id,
      lessonTitle: lesson.title.ar,
      quizTitle: null,
      scorePercent: null,
      durationSeconds: Math.round(record.lastSeconds),
      timestamp: now,
    });
  }

  if (!wasCompleted && record.completed) {
    appendLog({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      accessCode: user.accessCode,
      eventType: 'video_completed',
      lessonId: lesson.id,
      lessonTitle: lesson.title.ar,
      quizTitle: null,
      scorePercent: null,
      durationSeconds: Math.round(record.durationSeconds),
      timestamp: now,
    });
  }

  res.json({ progress: record });
});

function getNextLessonId(currentLessonId) {
  const ordered = getOrderedVisibleLessons();
  const idx = ordered.findIndex((l) => l.id === currentLessonId);
  return idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1].id : null;
}

// Submit Quiz
app.post('/api/quiz/:lessonId/submit', requireAuth, (req, res) => {
  const user = req.currentUser;
  const lessonId = sanitizeText(req.params.lessonId, 80);
  const lesson = db.lessons.find((l) => l.id === lessonId);
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }
  if (!isLessonUnlockedForUser(user, lessonId)) {
    res.status(403).json({ error: 'هذا الدرس مغلق حالياً.' });
    return;
  }

  const vp = db.videoProgress.find((p) => p.userId === user.id && p.lessonId === lessonId);
  const alreadyPassed = hasPassedLesson(user.id, lessonId);
  if (user.role === 'student' && !vp?.completed && !alreadyPassed) {
    res.status(403).json({ error: 'يرجى إتمام مشاهدة الدرس أولاً قبل حل الاختبار.' });
    return;
  }

  const startedAtRaw = sanitizeText(req.body?.startedAt, 64);
  const submittedAt = new Date().toISOString();
  const startedMs = Date.parse(startedAtRaw);
  const durationSeconds = Number.isFinite(req.body?.durationSeconds)
    ? Math.max(1, Math.min(86400, Math.round(Number(req.body.durationSeconds))))
    : Number.isFinite(startedMs)
      ? Math.max(1, Math.round((Date.now() - startedMs) / 1000))
      : 10;
  const startedAt = Number.isFinite(startedMs)
    ? new Date(startedMs).toISOString()
    : new Date(Date.now() - durationSeconds * 1000).toISOString();

  if (lesson.quizType === 'google_form') {
    const attempt = {
      id: generateId('qa'),
      userId: user.id,
      lessonId: lesson.id,
      quizType: 'google_form',
      quizTitle: lesson.quizTitle.ar,
      scorePercent: 100,
      correctCount: 1,
      totalQuestions: 1,
      passed: true,
      startedAt,
      submittedAt,
      durationSeconds,
      answers: [],
    };
    db.quizAttempts.push(attempt);
    saveDb(db);

    appendLog({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      accessCode: user.accessCode,
      eventType: 'google_form_submitted',
      lessonId: lesson.id,
      lessonTitle: lesson.title.ar,
      quizTitle: lesson.quizTitle.ar,
      scorePercent: 100,
      durationSeconds,
      timestamp: submittedAt,
    });

    res.json({ attempt, review: [], unlockedNextLessonId: getNextLessonId(lesson.id) });
    return;
  }

  const answersRaw = Array.isArray(req.body?.answers) ? req.body.answers : [];
  const answers = answersRaw.map((a) => (Number.isInteger(a) ? Number(a) : -1));

  if (lesson.questions.length === 0) {
    res.status(400).json({ error: 'لا توجد أسئلة مضافة لهذا الاختبار بعد.' });
    return;
  }

  let correctCount = 0;
  const review = lesson.questions.map((q, idx) => {
    const chosen = answers[idx] ?? -1;
    const isCorrect = chosen === q.correctIndex;
    if (isCorrect) correctCount += 1;
    return {
      questionId: q.id,
      chosenIndex: chosen,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation,
    };
  });

  const scorePercent = Math.round((correctCount / lesson.questions.length) * 100);
  const passed = scorePercent >= lesson.passScorePercent;

  const attempt = {
    id: generateId('qa'),
    userId: user.id,
    lessonId: lesson.id,
    quizType: 'internal',
    quizTitle: lesson.quizTitle.ar,
    scorePercent,
    correctCount,
    totalQuestions: lesson.questions.length,
    passed,
    startedAt,
    submittedAt,
    durationSeconds,
    answers,
  };
  db.quizAttempts.push(attempt);
  saveDb(db);

  appendLog({
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    accessCode: user.accessCode,
    eventType: passed ? 'quiz_passed' : 'quiz_failed',
    lessonId: lesson.id,
    lessonTitle: lesson.title.ar,
    quizTitle: lesson.quizTitle.ar,
    scorePercent,
    durationSeconds,
    timestamp: submittedAt,
  });

  res.json({ attempt, review, unlockedNextLessonId: passed ? getNextLessonId(lesson.id) : null });
});

// Monitor Overview
app.get('/api/monitor/overview', requireAuth, requireRole(['monitor', 'admin']), (_req, res) => {
  const orderedLessons = getOrderedVisibleLessons();
  const students = db.users
    .filter((u) => u.role === 'student')
    .map((student) => {
      const lessonDetails = orderedLessons.map((lesson) => {
        const vp = db.videoProgress.find((p) => p.userId === student.id && p.lessonId === lesson.id) || null;
        const attempts = db.quizAttempts
          .filter((a) => a.userId === student.id && a.lessonId === lesson.id)
          .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
        const passedAttempt = attempts.find((a) => a.passed) || null;
        const latestAttempt = attempts[0] || null;
        return {
          lessonId: lesson.id,
          lectureNumber: lesson.lectureNumber,
          title: lesson.title,
          quizTitle: lesson.quizTitle,
          quizType: lesson.quizType,
          watchedPercent: vp?.percent ?? 0,
          videoCompleted: vp?.completed ?? false,
          firstWatchedAt: vp?.firstWatchedAt ?? null,
          lastWatchedAt: vp?.lastWatchedAt ?? null,
          quizPassed: Boolean(passedAttempt),
          quizAttempted: attempts.length > 0,
          attemptCount: attempts.length,
          bestScore: attempts.length > 0 ? Math.max(...attempts.map((a) => a.scorePercent)) : null,
          lastQuizAt: latestAttempt?.submittedAt ?? null,
          lastQuizDay: latestAttempt ? formatDayLabel(latestAttempt.submittedAt) : null,
          lastQuizDurationSeconds: latestAttempt?.durationSeconds ?? null,
          totalQuizDurationSeconds: attempts.reduce((acc, a) => acc + a.durationSeconds, 0),
        };
      });

      const completedCount = lessonDetails.filter((d) => d.quizPassed).length;
      const watchedCount = lessonDetails.filter((d) => d.videoCompleted).length;
      const avgScoreRows = lessonDetails.filter((d) => d.bestScore !== null);
      const avgScore =
        avgScoreRows.length > 0
          ? Math.round(avgScoreRows.reduce((s, d) => s + (d.bestScore || 0), 0) / avgScoreRows.length)
          : null;

      return {
        ...publicUser(student),
        totalLessons: orderedLessons.length,
        watchedCount,
        completedCount,
        progressPercent: orderedLessons.length > 0 ? Math.round((completedCount / orderedLessons.length) * 100) : 0,
        avgScore,
        lessons: lessonDetails,
      };
    });

  res.json({
    students,
    activityLogs: db.activityLogs.slice(0, 250),
    sheetsConfig: {
      configured: Boolean(db.sheetsConfig.webhookUrl),
      spreadsheetUrl: db.sheetsConfig.spreadsheetUrl,
      autoSync: db.sheetsConfig.autoSync,
      lastSyncAt: db.sheetsConfig.lastSyncAt,
      lastSyncStatus: db.sheetsConfig.lastSyncStatus,
      lastSyncMessage: db.sheetsConfig.lastSyncMessage,
    },
    unsyncedCount: db.activityLogs.filter((l) => !l.syncedToSheet).length,
  });
});

// UTF-8 BOM CSV export
app.get('/api/monitor/export.csv', requireAuth, requireRole(['monitor', 'admin']), (_req, res) => {
  const headers = [
    'اسم الطالب', 'كود الطالب', 'البريد الإلكتروني', 'رقم المحاضرة',
    'اسم الدرس', 'اسم الاختبار', 'نسبة مشاهدة الفيديو %', 'حالة مشاهدة الفيديو',
    'حالة الاختبار', 'أفضل درجة %', 'مدة حل الاختبار', 'اليوم', 'التاريخ والوقت',
  ];

  const orderedLessons = getOrderedVisibleLessons();
  const rows = [headers.map(csvSafeCell).join(',')];

  for (const student of db.users.filter((u) => u.role === 'student')) {
    for (const lesson of orderedLessons) {
      const vp = db.videoProgress.find((p) => p.userId === student.id && p.lessonId === lesson.id);
      const attempts = db.quizAttempts
        .filter((a) => a.userId === student.id && a.lessonId === lesson.id)
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      const latest = attempts[0];
      const passed = attempts.some((a) => a.passed);
      const bestScore = attempts.length > 0 ? Math.max(...attempts.map((a) => a.scorePercent)) : '';
      const ts = latest?.submittedAt || vp?.lastWatchedAt || '';

      rows.push(
        [
          student.name,
          student.accessCode,
          student.email,
          lesson.lectureNumber,
          lesson.title.ar,
          lesson.quizTitle.ar,
          vp?.percent ?? 0,
          vp?.completed ? 'مكتمل' : vp ? 'قيد المشاهدة' : 'لم يبدأ',
          passed ? 'اجتاز' : latest ? 'لم يجتز' : 'لم يختبر',
          bestScore,
          latest ? formatDuration(latest.durationSeconds) : '',
          ts ? formatDayLabel(ts) : '',
          ts ? new Date(ts).toLocaleString('ar-EG') : '',
        ].map(csvSafeCell).join(',')
      );
    }
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="miraj-students-progress.csv"');
  res.send('\uFEFF' + rows.join('\n'));
});

function buildJsSqlReport() {
  const visibleLessons = [...db.lessons]
    .filter((l) => !l.hidden)
    .sort((a, b) => (a.order ?? 1) - (b.order ?? 1));

  const lessonStats = visibleLessons.map((l) => {
    const vpRows = db.videoProgress.filter((vp) => vp.lessonId === l.id);
    const qaRows = db.quizAttempts.filter((qa) => qa.lessonId === l.id);

    const viewersCount = new Set(vpRows.map((vp) => vp.userId)).size;
    const videosCompleted = new Set(vpRows.filter((vp) => vp.completed).map((vp) => vp.userId)).size;
    const quizzesPassed = new Set(qaRows.filter((qa) => qa.passed).map((qa) => qa.userId)).size;

    const avgScorePercent =
      qaRows.length > 0
        ? Math.round((qaRows.reduce((sum, qa) => sum + Number(qa.scorePercent || 0), 0) / qaRows.length) * 10) / 10
        : null;
    const avgQuizSeconds =
      qaRows.length > 0
        ? Math.round(qaRows.reduce((sum, qa) => sum + Number(qa.durationSeconds || 0), 0) / qaRows.length)
        : null;

    return {
      lesson_id: l.id,
      lecture_number: l.lectureNumber ?? 1,
      title_ar: l.title?.ar || '',
      viewers_count: viewersCount,
      videos_completed: videosCompleted,
      quizzes_passed: quizzesPassed,
      avg_score_percent: avgScorePercent,
      avg_quiz_seconds: avgQuizSeconds,
    };
  });

  const roleBreakdown = {};
  for (const u of db.users) {
    roleBreakdown[u.role] = (roleBreakdown[u.role] || 0) + 1;
  }

  return {
    engine: 'JavaScript Analytics Fallback (Serverless)',
    databaseFile: IS_VERCEL ? '/tmp/miraj-data/platform-db.json' : 'data/platform-db.json',
    totalEvents: db.activityLogs.length,
    roleBreakdown,
    lessonStats,
    sync: {
      synced: false,
      databasePath: IS_VERCEL ? '/tmp/miraj-data/platform-db.json' : 'data/platform-db.json',
      mode: 'serverless-js-fallback',
    },
  };
}

// Python 3 + SQLite3 relational report bridge (with pure-JS fallback on serverless hosts)
app.get('/api/monitor/sql-report', requireAuth, requireRole(['monitor', 'admin']), (_req, res) => {
  if (IS_VERCEL) {
    res.json(buildJsSqlReport());
    return;
  }
  const scriptPath = path.resolve(__dirname, 'backend', 'python_sql_bridge.py');
  execFile(
    'python3',
    [scriptPath, 'report'],
    { timeout: 10000, maxBuffer: 1024 * 1024, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } },
    (err, stdout) => {
      if (err) {
        res.json(buildJsSqlReport());
        return;
      }
      try {
        res.json(JSON.parse(stdout));
      } catch {
        res.json(buildJsSqlReport());
      }
    }
  );
});

// Safe File Upload for PDFs, Images, Videos, and Audio
app.post('/api/editor/upload', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const rawName = sanitizeText(req.body?.filename, 140) || 'file';
  const mimeType = sanitizeText(req.body?.mimeType, 80).toLowerCase();
  const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';

  const rule = ALLOWED_UPLOAD_TYPES[mimeType];
  if (!rule) {
    res.status(400).json({
      error: 'نوع الملف غير مدعوم. الأنواع المسموحة: PDF, PNG, JPG, WEBP, GIF, MP4, WEBM, MP3, WAV',
    });
    return;
  }
  if (!dataBase64) {
    res.status(400).json({ error: 'محتوى الملف فارغ.' });
    return;
  }

  const base64Clean = dataBase64.includes(',') ? dataBase64.split(',').pop() : dataBase64;
  const buffer = Buffer.from(base64Clean || '', 'base64');
  const maxBytes = 20 * 1024 * 1024;
  if (buffer.length === 0 || buffer.length > maxBytes) {
    res.status(400).json({ error: 'حجم الملف يجب أن يكون أقل من 20 ميجابايت.' });
    return;
  }

  const storedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${rule.ext}`;
  try {
    if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOADS_DIR, storedName), buffer);
  } catch (err) {
    console.error('Upload write failed:', err?.message || err);
    res.status(500).json({ error: 'تعذر حفظ الملف على الخادم حالياً.' });
    return;
  }

  res.status(201).json({
    file: {
      id: generateId('att'),
      name: rawName,
      type: rule.kind === 'video' ? 'video' : rule.kind,
      url: `/uploads/${storedName}`,
      sizeBytes: buffer.length,
      uploadedAt: new Date().toISOString(),
    },
  });
});

// Editor: Categories CRUD
app.post('/api/editor/categories', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const cat = {
    id: generateId('cat'),
    order: Number.isFinite(Number(req.body?.order)) ? Number(req.body.order) : db.categories.length + 1,
    title: sanitizeLocalized(req.body?.title, 'مسار جديد'),
    description: sanitizeLocalized(req.body?.description, ''),
    imageUrl: safeUrl(req.body?.imageUrl) || '/src/assets/images/track_foundations_1798577945595.jpg',
    hidden: Boolean(req.body?.hidden),
  };
  db.categories.push(cat);
  const meta = touchCurriculumVersion();
  saveDb(db);
  res.status(201).json({ category: cat, curriculumVersion: meta.curriculumVersion });
});

app.put('/api/editor/categories/:id', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const cat = db.categories.find((c) => c.id === req.params.id);
  if (!cat) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }
  if (req.body?.title !== undefined) cat.title = sanitizeLocalized(req.body.title, cat.title.ar);
  if (req.body?.description !== undefined) cat.description = sanitizeLocalized(req.body.description, cat.description.ar);
  if (req.body?.imageUrl !== undefined) cat.imageUrl = safeUrl(req.body.imageUrl) || cat.imageUrl;
  if (req.body?.order !== undefined && Number.isFinite(Number(req.body.order))) cat.order = Number(req.body.order);
  if (req.body?.hidden !== undefined) cat.hidden = Boolean(req.body.hidden);
  const meta = touchCurriculumVersion();
  saveDb(db);
  res.json({ category: cat, curriculumVersion: meta.curriculumVersion });
});

app.delete('/api/editor/categories/:id', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const id = req.params.id;
  if (!db.categories.some((c) => c.id === id)) {
    res.status(404).json({ error: 'المسار غير موجود.' });
    return;
  }
  db.categories = db.categories.filter((c) => c.id !== id);
  db.lessons = db.lessons.filter((l) => l.categoryId !== id);
  const meta = touchCurriculumVersion();
  saveDb(db);
  res.json({ ok: true, curriculumVersion: meta.curriculumVersion });
});

// Editor & Admin: Customize platform branding (logo, hero image, headings, texts, colors)
app.put('/api/editor/branding', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  if (!db.settings || typeof db.settings !== 'object') {
    db.settings = createInitialDb().settings;
  }
  const body = req.body || {};
  if (body.platformNameAr !== undefined) {
    db.settings.platformNameAr = sanitizeText(body.platformNameAr, 120) || db.settings.platformNameAr;
  }
  if (body.platformNameEn !== undefined) {
    db.settings.platformNameEn = sanitizeText(body.platformNameEn, 120) || db.settings.platformNameEn;
  }
  if (body.platformNameEs !== undefined) {
    db.settings.platformNameEs = sanitizeText(body.platformNameEs, 120) || db.settings.platformNameEs;
  }
  if (body.branding && typeof body.branding === 'object') {
    db.settings.branding = mergeBranding(db.settings.branding, body.branding);
  }
  const meta = touchCurriculumVersion();
  saveDb(db);
  res.json({ settings: db.settings, curriculumVersion: meta.curriculumVersion });
});

app.post('/api/editor/branding/reset', requireAuth, requireRole(['editor', 'admin']), (_req, res) => {
  if (!db.settings || typeof db.settings !== 'object') {
    db.settings = createInitialDb().settings;
  }
  db.settings.platformNameAr = 'منصة مِعراج للتعلّم المفتوح';
  db.settings.platformNameEn = 'Miraj Open Academy';
  db.settings.platformNameEs = 'Academia Abierta Miraj';
  db.settings.branding = createDefaultBranding();
  const meta = touchCurriculumVersion();
  saveDb(db);
  res.json({ settings: db.settings, curriculumVersion: meta.curriculumVersion });
});

function sanitizeQuestions(rawQuestions) {
  if (!Array.isArray(rawQuestions)) return [];
  return rawQuestions.slice(0, 50).map((raw, idx) => {
    const q = typeof raw === 'object' && raw !== null ? raw : {};
    const type = q.type === 'tf' ? 'tf' : 'mcq';
    const rawOpts = Array.isArray(q.options) ? q.options : [];
    const options =
      type === 'tf'
        ? [
            { ar: 'صحيح', en: 'True', es: 'Verdadero' },
            { ar: 'خطأ', en: 'False', es: 'Falso' },
          ]
        : rawOpts.slice(0, 6).map((opt, oi) => sanitizeLocalized(opt, `خيار ${oi + 1}`));
    const correctIndex = Math.max(0, Math.min(options.length - 1, Number(q.correctIndex) || 0));
    return {
      id: sanitizeText(q.id, 60) || `q-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
      type,
      prompt: sanitizeLocalized(q.prompt, `سؤال ${idx + 1}`),
      options,
      correctIndex,
      explanation: sanitizeLocalized(q.explanation, ''),
    };
  });
}

// Editor: Lessons CRUD (auto-normalizes YouTube, Google Drive, Vimeo, and direct video links)
app.post('/api/editor/lessons', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const categoryId = sanitizeText(req.body?.categoryId, 80);
  if (!db.categories.some((c) => c.id === categoryId)) {
    res.status(400).json({ error: 'Valid category is required.' });
    return;
  }
  const normalized =
    req.body?.videoType === 'auto' || req.body?.videoUrl
      ? normalizeVideoUrl(req.body?.videoUrl)
      : { videoType: req.body?.videoType === 'embed' ? 'embed' : 'direct', videoUrl: safeUrl(req.body?.videoUrl) };

  const lesson = {
    id: generateId('les'),
    categoryId,
    order: Number.isFinite(Number(req.body?.order)) ? Number(req.body.order) : db.lessons.length + 1,
    lectureNumber: Number.isFinite(Number(req.body?.lectureNumber)) ? Number(req.body.lectureNumber) : db.lessons.length + 1,
    title: sanitizeLocalized(req.body?.title, 'درس جديد'),
    description: sanitizeLocalized(req.body?.description, ''),
    durationSeconds: Math.max(10, Number(req.body?.durationSeconds) || 45),
    videoType: req.body?.videoType === 'direct' && normalized.videoUrl.startsWith('/') ? 'direct' : normalized.videoType,
    videoUrl: normalized.videoUrl,
    downloadable: req.body?.downloadable !== false,
    watchThresholdPercent: Math.max(10, Math.min(100, Number(req.body?.watchThresholdPercent) || db.settings.defaultWatchThresholdPercent)),
    hidden: Boolean(req.body?.hidden),
    attachments: sanitizeAttachments(req.body?.attachments),
    quizTitle: sanitizeLocalized(req.body?.quizTitle, 'اختبار الدرس'),
    quizType: req.body?.quizType === 'google_form' ? 'google_form' : 'internal',
    googleFormUrl: safeUrl(req.body?.googleFormUrl),
    passScorePercent: Math.max(1, Math.min(100, Number(req.body?.passScorePercent) || 60)),
    questions: sanitizeQuestions(req.body?.questions),
  };
  db.lessons.push(lesson);
  const meta = touchCurriculumVersion();
  saveDb(db);
  res.status(201).json({ lesson, curriculumVersion: meta.curriculumVersion });
});

app.put('/api/editor/lessons/:id', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const lesson = db.lessons.find((l) => l.id === req.params.id);
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }
  if (req.body?.categoryId !== undefined && db.categories.some((c) => c.id === req.body.categoryId)) {
    lesson.categoryId = req.body.categoryId;
  }
  if (req.body?.order !== undefined && Number.isFinite(Number(req.body.order))) lesson.order = Number(req.body.order);
  if (req.body?.lectureNumber !== undefined && Number.isFinite(Number(req.body.lectureNumber))) {
    lesson.lectureNumber = Number(req.body.lectureNumber);
  }
  if (req.body?.title !== undefined) lesson.title = sanitizeLocalized(req.body.title, lesson.title.ar);
  if (req.body?.description !== undefined) lesson.description = sanitizeLocalized(req.body.description, lesson.description.ar);
  if (req.body?.durationSeconds !== undefined) lesson.durationSeconds = Math.max(10, Number(req.body.durationSeconds) || lesson.durationSeconds);
  if (req.body?.videoUrl !== undefined) {
    const normalized = normalizeVideoUrl(req.body.videoUrl);
    lesson.videoUrl = normalized.videoUrl;
    lesson.videoType = normalized.videoType;
  } else if (req.body?.videoType !== undefined) {
    lesson.videoType = req.body.videoType === 'embed' ? 'embed' : 'direct';
  }
  if (req.body?.downloadable !== undefined) lesson.downloadable = Boolean(req.body.downloadable);
  if (req.body?.watchThresholdPercent !== undefined) {
    lesson.watchThresholdPercent = Math.max(10, Math.min(100, Number(req.body.watchThresholdPercent) || 70));
  }
  if (req.body?.hidden !== undefined) lesson.hidden = Boolean(req.body.hidden);
  if (req.body?.attachments !== undefined) lesson.attachments = sanitizeAttachments(req.body.attachments);
  if (req.body?.quizTitle !== undefined) lesson.quizTitle = sanitizeLocalized(req.body.quizTitle, lesson.quizTitle.ar);
  if (req.body?.quizType !== undefined) lesson.quizType = req.body.quizType === 'google_form' ? 'google_form' : 'internal';
  if (req.body?.googleFormUrl !== undefined) lesson.googleFormUrl = safeUrl(req.body.googleFormUrl);
  if (req.body?.passScorePercent !== undefined) {
    lesson.passScorePercent = Math.max(1, Math.min(100, Number(req.body.passScorePercent) || 60));
  }
  if (req.body?.questions !== undefined) lesson.questions = sanitizeQuestions(req.body.questions);

  const meta = touchCurriculumVersion();
  saveDb(db);
  res.json({ lesson, curriculumVersion: meta.curriculumVersion });
});

app.delete('/api/editor/lessons/:id', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const id = req.params.id;
  if (!db.lessons.some((l) => l.id === id)) {
    res.status(404).json({ error: 'الدرس غير موجود.' });
    return;
  }
  db.lessons = db.lessons.filter((l) => l.id !== id);
  db.videoProgress = db.videoProgress.filter((vp) => vp.lessonId !== id);
  db.quizAttempts = db.quizAttempts.filter((qa) => qa.lessonId !== id);
  const meta = touchCurriculumVersion();
  saveDb(db);
  res.json({ ok: true, curriculumVersion: meta.curriculumVersion });
});

// Admin: Users & Codes
app.get('/api/admin/users', requireAuth, requireRole(['admin']), (_req, res) => {
  res.json({ users: db.users.map(publicUser) });
});

app.post('/api/admin/users', requireAuth, requireRole(['admin']), (req, res) => {
  const name = sanitizeText(req.body?.name, 120);
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  const role = ['student', 'monitor', 'editor', 'admin'].includes(req.body?.role) ? req.body.role : 'student';
  const password = typeof req.body?.password === 'string' && req.body.password.length >= 4 ? req.body.password : '123456';
  let accessCode = sanitizeText(req.body?.accessCode, 32).toUpperCase() || generateAccessCode(role);

  if (!name || !email || !email.includes('@')) {
    res.status(400).json({ error: 'الاسم والبريد الإلكتروني مطلوبان.' });
    return;
  }
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'البريد الإلكتروني مستخدم بالفعل.' });
    return;
  }
  if (db.users.some((u) => u.accessCode.toUpperCase() === accessCode)) {
    accessCode = generateAccessCode(role);
  }
  const { hash, salt } = hashPassword(password);
  const user = {
    id: generateId('usr'),
    name,
    email,
    accessCode,
    passwordHash: hash,
    passwordSalt: salt,
    role,
    active: true,
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
  };
  db.users.push(user);
  // Keep student allowlist in sync when admin adds a student manually
  if (user.role === 'student') {
    const normCode = normalizeCode(user.accessCode);
    const normEmail = normalizeEmail(user.email);
    const existingAlw = db.approvedStudents.find(
      (s) => normalizeCode(s.code) === normCode || normalizeEmail(s.email) === normEmail
    );
    const nowIso = new Date().toISOString();
    if (existingAlw) {
      existingAlw.code = normCode;
      existingAlw.email = normEmail;
      existingAlw.name = user.name;
      existingAlw.updatedAt = nowIso;
    } else {
      db.approvedStudents.push({
        id: generateId('alw'),
        code: normCode,
        email: normEmail,
        name: user.name,
        sourceSheet: 'إضافة من المدير',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }
  saveDb(db);
  res.status(201).json({ user: publicUser(user) });
});

app.put('/api/admin/users/:id', requireAuth, requireRole(['admin']), (req, res) => {
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (req.body?.name !== undefined) user.name = sanitizeText(req.body.name, 120) || user.name;
  if (req.body?.role !== undefined && ['student', 'monitor', 'editor', 'admin'].includes(req.body.role)) {
    user.role = req.body.role;
  }
  if (req.body?.active !== undefined) user.active = Boolean(req.body.active);
  if (req.body?.accessCode !== undefined) {
    const newCode = sanitizeText(req.body.accessCode, 32).toUpperCase();
    if (newCode && !db.users.some((u) => u.id !== user.id && u.accessCode.toUpperCase() === newCode)) {
      user.accessCode = newCode;
    }
  }
  if (req.body?.newPassword !== undefined && req.body?.newPassword !== '') {
    const newPass = typeof req.body.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (newPass.length < 3) {
      res.status(400).json({ error: 'كلمة السر الجديدة يجب ألا تقل عن 3 أحرف أو أرقام.' });
      return;
    }
    const { hash, salt } = hashPassword(newPass);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.hasCustomPassword = true;
  }
  saveDb(db);
  res.json({ user: publicUser(user) });
});

app.delete('/api/admin/users/:id', requireAuth, requireRole(['admin']), (req, res) => {
  if (req.currentUser?.id === req.params.id) {
    res.status(400).json({ error: 'لا يمكنك حذف حساب المدير النشط حالياً.' });
    return;
  }
  db.users = db.users.filter((u) => u.id !== req.params.id);
  db.sessions = db.sessions.filter((s) => s.userId !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

// Admin: Google Sheets & Settings
app.get('/api/admin/sheets', requireAuth, requireRole(['admin']), (_req, res) => {
  res.json({
    sheetsConfig: db.sheetsConfig,
    settings: db.settings,
    unsyncedCount: db.activityLogs.filter((l) => !l.syncedToSheet).length,
  });
});

app.put('/api/admin/sheets', requireAuth, requireRole(['admin']), (req, res) => {
  if (req.body?.webhookUrl !== undefined) {
    db.sheetsConfig.webhookUrl = req.body.webhookUrl ? safeUrl(req.body.webhookUrl) : '';
  }
  if (req.body?.spreadsheetUrl !== undefined) {
    db.sheetsConfig.spreadsheetUrl = req.body.spreadsheetUrl ? safeUrl(req.body.spreadsheetUrl) : '';
  }
  if (req.body?.autoSync !== undefined) {
    db.sheetsConfig.autoSync = Boolean(req.body.autoSync);
  }
  if (req.body?.settings && typeof req.body.settings === 'object') {
    const s = req.body.settings;
    if (s.platformNameAr !== undefined) db.settings.platformNameAr = sanitizeText(s.platformNameAr, 100) || db.settings.platformNameAr;
    if (s.platformNameEn !== undefined) db.settings.platformNameEn = sanitizeText(s.platformNameEn, 100) || db.settings.platformNameEn;
    if (s.platformNameEs !== undefined) db.settings.platformNameEs = sanitizeText(s.platformNameEs, 100) || db.settings.platformNameEs;
    if (s.defaultWatchThresholdPercent !== undefined) {
      db.settings.defaultWatchThresholdPercent = Math.max(10, Math.min(100, Number(s.defaultWatchThresholdPercent) || 70));
    }
    if (s.allowSelfRegistration !== undefined) db.settings.allowSelfRegistration = Boolean(s.allowSelfRegistration);
    if (s.allowCodeOnlyLogin !== undefined) db.settings.allowCodeOnlyLogin = Boolean(s.allowCodeOnlyLogin);
    if (s.requireApprovedStudentCode !== undefined) {
      db.settings.requireApprovedStudentCode = Boolean(s.requireApprovedStudentCode);
    }
    if (s.googleClientId !== undefined) {
      db.settings.googleClientId = sanitizeText(s.googleClientId, 200);
    }
  }
  const meta = touchCurriculumVersion();
  saveDb(db);
  res.json({ sheetsConfig: db.sheetsConfig, settings: db.settings, curriculumVersion: meta.curriculumVersion });
});

// Admin: Update shared role passcodes (Monitor / Editor / Admin)
app.put('/api/admin/role-passcodes', requireAuth, requireRole(['admin']), (req, res) => {
  if (!db.rolePasscodes || typeof db.rolePasscodes !== 'object') {
    db.rolePasscodes = createDefaultRolePasscodes();
  }
  const updates = [];
  for (const role of ['monitor', 'editor', 'admin']) {
    const val = normalizePasscodeDigits(typeof req.body?.[role] === 'string' ? req.body[role] : '');
    if (val) {
      if (val.length < 3) {
        res.status(400).json({ error: `كلمة مرور صلاحية (${role}) يجب ألا تقل عن 3 أحرف أو أرقام.` });
        return;
      }
      db.rolePasscodes[role] = hashPassword(val);
      updates.push(role);
    }
  }
  if (updates.length === 0) {
    res.status(400).json({ error: 'أدخل كلمة مرور جديدة واحدة على الأقل.' });
    return;
  }
  saveDb(db);
  res.json({ ok: true, updated: updates });
});

// Editor & Admin: Approved Students Allowlist (Excel .xlsx / .xls / .csv)
app.get('/api/editor/approved-students', requireAuth, requireRole(['editor', 'admin']), (_req, res) => {
  const list = (db.approvedStudents || []).map((row) => {
    const linked = db.users.find(
      (u) => normalizeCode(u.accessCode) === normalizeCode(row.code) || normalizeEmail(u.email) === normalizeEmail(row.email)
    );
    return {
      ...row,
      registered: Boolean(linked),
      hasCustomPassword: Boolean(linked && linked.hasCustomPassword !== false),
      lastLoginAt: linked?.lastLoginAt || null,
    };
  });
  res.json({
    students: list,
    requireApprovedStudentCode: db.settings.requireApprovedStudentCode !== false,
    stats: {
      totalApproved: list.length,
      registeredCount: list.filter((s) => s.registered).length,
      activatedCount: list.filter((s) => s.hasCustomPassword).length,
    },
  });
});

app.get('/api/editor/approved-students/template.xlsx', requireAuth, requireRole(['editor', 'admin']), (_req, res) => {
  const rows = [
    { 'اسم الطالب': 'أحمد علي', 'كود الطالب': 'STU-2001', 'البريد الإلكتروني': 'ahmed@gmail.com', 'كلمة السر': 'pass2001' },
    { 'اسم الطالب': 'منى سالم', 'كود الطالب': 'STU-2002', 'البريد الإلكتروني': 'mona@gmail.com', 'كلمة السر': 'pass2002' },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'ApprovedStudents');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="Miraj-Students-Template.xlsx"');
  res.send(buf);
});

app.post('/api/editor/approved-students/upload', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const filename = sanitizeText(req.body?.filename, 140) || 'students.xlsx';
  const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
  const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';

  const ext = path.extname(filename).toLowerCase();
  if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
    res.status(400).json({ error: 'صيغة الملف غير مدعومة. ارفع ملف Excel (.xlsx أو .xls) أو ملف CSV.' });
    return;
  }
  if (!dataBase64) {
    res.status(400).json({ error: 'محتوى الملف فارغ.' });
    return;
  }

  const base64Clean = dataBase64.includes(',') ? dataBase64.split(',').pop() : dataBase64;
  let buffer;
  try {
    buffer = Buffer.from(base64Clean, 'base64');
  } catch {
    res.status(400).json({ error: 'تعذّر قراءة بيانات الملف.' });
    return;
  }
  if (buffer.length > 10 * 1024 * 1024) {
    res.status(400).json({ error: 'حجم شيت الإكسل يجب ألا يتجاوز 10 ميجابايت.' });
    return;
  }

  let parsed;
  try {
    parsed = parseApprovedSpreadsheetRows(buffer, filename);
  } catch {
    res.status(400).json({ error: 'تعذّر تحليل ملف الإكسل. تأكد أنه ملف .xlsx أو .xls أو .csv صالح.' });
    return;
  }

  if (parsed.rows.length === 0) {
    res.status(400).json({
      error: 'لم يتم العثور على صفوف صالحة تحتوي على كود وبريد إلكتروني صحيح.',
      skipped: parsed.skipped,
    });
    return;
  }

  const now = new Date().toISOString();
  let added = 0;
  let updated = 0;

  if (mode === 'replace') {
    const dedup = new Map();
    for (const r of parsed.rows) {
      dedup.set(r.code, {
        id: generateId('alw'),
        code: r.code,
        email: r.email,
        name: r.name,
        sourceSheet: filename,
        createdAt: now,
        updatedAt: now,
      });
    }
    db.approvedStudents = Array.from(dedup.values());
    added = db.approvedStudents.length;
  } else {
    if (!Array.isArray(db.approvedStudents)) db.approvedStudents = [];
    for (const r of parsed.rows) {
      const idx = db.approvedStudents.findIndex(
        (s) => normalizeCode(s.code) === r.code || normalizeEmail(s.email) === r.email
      );
      if (idx >= 0) {
        db.approvedStudents[idx] = {
          ...db.approvedStudents[idx],
          code: r.code,
          email: r.email,
          name: r.name,
          sourceSheet: filename,
          updatedAt: now,
        };
        updated += 1;
      } else {
        db.approvedStudents.push({
          id: generateId('alw'),
          code: r.code,
          email: r.email,
          name: r.name,
          sourceSheet: filename,
          createdAt: now,
          updatedAt: now,
        });
        added += 1;
      }
    }
  }

  // Sync matching student user accounts and apply optional password column from Excel
  for (const r of parsed.rows) {
    const linked = db.users.find(
      (u) => u.role === 'student' && (normalizeCode(u.accessCode) === r.code || normalizeEmail(u.email) === r.email)
    );
    if (linked) {
      linked.email = r.email;
      linked.accessCode = r.code;
      if (r.name) linked.name = r.name;
      if (r.password) {
        const { hash, salt } = hashPassword(r.password);
        linked.passwordHash = hash;
        linked.passwordSalt = salt;
        linked.hasCustomPassword = true;
      }
    } else if (r.password) {
      const { hash, salt } = hashPassword(r.password);
      db.users.push({
        id: generateId('usr'),
        name: r.name,
        email: r.email,
        accessCode: r.code,
        passwordHash: hash,
        passwordSalt: salt,
        hasCustomPassword: true,
        role: 'student',
        active: true,
        createdAt: now,
        lastLoginAt: null,
      });
    }
  }

  db.settings.requireApprovedStudentCode = true;
  saveDb(db);

  res.status(200).json({
    ok: true,
    mode,
    added,
    updated,
    skipped: parsed.skipped,
    detectedColumns: parsed.detectedColumns,
    totalApproved: db.approvedStudents.length,
  });
});

app.post('/api/editor/approved-students', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const code = extractCodeFromCell(req.body?.code);
  const email = extractEmailFromCell(req.body?.email) || normalizeEmail(req.body?.email);
  const name = sanitizeText(stripBidi(req.body?.name), 120) || email.split('@')[0];

  if (!code) {
    res.status(400).json({ error: 'يرجى إدخال كود الطالب.' });
    return;
  }
  if (!email || !isValidEmail(email)) {
    res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' });
    return;
  }

  if (!Array.isArray(db.approvedStudents)) db.approvedStudents = [];
  const now = new Date().toISOString();
  const existing = db.approvedStudents.find(
    (s) => normalizeCode(s.code) === code || normalizeEmail(s.email) === email
  );
  if (existing) {
    existing.code = code;
    existing.email = email;
    existing.name = name || existing.name;
    existing.sourceSheet = 'إضافة يدوية';
    existing.updatedAt = now;
    const linked = db.users.find(
      (u) => u.role === 'student' && (normalizeCode(u.accessCode) === code || normalizeEmail(u.email) === email)
    );
    if (linked) {
      linked.email = email;
      linked.accessCode = code;
      if (name) linked.name = name;
    }
    saveDb(db);
    res.json({ student: existing, updated: true });
    return;
  }
  const row = {
    id: generateId('alw'),
    code,
    email,
    name,
    sourceSheet: 'إضافة يدوية',
    createdAt: now,
    updatedAt: now,
  };
  db.approvedStudents.push(row);
  saveDb(db);
  res.status(201).json({ student: row, updated: false });
});

app.put('/api/editor/approved-students/settings', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  if (req.body?.requireApprovedStudentCode !== undefined) {
    db.settings.requireApprovedStudentCode = Boolean(req.body.requireApprovedStudentCode);
  }
  saveDb(db);
  res.json({ requireApprovedStudentCode: db.settings.requireApprovedStudentCode });
});

app.delete('/api/editor/approved-students/:id', requireAuth, requireRole(['editor', 'admin']), (req, res) => {
  const before = (db.approvedStudents || []).length;
  db.approvedStudents = (db.approvedStudents || []).filter((s) => s.id !== req.params.id);
  if (db.approvedStudents.length === before) {
    res.status(404).json({ error: 'الطالب غير موجود في القائمة المعتمدة.' });
    return;
  }
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/admin/sheets/test', requireAuth, requireRole(['admin']), async (req, res) => {
  const user = req.currentUser;
  const testLog = {
    id: 'test-row',
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    accessCode: user.accessCode,
    eventType: 'login',
    lessonId: null,
    lessonTitle: 'اختبار الاتصال مع Google Sheets',
    quizTitle: 'Miraj Connection Test',
    scorePercent: 100,
    durationSeconds: 0,
    timestamp: new Date().toISOString(),
    dayLabel: formatDayLabel(new Date().toISOString()),
    syncedToSheet: false,
  };
  const result = await pushRowToSheets([testLog]);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/monitor/sheets/sync-all', requireAuth, requireRole(['monitor', 'admin']), async (_req, res) => {
  const unsynced = db.activityLogs.filter((l) => !l.syncedToSheet).slice(0, 100);
  if (unsynced.length === 0) {
    res.json({ ok: true, message: 'جميع السجلات متزامنة بالفعل.', syncedCount: 0 });
    return;
  }
  const result = await pushRowToSheets(unsynced);
  res.status(result.ok ? 200 : 400).json({ ...result, syncedCount: result.ok ? unsynced.length : 0 });
});

// Return JSON 404 for unknown API routes instead of SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'المسار المطلوب غير موجود.' });
});

// Return clean JSON errors (e.g., invalid JSON body or file too large)
app.use((err, _req, res, next) => {
  if (!err) return next();
  if (err.type === 'entity.too.large') {
    res.status(413).json({ error: 'حجم البيانات المرسلة أكبر من الحد المسموح به (20 ميجابايت).' });
    return;
  }
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    res.status(400).json({ error: 'صيغة البيانات المرسلة غير صالحة.' });
    return;
  }
  console.error('Unhandled API error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'حدث خطأ داخلي في الخادم.' });
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Miraj Open Academy (JavaScript + Python/SQL) running on http://localhost:${PORT}`);
  });
}

export default app;

if (!IS_VERCEL) {
  startServer().catch((err) => {
    console.error('Server failed to start:', err);
    process.exit(1);
  });
}
