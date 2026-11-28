import JSZip from 'jszip';
import type { ParsedImportVerse, WordPair, InvestigationNote, VerseItem, RichTextRunPayload, RichTextSectionPayload } from '../types';

/**
 * Standard Word XML highlight color map
 * Converted to vibrant foreground text + bold matching Apps Script (03_DocImport_And_Templates.gs)
 */
const HIGHLIGHT_COLOR_MAP: Record<string, string> = {
  yellow: '#ffff00',
  green: '#00ff00',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  blue: '#00b0f0',
  red: '#ff0000',
  darkblue: '#3b82f6',
  darkcyan: '#06b6d4',
  darkgreen: '#16a34a',
  darkmagenta: '#d946ef',
  darkred: '#ef4444',
  darkyellow: '#eab308',
  darkgray: '#94a3b8',
  lightgray: '#cbd5e1',
  black: '#94a3b8'
};

interface TextRun {
  text: string;
  isBold: boolean;
  isItalic: boolean;
  color?: string;
  highlight?: string;
}

interface ParsedBlock {
  type: 'paragraph' | 'table';
  text: string;
  html: string;
  runs?: TextRun[];
  tableRows?: string[][];
  tableCellHtmls?: string[][];
  tableRuns?: TextRun[][][];
}

function isToggleEnabled(el?: Element): boolean {
  if (!el) return false;
  const val = (el.getAttribute('w:val') || '').toLowerCase();
  return val !== '0' && val !== 'false' && val !== 'off';
}

function runsToHtml(runs: TextRun[]): string {
  let html = '';
  for (const r of runs) {
    if (!r.text) continue;
    // Match Apps Script behavior: convert highlight into bold foreground text color (no neon highlight box)
    const effectiveColor = r.highlight || r.color;
    const effectiveBold = r.isBold || Boolean(r.highlight);
    let spanStyle = '';
    if (effectiveColor) spanStyle += `color: ${effectiveColor};`;
    if (effectiveBold) spanStyle += 'font-weight: 700;';
    if (r.isItalic) spanStyle += 'font-style: italic;';

    const escaped = escapeHtml(r.text);
    html += spanStyle ? `<span style="${spanStyle}">${escaped}</span>` : escaped;
  }
  return html;
}

function sliceRuns(runs: TextRun[], skipChars: number): TextRun[] {
  if (skipChars <= 0) return runs;
  const out: TextRun[] = [];
  let charsSeen = 0;
  for (const r of runs) {
    if (charsSeen + r.text.length <= skipChars) {
      charsSeen += r.text.length;
      continue;
    }
    if (charsSeen < skipChars) {
      const needed = r.text.substring(skipChars - charsSeen);
      charsSeen = skipChars;
      if (needed) out.push({ ...r, text: needed });
    } else {
      out.push(r);
    }
  }
  return out;
}

/**
 * Parses a .docx File or ArrayBuffer into structured blocks
 */
export async function extractDocxBlocks(fileOrBuffer: File | ArrayBuffer): Promise<ParsedBlock[]> {
  const zip = await JSZip.loadAsync(fileOrBuffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Not a valid Word document: word/document.xml is missing.');
  }

  const xmlText = await docFile.async('text');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

  const body = xmlDoc.getElementsByTagName('w:body')[0];
  if (!body) return [];

  const blocks: ParsedBlock[] = [];

  for (let i = 0; i < body.childNodes.length; i++) {
    const node = body.childNodes[i];
    if (node.nodeType !== 1) continue;
    const el = node as Element;
    const tagName = el.localName || el.tagName;

    if (tagName === 'p') {
      const parsedP = parseParagraph(el);
      if (parsedP.text.trim()) {
        blocks.push(parsedP);
      }
    } else if (tagName === 'tbl') {
      const parsedTbl = parseTable(el);
      if (parsedTbl.text.trim()) {
        blocks.push(parsedTbl);
      }
    }
  }

  return blocks;
}

function parseParagraph(pEl: Element): ParsedBlock {
  const runs: TextRun[] = [];
  let fullText = '';
  let fullHtml = '';

  const rEls = pEl.getElementsByTagName('w:r');
  for (let j = 0; j < rEls.length; j++) {
    const rEl = rEls[j];
    const tEls = rEl.getElementsByTagName('w:t');
    let runText = '';
    for (let k = 0; k < tEls.length; k++) {
      runText += tEls[k].textContent || '';
    }
    if (!runText) continue;

    const rPr = rEl.getElementsByTagName('w:rPr')[0];
    let isBold = false;
    let isItalic = false;
    let color: string | undefined;
    let highlight: string | undefined;

    if (rPr) {
      if (isToggleEnabled(rPr.getElementsByTagName('w:b')[0])) isBold = true;
      if (isToggleEnabled(rPr.getElementsByTagName('w:i')[0])) isItalic = true;

      const colorEl = rPr.getElementsByTagName('w:color')[0];
      if (colorEl) {
        const val = colorEl.getAttribute('w:val');
        const vLower = (val || '').toLowerCase();
        const isDarkBodyColor = ['auto', '000000', '292f33', '111827', '1f2937', '333333', '434343', '555555'].includes(vLower);
        if (val && !isDarkBodyColor) {
          color = val.startsWith('#') ? val : `#${val}`;
        }
      }

      const hlEl = rPr.getElementsByTagName('w:highlight')[0];
      if (hlEl) {
        const hVal = (hlEl.getAttribute('w:val') || '').trim();
        const hKey = hVal.toLowerCase();
        if (hKey && hKey !== 'none') {
          if (HIGHLIGHT_COLOR_MAP[hKey]) {
            highlight = HIGHLIGHT_COLOR_MAP[hKey];
          } else if (/^#?[0-9a-f]{6}$/i.test(hVal)) {
            highlight = hVal.startsWith('#') ? hVal : `#${hVal}`;
          }
        }
      }

      // Also support Word background shading (<w:shd w:fill="..."> / solid w:color) used by Google Docs / Word exports
      if (!highlight) {
        const shdEl = rPr.getElementsByTagName('w:shd')[0];
        if (shdEl) {
          const shdVal = (shdEl.getAttribute('w:val') || '').toLowerCase();
          const rawFill = (shdEl.getAttribute('w:fill') || '').toLowerCase();
          const rawShdColor = (shdEl.getAttribute('w:color') || '').toLowerCase();
          const cand =
            rawFill && !['auto', 'ffffff', 'none'].includes(rawFill)
              ? rawFill
              : shdVal === 'solid' && rawShdColor && !['auto', 'ffffff', '000000', 'none'].includes(rawShdColor)
              ? rawShdColor
              : '';
          if (cand) {
            highlight = cand.startsWith('#') ? cand : `#${cand}`;
          }
        }
      }
    }

    runs.push({ text: runText, isBold, isItalic, color, highlight });
    fullText += runText;
  }

  fullHtml = runsToHtml(runs);

  return {
    type: 'paragraph',
    text: fullText,
    html: fullHtml || escapeHtml(fullText),
    runs
  };
}

function parseTable(tblEl: Element): ParsedBlock {
  const tableRows: string[][] = [];
  const tableCellHtmls: string[][] = [];
  const tableRuns: TextRun[][][] = [];
  const rowTextLines: string[] = [];
  const rowHtmlLines: string[] = [];

  const trEls = tblEl.getElementsByTagName('w:tr');
  for (let r = 0; r < trEls.length; r++) {
    const trEl = trEls[r];
    const rowCells: string[] = [];
    const rowCellHtml: string[] = [];
    const rowRuns: TextRun[][] = [];

    const tcEls = trEl.getElementsByTagName('w:tc');
    for (let c = 0; c < tcEls.length; c++) {
      const tcEl = tcEls[c];
      const pEls = tcEl.getElementsByTagName('w:p');
      let cellText = '';
      let cellHtml = '';
      const cellRuns: TextRun[] = [];

      for (let p = 0; p < pEls.length; p++) {
        const parsedP = parseParagraph(pEls[p]);
        if (cellText && parsedP.text) {
          cellText += ' ';
          cellHtml += ' ';
        }
        cellText += parsedP.text;
        cellHtml += parsedP.html;
        if (parsedP.runs) cellRuns.push(...parsedP.runs);
      }

      const trimmedText = cellText.trim();
      const trimmedHtml = cellHtml.trim() || escapeHtml(trimmedText);
      rowCells.push(trimmedText);
      rowCellHtml.push(trimmedHtml);
      rowRuns.push(cellRuns);
    }
    tableRows.push(rowCells);
    tableCellHtmls.push(rowCellHtml);
    tableRuns.push(rowRuns);

    if (rowCells.some(Boolean)) {
      rowTextLines.push(rowCells.join(' | '));
      rowHtmlLines.push(rowCellHtml.join(' | '));
    }
  }

  return {
    type: 'table',
    text: rowTextLines.join('\n'),
    html: rowHtmlLines.join('<br/>'),
    tableRows,
    tableCellHtmls,
    tableRuns
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Groups extracted blocks into individual verse entries and matches against sheet rows
 */
export function groupBlocksIntoVerses(
  blocks: ParsedBlock[],
  bookName: string,
  existingSheetVerses: VerseItem[]
): ParsedImportVerse[] {
  const verseResults: ParsedImportVerse[] = [];
  
  // Verse reference regex: Matches "Rom 1:1", "Romans 1:1", "1:1", "Verse 1:1", etc.
  const verseRefRegex = /^(?:verse\s+)?(?:([1-3]?\s*[A-Za-z]+)\s+)?(\d+)[:.](\d+)\b/i;

  interface RawVerseGroup {
    rawRef: string;
    chapter: number;
    verseNumber: number;
    blocks: ParsedBlock[];
  }

  const rawGroups: RawVerseGroup[] = [];
  let currentGroup: RawVerseGroup | null = null;

  for (const block of blocks) {
    const textTrim = block.text.trim();
    const match = textTrim.match(verseRefRegex);

    // If block starts with a verse header
    if (match && (textTrim.length < 35 || textTrim.toLowerCase().startsWith('verse'))) {
      const chap = parseInt(match[2], 10);
      const vNum = parseInt(match[3], 10);
      const cleanRef = `${bookName.slice(0, 3)} ${chap}:${vNum}`;

      currentGroup = {
        rawRef: cleanRef,
        chapter: chap,
        verseNumber: vNum,
        blocks: []
      };
      rawGroups.push(currentGroup);
    } else if (currentGroup) {
      currentGroup.blocks.push(block);
    }
  }

  // If no verse headers matched, attempt to parse blocks sequentially or check if the entire doc is 1 verse
  if (rawGroups.length === 0 && blocks.length > 0) {
    // Treat as current chapter verse 1 fallback or first verse of chapter
    rawGroups.push({
      rawRef: `${bookName.slice(0, 3)} 1:1`,
      chapter: 1,
      verseNumber: 1,
      blocks
    });
  }

  // Parse each group into Old Reading, Proposed Reading, and Drafter Comments
  for (const group of rawGroups) {
    let oldReading = '';
    const oldReadingRuns: RichTextRunPayload[] = [];
    let proposed = '';
    let proposedHtml = '';
    const proposedRuns: RichTextRunPayload[] = [];
    let drafterCmt = '';
    let drafterCmtHtml = '';
    const drafterCmtRuns: RichTextRunPayload[] = [];
    const wordPairs: WordPair[] = [];
    const notes: InvestigationNote[] = [];

    const hasAnySectionHeader = group.blocks.some((b) => {
      const l = b.text.toLowerCase();
      return (
        l.includes('old reading') ||
        l.includes('kjv:') ||
        l.includes('proposed reading') ||
        l.includes('proposed:') ||
        l.includes('drafter comments') ||
        l.includes('comments:') ||
        l.includes('investigation') ||
        l.includes('back-translation')
      );
    });

    // If section headers exist in the doc, start as null so pre-section reference text (English verse) is ignored
    let currentSection: 'old' | 'proposed' | 'comment' | null = hasAnySectionHeader ? null : 'proposed';

    const addParagraphRuns = (targetRuns: RichTextRunPayload[], b: ParsedBlock, skipChars = 0) => {
      if (b.runs && b.runs.length > 0) {
        for (const r of sliceRuns(b.runs, skipChars)) {
          // Match Apps Script: map highlight to foreground color + bold
          const effectiveColor = r.highlight || r.color || null;
          targetRuns.push({
            text: r.text,
            color: effectiveColor,
            highlight: r.highlight || null,
            bold: r.isBold || Boolean(r.highlight),
            italic: r.isItalic || false
          });
        }
      } else if (b.text) {
        const needed = b.text.substring(skipChars).trim();
        if (needed) {
          targetRuns.push({ text: needed, color: null, bold: false, italic: false });
        }
      }
    };

    const getSlicedHtml = (b: ParsedBlock, skipChars = 0): string => {
      if (skipChars > 0 && b.runs && b.runs.length > 0) {
        return runsToHtml(sliceRuns(b.runs, skipChars));
      }
      if (skipChars > 0) {
        return escapeHtml(b.text.substring(skipChars).trim());
      }
      return b.html;
    };

    for (const b of group.blocks) {
      const lower = b.text.toLowerCase().trim();

      if (lower.includes('old reading') || lower.includes('kjv:')) {
        currentSection = 'old';
        const match = b.text.match(/^(?:old reading\s*(?:\(kjv\))?\s*:?|kjv\s*:?)\s*/i);
        const skipLen = match ? match[0].length : 0;
        const cleaned = b.text.substring(skipLen).trim();
        if (cleaned) {
          if (oldReadingRuns.length > 0) {
            oldReadingRuns.push({ text: ' ', color: null, bold: false, italic: false });
          }
          addParagraphRuns(oldReadingRuns, b, skipLen);
        }
        continue;
      } else if (lower.includes('proposed reading') || lower.includes('proposed:')) {
        currentSection = 'proposed';
        const match = b.text.match(/^(?:proposed reading\s*:?|proposed\s*:?)\s*/i);
        const skipLen = match ? match[0].length : 0;
        const cleaned = b.text.substring(skipLen).trim();
        if (cleaned) {
          if (proposedRuns.length > 0) {
            proposedRuns.push({ text: '\n', color: null, bold: false, italic: false });
          }
          addParagraphRuns(proposedRuns, b, skipLen);
          proposedHtml += (proposedHtml ? '<br/>' : '') + getSlicedHtml(b, skipLen);
        }
        continue;
      } else if (lower.includes('drafter comments') || lower.includes('comments:') || lower.includes('investigation') || lower.includes('back-translation')) {
        currentSection = 'comment';
        const match = b.text.match(/^(?:drafter comments\s*:?|comments\s*:?|investigations?\s*:?|back-translation\s*:?)\s*/i);
        const skipLen = match ? match[0].length : 0;
        const cleaned = b.text.substring(skipLen).trim();
        if (cleaned) {
          if (drafterCmtRuns.length > 0) {
            drafterCmtRuns.push({ text: '\n\n', color: null, bold: false, italic: false });
          }
          addParagraphRuns(drafterCmtRuns, b, skipLen);
          drafterCmtHtml += (drafterCmtHtml ? '<br/><br/>' : '') + getSlicedHtml(b, skipLen);
        }
        continue;
      }

      if (b.type === 'table') {
        // Table in Drafter Comments (2-row Kannada/English pairs across all rows, matching Apps Script)
        if (b.tableRows && b.tableRows.length >= 2) {
          for (let r = 0; r + 1 < b.tableRows.length; r += 2) {
            const row1 = b.tableRows[r];
            const row2 = b.tableRows[r + 1];
            const htmlRow1 = b.tableCellHtmls?.[r] || [];
            const htmlRow2 = b.tableCellHtmls?.[r + 1] || [];
            for (let col = 0; col < Math.min(row1.length, row2.length); col++) {
              const k = row1[col]?.trim();
              const e = row2[col]?.trim();
              if (k || e) {
                wordPairs.push({
                  kannada: k || '',
                  english: e || '',
                  kannadaHtml: htmlRow1[col] || undefined,
                  englishHtml: htmlRow2[col] || undefined
                });
              }
            }
          }
        }
        if (drafterCmtRuns.length > 0) {
          drafterCmtRuns.push({ text: '\n\n', color: null, bold: false, italic: false });
        }
        if (b.html) {
          drafterCmtHtml += (drafterCmtHtml ? '<br/><br/>' : '') + b.html;
        }

        // Add table runs with ' | ' delimiters matching Apps Script 03_DocImport_And_Templates.gs
        if (b.tableRuns && b.tableRuns.length > 0) {
          for (let r = 0; r < b.tableRuns.length; r++) {
            const rowRun = b.tableRuns[r];
            for (let c = 0; c < rowRun.length; c++) {
              const cellRuns = rowRun[c];
              for (const cr of cellRuns) {
                const effectiveColor = cr.highlight || cr.color || null;
                drafterCmtRuns.push({
                  text: cr.text,
                  color: effectiveColor,
                  highlight: cr.highlight || null,
                  bold: cr.isBold || Boolean(cr.highlight),
                  italic: cr.isItalic || false
                });
              }
              if (c < rowRun.length - 1) {
                drafterCmtRuns.push({ text: ' | ', color: null, bold: false, italic: false });
              }
            }
            if (r < b.tableRuns.length - 1) {
              drafterCmtRuns.push({ text: '\n', color: null, bold: false, italic: false });
            }
          }
        } else {
          drafterCmtRuns.push({ text: b.text, color: null, bold: false, italic: false });
        }
      } else {
        // Regular paragraph in current section
        if (currentSection === 'old') {
          if (oldReadingRuns.length > 0) {
            oldReadingRuns.push({ text: ' ', color: null, bold: false, italic: false });
          }
          addParagraphRuns(oldReadingRuns, b);
        } else if (currentSection === 'proposed') {
          if (proposedRuns.length > 0) {
            proposedRuns.push({ text: '\n', color: null, bold: false, italic: false });
          }
          proposedHtml += (proposedHtml ? '<br/>' : '') + b.html;
          addParagraphRuns(proposedRuns, b);
        } else if (currentSection === 'comment') {
          if (drafterCmtRuns.length > 0) {
            drafterCmtRuns.push({ text: '\n\n', color: null, bold: false, italic: false });
          }
          drafterCmtHtml += (drafterCmtHtml ? '<br/><br/>' : '') + b.html;
          addParagraphRuns(drafterCmtRuns, b);
        }
      }
    }

    // Match against existing sheet verses
    const normRef = group.rawRef.toLowerCase().replace(/\s+/g, '');
    const matchedSheetVerse = existingSheetVerses.find((sv) => {
      const svNorm = sv.verse.toLowerCase().replace(/\s+/g, '');
      return svNorm === normRef || (sv.chapter === group.chapter && sv.verseNumber === group.verseNumber);
    });

    let status: 'ready' | 'conflict' | 'unmatched' = 'ready';
    let existingRow: number | undefined;
    let existingProposed: string | undefined;

    if (!matchedSheetVerse) {
      status = 'unmatched';
    } else {
      existingRow = matchedSheetVerse.row;
      if (matchedSheetVerse.proposed && matchedSheetVerse.proposed.trim().length > 0) {
        status = 'conflict';
        existingProposed = matchedSheetVerse.proposed;
      } else {
        status = 'ready';
      }
    }

    const proposedText = proposedRuns.map((r) => r.text).join('').trim();
    const drafterCmtText = drafterCmtRuns.map((r) => r.text).join('').trim();
    const oldReadingText = oldReadingRuns.map((r) => r.text).join('').trim();

    const proposedSection: RichTextSectionPayload = {
      text: proposedText,
      runs: proposedRuns
    };
    const drafterCmtSection: RichTextSectionPayload = {
      text: drafterCmtText,
      runs: drafterCmtRuns
    };
    const oldReadingSection: RichTextSectionPayload = {
      text: oldReadingText,
      runs: oldReadingRuns
    };

    verseResults.push({
      verse: matchedSheetVerse ? matchedSheetVerse.verse : group.rawRef,
      chapter: group.chapter,
      verseNumber: group.verseNumber,
      oldReading: oldReadingText || (matchedSheetVerse ? matchedSheetVerse.oldReading : ''),
      oldReadingSection,
      proposed: proposedText,
      proposedHtml: proposedHtml || undefined,
      proposedSection,
      drafterCmt: drafterCmtText,
      drafterCmtHtml: drafterCmtHtml || undefined,
      drafterCmtSection,
      wordPairs: wordPairs.length > 0 ? wordPairs : undefined,
      notes: notes.length > 0 ? notes : undefined,
      status,
      existingRow,
      existingProposed,
      selectedForImport: status === 'ready' || status === 'unmatched'
    });
  }

  return verseResults;
}

/**
 * Parses raw pasted text into verse blocks (for quick paste workflow)
 */
export function parsePastedText(text: string, bookName: string, existingSheetVerses: VerseItem[]): ParsedImportVerse[] {
  const lines = text.split(/\r?\n/);
  const blocks: ParsedBlock[] = lines.map((l) => ({
    type: 'paragraph',
    text: l,
    html: escapeHtml(l)
  }));
  return groupBlocksIntoVerses(blocks, bookName, existingSheetVerses);
}
