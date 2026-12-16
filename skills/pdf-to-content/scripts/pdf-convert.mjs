#!/usr/bin/env node
/**
 * Generic, Token-Saving 2-Stage PDF -> Structured Content CLI
 * Part of the global Antigravity `swe-assist` plugin (`pdf-to-content` skill).
 *
 * Step 1 (0 tokens):
 *   - Optional local OCR via `ocrmypdf` (--ocr) for scanned/image-only PDFs.
 *   - Page-by-page text extraction with pdfjs-dist.
 *   - Strips repeated headers/footers, page numbers, copyright boilerplate, and TOC pages.
 *   - Auto-splits into Chapter / Unit / Lesson / Module / Topic chunks (or --single / --pages).
 *   - Saves cleaned text into <cwd>/.pdf-cache/<slug>/unit-XX.txt and prints token estimates.
 *
 * Step 2 (Minimal tokens):
 *   - Sends budgeted text to Gemini API with strict JSON Schema (--schema) + system prompt (--prompt).
 *   - Automatically falls back to --fallback-model on 503 demand spikes.
 *   - Caches raw LLM JSON by content hash in <cwd>/.pdf-cache/<slug>/llm-<hash>.json (0 tokens on re-run).
 *   - Writes structured output JSON files to --out <dir> (default: <cwd>/.pdf-cache/generated).
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { GoogleGenAI } from '@google/genai';

const CWD = process.cwd();
const CACHE_DIR = path.join(CWD, '.pdf-cache');

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const DEFAULT_MAX_CHARS = 12000;
const DEFAULT_MIN_CHARS = 1200;
const DEFAULT_DELAY_MS = 1200;

function loadEnvFiles() {
  for (const name of ['.env.local', '.env']) {
    const p = path.join(CWD, name);
    if (!fs.existsSync(p)) continue;
    const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const key = m[1];
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  }
}
loadEnvFiles();

function parsePageRanges(spec) {
  const set = new Set();
  for (const part of spec.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) continue;
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    for (let p = Math.min(start, end); p <= Math.max(start, end); p++) {
      if (p >= 1) set.add(p);
    }
  }
  return set.size > 0 ? Array.from(set).sort((a, b) => a - b) : null;
}

function parseArgs(argv) {
  const opts = {
    inputs: [],
    dryRun: false,
    ocr: false,
    single: false,
    force: false,
    pages: null,
    units: null,
    schemaPath: null,
    promptPath: null,
    outDir: path.join(CACHE_DIR, 'generated'),
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    fallbackModel: process.env.GEMINI_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL,
    maxChars: DEFAULT_MAX_CHARS,
    minChars: DEFAULT_MIN_CHARS,
    delayMs: DEFAULT_DELAY_MS,
    limit: Infinity,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--dry-run' || arg === '--extract-only') opts.dryRun = true;
    else if (arg === '--ocr') opts.ocr = true;
    else if (arg === '--single') opts.single = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--pages' && argv[i + 1]) opts.pages = parsePageRanges(argv[++i]);
    else if (arg === '--unit' && argv[i + 1]) {
      opts.units = argv[++i]
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
    } else if (arg === '--schema' && argv[i + 1]) opts.schemaPath = path.resolve(CWD, argv[++i]);
    else if (arg === '--prompt' && argv[i + 1]) opts.promptPath = path.resolve(CWD, argv[++i]);
    else if (arg === '--out' && argv[i + 1]) opts.outDir = path.resolve(CWD, argv[++i]);
    else if (arg === '--model' && argv[i + 1]) opts.model = argv[++i];
    else if (arg === '--fallback-model' && argv[i + 1]) opts.fallbackModel = argv[++i];
    else if (arg === '--max-chars' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 1000) opts.maxChars = n;
    } else if (arg === '--min-chars' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 0) opts.minChars = n;
    } else if (arg === '--delay' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 0) opts.delayMs = n;
    } else if (arg === '--limit' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 1) opts.limit = n;
    } else if (!arg.startsWith('--')) {
      opts.inputs.push(arg);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`
PDF to Content — Global Reusable Token-Saving Converter

Usage:
  node pdf-convert.mjs <pdf-file-or-dir> [options]

Options:
  --dry-run, --extract-only   Extract, clean, detect units, and print token estimates (0 API calls)
  --ocr                       Auto-OCR scanned PDFs locally with ocrmypdf into .pdf-cache/ocr/
  --pages <ranges>            1-indexed page ranges, e.g. --pages 10-35,50-65
  --single                    Treat entire PDF/range as 1 unit (skip chapter/unit splitting)
  --unit <indices>            Only process specific detected unit numbers, e.g. --unit 1,2,3
  --schema <path.json>        JSON Schema file for structured Gemini output (required unless --dry-run)
  --prompt <path.txt>         System prompt file (optional; sensible default provided)
  --out <dir>                 Output directory for generated JSON files (default: ./.pdf-cache/generated)
  --model <name>              Primary Gemini model (default: ${DEFAULT_MODEL})
  --fallback-model <name>     Fallback Gemini model on 503 spikes (default: ${DEFAULT_FALLBACK_MODEL})
  --max-chars <n>             Max cleaned chars per unit sent to LLM (default: ${DEFAULT_MAX_CHARS})
  --min-chars <n>             Skip sections shorter than <n> chars (default: ${DEFAULT_MIN_CHARS})
  --limit <n>                 Max units to generate in this run
  --delay <ms>                Delay between API calls (default: ${DEFAULT_DELAY_MS})
  --force                     Ignore local LLM cache and regenerate
  -h, --help                  Show this help
`);
}

function slugify(str) {
  return String(str)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 52) || 'doc';
}

function cleanSourceName(filePath) {
  return path
    .basename(filePath, path.extname(filePath))
    .replace(/_39_s/g, "'s")
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

function sha256Short(str) {
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 16);
}

async function extractPdfPages(pdfPath, requestedPages) {
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const totalPages = doc.numPages;

  const pageNumbers = requestedPages
    ? requestedPages.filter((p) => p >= 1 && p <= totalPages)
    : Array.from({ length: totalPages }, (_, idx) => idx + 1);

  const pages = [];
  for (const pageNum of pageNumbers) {
    const page = await doc.getPage(pageNum);
    const textContent = await page.getTextContent();

    const lineBuckets = new Map();
    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      if (!str || !str.trim()) continue;
      const x = item.transform?.[4] ?? 0;
      const y = Math.round((item.transform?.[5] ?? 0) / 3) * 3;
      if (!lineBuckets.has(y)) lineBuckets.set(y, []);
      lineBuckets.get(y).push({ x, str });
    }

    const sortedYs = Array.from(lineBuckets.keys()).sort((a, b) => b - a);
    const lines = sortedYs
      .map((y) => {
        const parts = lineBuckets.get(y).sort((a, b) => a.x - b.x);
        return parts
          .map((p) => p.str)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
      })
      .filter(Boolean);

    pages.push({ pageNum, lines });
    page.cleanup();
  }

  await doc.destroy();
  return { totalPages, pages };
}

function cleanPages(pages) {
  const linePageCounts = new Map();
  for (const page of pages) {
    const uniqueLines = new Set(page.lines.map((l) => l.toLowerCase()));
    for (const l of uniqueLines) {
      linePageCounts.set(l, (linePageCounts.get(l) || 0) + 1);
    }
  }

  const repeatThreshold = pages.length >= 4 ? Math.max(3, Math.floor(pages.length * 0.35)) : Infinity;

  return pages.map((page) => {
    const cleanedLines = page.lines.filter((line) => {
      const lower = line.toLowerCase();
      if ((linePageCounts.get(lower) || 0) >= repeatThreshold && line.length < 90) return false;
      if (/^(\d{1,4}|[ivxlcdm]{1,6}|page\s+\d+)$/i.test(line)) return false;
      if (/^(©|copyright|all rights reserved|isbn|printed in|photocopiable)/i.test(line)) return false;
      if (/^[\s._\-–—•·|*+=/\\()[\]{}:;,]+$/.test(line)) return false;
      return true;
    });

    const text = cleanedLines
      .join('\n')
      .replace(/-\n([a-z])/g, '$1')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return { pageNum: page.pageNum, lines: cleanedLines, text };
  });
}

function isLikelyTocPage(page) {
  const hits = page.lines.filter((l) =>
    /^(chapter|unit|lesson|module|section|part|topic)\s+(\d+|[a-z])\b/i.test(l)
  ).length;
  const dottedRefs = page.lines.filter((l) => /\.{3,}\s*\d+/.test(l)).length;
  return hits >= 3 || dottedRefs >= 4 || /\b(contents|table of contents)\b/i.test(page.lines.slice(0, 5).join(' '));
}

function splitIntoUnits(cleanedPages, sourceTitle, singleMode) {
  const nonEmptyPages = cleanedPages.filter((p) => p.text.length > 0);
  if (nonEmptyPages.length === 0) return [];

  if (singleMode) {
    return [
      {
        index: 1,
        title: sourceTitle,
        startPage: nonEmptyPages[0].pageNum,
        endPage: nonEmptyPages[nonEmptyPages.length - 1].pageNum,
        text: nonEmptyPages.map((p) => p.text).join('\n\n'),
      },
    ];
  }

  const headingRe = /^(?:(chapter|unit|lesson|module|section|topic|part)\s+(\d{1,2})\b[:.\-–—\s]*(.*))$/i;
  const starts = [];
  const seenKeys = new Set();

  for (let i = 0; i < nonEmptyPages.length; i++) {
    const page = nonEmptyPages[i];
    if (isLikelyTocPage(page)) continue;

    const topLines = page.lines.slice(0, 8);
    for (let li = 0; li < topLines.length; li++) {
      const line = topLines[li];
      const match = line.match(headingRe);
      if (match) {
        const label = `${match[1][0].toUpperCase()}${match[1].slice(1).toLowerCase()} ${match[2]}`;
        let subtitle = (match[3] || '').trim();
        if (!subtitle && topLines[li + 1] && topLines[li + 1].length <= 80 && !/^\d+$/.test(topLines[li + 1])) {
          subtitle = topLines[li + 1].trim();
        }
        const fullTitle = subtitle ? `${label}: ${subtitle}` : label;
        const key = label.toLowerCase();
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          starts.push({ pageIdx: i, title: fullTitle });
        }
        break;
      }
    }
  }

  if (starts.length >= 2) {
    const units = [];
    for (let u = 0; u < starts.length; u++) {
      const fromIdx = starts[u].pageIdx;
      const toIdx = u + 1 < starts.length ? starts[u + 1].pageIdx - 1 : nonEmptyPages.length - 1;
      const slice = nonEmptyPages.slice(fromIdx, toIdx + 1);
      const text = slice.map((p) => p.text).join('\n\n').trim();
      if (text.length < 120) continue;
      units.push({
        index: units.length + 1,
        title: starts[u].title,
        startPage: slice[0].pageNum,
        endPage: slice[slice.length - 1].pageNum,
        text,
      });
    }
    if (units.length > 0) return units;
  }

  return [
    {
      index: 1,
      title: sourceTitle,
      startPage: nonEmptyPages[0].pageNum,
      endPage: nonEmptyPages[nonEmptyPages.length - 1].pageNum,
      text: nonEmptyPages.map((p) => p.text).join('\n\n'),
    },
  ];
}

function compactTextForBudget(text, maxChars) {
  if (text.length <= maxChars) return text;
  const headChars = Math.floor(maxChars * 0.75);
  const tailChars = maxChars - headChars - 40;
  return `${text.slice(0, headChars).trim()}\n\n[...middle trimmed to save tokens...]\n\n${text.slice(-tailChars).trim()}`;
}

function runLocalOcr(pdfPath, pdfSlug) {
  const ocrDir = path.join(CACHE_DIR, 'ocr');
  fs.mkdirSync(ocrDir, { recursive: true });
  const ocrOut = path.join(ocrDir, `${pdfSlug}.pdf`);
  if (fs.existsSync(ocrOut)) {
    console.log(`  -> Using cached OCR PDF: ${path.relative(CWD, ocrOut)}`);
    return ocrOut;
  }
  console.log(`  -> Running local ocrmypdf -> ${path.relative(CWD, ocrOut)} (0 API tokens)...`);
  const res = spawnSync(
    'ocrmypdf',
    ['--skip-text', '--optimize', '0', '--language', 'eng', pdfPath, ocrOut],
    { stdio: 'inherit' }
  );
  if (res.status !== 0) {
    throw new Error('ocrmypdf failed. Install it via `brew install ocrmypdf` (macOS) or `apt install ocrmypdf`.');
  }
  return ocrOut;
}

async function callGeminiOnce({ apiKey, model, systemPrompt, userPrompt, schema }) {
  const ai = new GoogleGenAI({ apiKey });
  let rawText = '';
  let usage = null;

  if (ai.interactions && typeof ai.interactions.create === 'function') {
    const interaction = await ai.interactions.create({
      model,
      system_instruction: systemPrompt,
      input: userPrompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    });
    rawText = interaction.output_text || '';
    usage = interaction.usage || null;
  } else {
    const response = await ai.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        responseSchema: schema,
        temperature: 0.3,
      },
    });
    rawText = response.text || '';
    usage = response.usageMetadata || null;
  }

  return { parsed: JSON.parse(rawText), usage };
}

async function generateWithRetryAndFallback({ apiKey, model, fallbackModel, systemPrompt, userPrompt, schema }) {
  const models = fallbackModel && fallbackModel !== model ? [model, fallbackModel] : [model];
  let lastErr;

  for (const activeModel of models) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return { ...(await callGeminiOnce({ apiKey, model: activeModel, systemPrompt, userPrompt, schema })), usedModel: activeModel };
      } catch (err) {
        lastErr = err;
        const msg = String(err?.message || err);
        const isRetryable = /429|503|500|quota|rate|temporarily|ECONNRESET|ETIMEDOUT/i.test(msg);
        if (!isRetryable) throw err;
        const waitMs = Math.min(16000, 2000 * Math.pow(2, attempt - 1));
        console.warn(`    [Retry ${attempt}/3 on ${activeModel}] ${msg.slice(0, 110)} — waiting ${waitMs / 1000}s...`);
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
    if (activeModel !== models[models.length - 1]) {
      console.warn(`    -> Switching to fallback model: ${models[models.length - 1]}`);
    }
  }
  throw lastErr;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || opts.inputs.length === 0) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }

  const pdfFiles = [];
  for (const input of opts.inputs) {
    const abs = path.resolve(CWD, input);
    if (!fs.existsSync(abs)) {
      console.error(`Error: Path not found: ${input}`);
      process.exit(1);
    }
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      const entries = fs
        .readdirSync(abs)
        .filter((f) => f.toLowerCase().endsWith('.pdf'))
        .sort()
        .map((f) => path.join(abs, f));
      pdfFiles.push(...entries);
    } else if (abs.toLowerCase().endsWith('.pdf')) {
      pdfFiles.push(abs);
    }
  }

  if (pdfFiles.length === 0) {
    console.error('No PDF files found.');
    process.exit(1);
  }

  let schema = null;
  let systemPrompt = 'Convert the provided PDF excerpt into accurate, concise structured JSON matching the schema. Output ONLY valid JSON.';
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

  if (!opts.dryRun) {
    if (!apiKey) {
      console.error('Error: GEMINI_API_KEY is required (set in env or .env.local).');
      process.exit(1);
    }
    if (!opts.schemaPath || !fs.existsSync(opts.schemaPath)) {
      console.error('Error: --schema <path.json> is required when not using --dry-run.');
      process.exit(1);
    }
    schema = JSON.parse(fs.readFileSync(opts.schemaPath, 'utf8'));
    if (opts.promptPath && fs.existsSync(opts.promptPath)) {
      systemPrompt = fs.readFileSync(opts.promptPath, 'utf8').trim();
    }
    fs.mkdirSync(opts.outDir, { recursive: true });
  }

  let generatedCount = 0;

  for (const origPdfPath of pdfFiles) {
    const sourceName = cleanSourceName(origPdfPath);
    const pdfSlug = slugify(sourceName);
    const pdfCacheDir = path.join(CACHE_DIR, pdfSlug);
    fs.mkdirSync(pdfCacheDir, { recursive: true });

    console.log(`\n=== ${path.basename(origPdfPath)} ===`);
    let activePdfPath = origPdfPath;
    let { totalPages, pages } = await extractPdfPages(activePdfPath, opts.pages);
    let cleanedPages = cleanPages(pages);

    let totalChars = cleanedPages.reduce((sum, p) => sum + p.text.length, 0);
    let avgCharsPerPage = pages.length > 0 ? Math.round(totalChars / pages.length) : 0;

    if (avgCharsPerPage < 50 && opts.ocr) {
      activePdfPath = runLocalOcr(origPdfPath, pdfSlug);
      ({ totalPages, pages } = await extractPdfPages(activePdfPath, opts.pages));
      cleanedPages = cleanPages(pages);
      totalChars = cleanedPages.reduce((sum, p) => sum + p.text.length, 0);
      avgCharsPerPage = pages.length > 0 ? Math.round(totalChars / pages.length) : 0;
    }

    console.log(
      `Pages extracted: ${pages.length}/${totalPages} | Cleaned chars: ${totalChars.toLocaleString()} (~${avgCharsPerPage} chars/page)`
    );

    if (avgCharsPerPage < 50) {
      console.warn(
        `  [WARN] Very little selectable text (~${avgCharsPerPage} chars/page). Re-run with --ocr to run local ocrmypdf first.`
      );
      continue;
    }

    const units = splitIntoUnits(cleanedPages, sourceName, opts.single).filter(
      (u) => u.text.length >= opts.minChars
    );
    const selectedUnits = opts.units
      ? units.filter((u) => opts.units.includes(u.index))
      : units;

    console.log(`Detected units: ${units.length} (selected: ${selectedUnits.length})`);
    let estInTotal = 0;

    for (const unit of selectedUnits) {
      if (!opts.dryRun && generatedCount >= opts.limit) {
        console.log(`  Reached --limit ${opts.limit}, stopping early.`);
        break;
      }

      const budgetedText = compactTextForBudget(unit.text, opts.maxChars);
      const estIn = estimateTokens(budgetedText) + 450;
      estInTotal += estIn;

      const unitFile = path.join(pdfCacheDir, `unit-${String(unit.index).padStart(2, '0')}.txt`);
      fs.writeFileSync(unitFile, budgetedText, 'utf8');

      console.log(
        `  [Unit ${unit.index}] pp.${unit.startPage}-${unit.endPage} | "${unit.title.slice(0, 60)}" | ${budgetedText.length.toLocaleString()} chars (~${estIn.toLocaleString()} in tokens)`
      );

      if (opts.dryRun) continue;

      const schemaHash = sha256Short(JSON.stringify(schema) + systemPrompt);
      const cacheKey = sha256Short(`${schemaHash}|${budgetedText}`);
      const llmCachePath = path.join(pdfCacheDir, `llm-${cacheKey}.json`);

      let data;
      let usedApi = false;

      if (!opts.force && fs.existsSync(llmCachePath)) {
        console.log(`    -> Cache hit (${path.basename(llmCachePath)}), 0 API tokens spent!`);
        data = JSON.parse(fs.readFileSync(llmCachePath, 'utf8'));
      } else {
        const userPrompt = [
          `Source: ${sourceName}`,
          `Section: ${unit.title}`,
          '',
          '--- SOURCE EXCERPT ---',
          budgetedText,
        ].join('\n');

        console.log(`    -> Calling Gemini (${opts.model})...`);
        const { parsed, usage, usedModel } = await generateWithRetryAndFallback({
          apiKey,
          model: opts.model,
          fallbackModel: opts.fallbackModel,
          systemPrompt,
          userPrompt,
          schema,
        });
        data = parsed;
        usedApi = true;
        fs.writeFileSync(llmCachePath, JSON.stringify(data, null, 2), 'utf8');
        if (usage) console.log(`    -> Usage (${usedModel}):`, JSON.stringify(usage));
      }

      const outSlug =
        selectedUnits.length === 1 && units.length === 1
          ? pdfSlug
          : `${pdfSlug.slice(0, 32)}-u${unit.index}-${slugify(data.title || unit.title).slice(0, 18)}`;

      const outFile = path.join(opts.outDir, `${outSlug}.json`);
      const wrapped = {
        meta: {
          sourceFile: sourceName,
          unitIndex: unit.index,
          unitTitle: unit.title,
          pages: `${unit.startPage}-${unit.endPage}`,
          generatedAt: new Date().toISOString(),
        },
        data,
      };
      fs.writeFileSync(outFile, JSON.stringify(wrapped, null, 2), 'utf8');
      console.log(`    -> Saved ${path.relative(CWD, outFile)}`);
      generatedCount++;

      if (usedApi && opts.delayMs > 0) {
        await new Promise((r) => setTimeout(r, opts.delayMs));
      }
    }

    if (opts.dryRun) {
      console.log(`  Cleaned text cached in ${path.relative(CWD, pdfCacheDir)}/`);
      console.log(`  Estimated input total: ~${estInTotal.toLocaleString()} tokens.`);
    }
  }
}

main().catch((err) => {
  console.error('Fatal error:', err?.message || err);
  process.exit(1);
});
