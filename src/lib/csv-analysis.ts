const MAX_CSV_RECORDS = 100_001;
const MAX_CSV_COLUMNS = 2_000;
const MAX_CSV_CELLS = 250_000;

export type CsvTable = { headers: string[]; rows: string[][] };
export type NumericSummary = {
  column: string;
  count: number;
  missing: number;
  mean: number;
  median: number;
  min: number;
  max: number;
};

export function parseCsv(input: string): CsvTable {
  if (input.length > 5_000_000) throw new Error("CSV files must be 5 MB or smaller.");
  const text = input.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closedQuote = false;
  let cellWasQuoted = false;
  let recordHasStructure = false;
  let totalCells = 0;
  const pushCell = (value: string) => {
    totalCells += 1;
    if (totalCells > MAX_CSV_CELLS) throw new Error("CSV files must contain no more than 250,000 cells.");
    if (row.length >= MAX_CSV_COLUMNS) throw new Error("CSV files must contain no more than 2,000 columns.");
    row.push(value);
  };
  const pushRecord = () => {
    if (records.length >= MAX_CSV_RECORDS) {
      throw new Error("CSV files must contain no more than 100,000 data rows.");
    }
    records.push(row);
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (closedQuote && char !== "," && char !== "\r" && char !== "\n" && char !== " " && char !== "\t") {
      throw new Error("Invalid CSV: unexpected characters after a quoted cell.");
    }
    if (char === '"' && cell.length === 0 && !closedQuote) {
      quoted = true;
      cellWasQuoted = true;
      recordHasStructure = true;
      continue;
    }
    if (char === '"' && cell.length > 0) {
      throw new Error("Invalid CSV: a quote appeared inside an unquoted cell.");
    }
    if (char === ",") {
      pushCell(cellWasQuoted ? cell : cell.trim());
      cell = "";
      closedQuote = false;
      cellWasQuoted = false;
      recordHasStructure = true;
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      pushCell(cellWasQuoted ? cell : cell.trim());
      if (row.some(value => value.length > 0) || recordHasStructure) pushRecord();
      row = [];
      cell = "";
      closedQuote = false;
      cellWasQuoted = false;
      recordHasStructure = false;
      continue;
    }
    if (closedQuote && (char === " " || char === "\t")) continue;
    cell += char;
  }

  if (quoted) throw new Error("Invalid CSV: a quoted cell was not closed.");
  if (cell.length > 0 || row.length > 0 || closedQuote) {
    pushCell(cellWasQuoted ? cell : cell.trim());
    if (row.some(value => value.length > 0) || recordHasStructure) pushRecord();
  }
  if (records.length < 2) throw new Error("CSV must contain a header row and at least one data row.");

  const rawHeaders = records[0].map((value, index) => value || `Column ${index + 1}`);
  const used = new Set<string>();
  const nextSuffix = new Map<string, number>();
  const headers = rawHeaders.map((value) => {
    let count = nextSuffix.get(value) ?? 1;
    let header = value;
    while (used.has(header)) {
      count += 1;
      header = `${value} (${count})`;
    }
    nextSuffix.set(value, count);
    used.add(header);
    return header;
  });
  const width = headers.length;
  const rows = records.slice(1).map((record, index) => {
    if (record.length !== width) {
      throw new Error(`CSV row ${index + 2} has ${record.length} cells; expected ${width}.`);
    }
    return record;
  });
  return { headers, rows };
}

export function formatAnalysisNumber(value: number, locale?: string) {
  const formatter = Number.isSafeInteger(value)
    ? new Intl.NumberFormat(locale)
    : new Intl.NumberFormat(locale, { maximumSignificantDigits: 8 });
  return formatter.format(value);
}

export function csvEscape(value: string | number) {
  let text = String(value);
  if (typeof value === "string" && /^[\t\r\n ]*[=+\-@]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function summarizeNumericColumns(table: CsvTable): NumericSummary[] {
  return table.headers.flatMap((column, columnIndex) => {
    const values: number[] = [];
    let missing = 0;
    let invalid = 0;
    for (const row of table.rows) {
      const raw = row[columnIndex]?.trim() ?? "";
      if (!raw || /^(n\/?a|null|none|-+)$/i.test(raw)) {
        missing += 1;
        continue;
      }
      const cleaned = raw.replace(/^[₦$€£]\s*/, "").replace(/%$/, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(/\s/g, "");
      const value = Number(cleaned);
      if (!Number.isFinite(value)) {
        invalid += 1;
        continue;
      }
      values.push(value);
    }
    if (!values.length || invalid > 0) return [];
    const sorted = [...values].sort((a, b) => a - b);
    const mean = values.reduce((average, value) => average + value / values.length, 0);
    const middle = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2;
    return [{
      column,
      count: values.length,
      missing,
      mean,
      median,
      min: sorted[0],
      max: sorted[sorted.length - 1],
    }];
  });
}

export type ColumnProfile = { column: string; type: string; rows: number; filled: number; missing: number; unique: number; mostCommon: string };
export function profileColumns(table: CsvTable): ColumnProfile[] {
  const numeric = new Set(summarizeNumericColumns(table).map((item) => item.column));
  return table.headers.map((column, columnIndex) => {
    const counts = new Map<string, number>();
    let missing = 0;
    for (const row of table.rows) {
      const raw = row[columnIndex]?.trim() ?? "";
      if (!raw) { missing += 1; continue; }
      counts.set(raw, (counts.get(raw) ?? 0) + 1);
    }
    const mostCommon = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    return { column, type: numeric.has(column) ? "number" : "text", rows: table.rows.length, filled: table.rows.length - missing, missing, unique: counts.size, mostCommon };
  });
}
