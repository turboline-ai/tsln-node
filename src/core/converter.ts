import { BufferedDataPoint } from '../types';
import { analyzeDataset, DatasetAnalysis } from './type-analyzer';
import { generateSchema, generateSchemaHeader, TSLNSchema, getTSLNExplanation } from './schema';

/**
 * TSLN (Time-Series Lean Notation) Converter
 * Ultra-compact time-series format optimized for minimal token usage
 *
 * Key advantages over TOON and CSV:
 * - Relative timestamps (delta encoding)
 * - Differential encoding for numeric values
 * - Repeat markers for categorical data
 * - Schema-first design (no repeated headers)
 * - ~75% reduction vs JSON, ~40% vs TOON
 */

export interface TSLNOptions {
  // Timestamp options
  timestampMode?: 'delta' | 'interval' | 'absolute';
  baseTimestamp?: string;

  // Encoding options
  enableDifferential?: boolean;
  enableRepeatMarkers?: boolean;
  enableRunLength?: boolean;

  // Formatting options
  precision?: number; // Decimal precision for floats (default: 2)
  maxStringLength?: number; // Truncate long strings

  // Schema options
  maxFields?: number; // Maximum fields to include (default: 50)
  prioritizeCompression?: boolean; // Optimize field order for compression (default: true)

  // Performance options
  minRepeatForRLE?: number; // Minimum repeats for run-length encoding (default: 3)
}

export interface TSLNResult {
  tsln: string;
  schema: TSLNSchema;
  analysis: DatasetAnalysis;
  statistics: {
    originalSize: number;
    tslnSize: number;
    compressionRatio: number; // 0-1, higher = more compression
    estimatedTokens: number;
    estimatedTokenSavings: number; // vs JSON
  };
}

/**
 * Convert data points to TSLN format
 */
export function convertToTSLN(
  dataPoints: BufferedDataPoint[],
  options: TSLNOptions = {}
): TSLNResult {
  const {
    enableDifferential = true,
    enableRepeatMarkers = true,
    enableRunLength = false,
    precision = 2,
    maxStringLength,
    maxFields = 50,
    prioritizeCompression = true,
  } = options;

  if (dataPoints.length === 0) {
    const emptyResult = '# TSLN: No data\n';
    return {
      tsln: emptyResult,
      schema: {
        version: 'TSLN/1.0',
        fields: [],
        timestampMode: 'delta',
        enableDifferential: false,
        enableRepeatMarkers: false,
        enableRunLength: false,
        totalFields: 0,
        estimatedCompression: 0,
      },
      analysis: {
        totalPoints: 0,
        fieldAnalyses: new Map(),
        hasTimestamp: false,
        datasetVolatility: 0,
        compressionPotential: 0,
      },
      statistics: {
        originalSize: 0,
        tslnSize: emptyResult.length,
        compressionRatio: 0,
        estimatedTokens: 0,
        estimatedTokenSavings: 0,
      },
    };
  }

  // Analyze dataset
  const analysis = analyzeDataset(dataPoints);

  // Generate schema
  const schema = generateSchema(analysis, {
    maxFields,
    prioritizeCompression,
  });

  // Override schema settings with options
  if (options.timestampMode) {
    schema.timestampMode = options.timestampMode;
  }
  if (options.baseTimestamp) {
    schema.baseTimestamp = options.baseTimestamp;
  }
  schema.enableDifferential = enableDifferential;
  schema.enableRepeatMarkers = enableRepeatMarkers;
  schema.enableRunLength = enableRunLength;

  // Convert to TSLN string
  const lines: string[] = [];

  // Header
  lines.push(generateSchemaHeader(schema));
  lines.push(`# Count: ${dataPoints.length}`);
  lines.push('---');

  // Data rows
  const baseTime = analysis.baseTimestamp
    ? new Date(analysis.baseTimestamp).getTime()
    : new Date(dataPoints[0].timestamp).getTime();

  let previousValues: Record<string, any> = {};
  let previousTimestamp = baseTime;

  for (let i = 0; i < dataPoints.length; i++) {
    const point = dataPoints[i];
    const currentTime = new Date(point.timestamp).getTime();
    const flattened = flattenObject(point.data);

    const rowValues: string[] = [];

    // Timestamp encoding
    const timestampValue = encodeTimestamp(
      currentTime,
      baseTime,
      previousTimestamp,
      schema.timestampMode,
      schema.expectedInterval,
      i
    );
    rowValues.push(timestampValue);

    // Field values
    for (const field of schema.fields) {
      const currentValue = flattened[field.name];
      const previousValue = previousValues[field.name];

      const encodedValue = encodeValue(
        currentValue,
        previousValue,
        field,
        { precision, maxStringLength, enableDifferential, enableRepeatMarkers }
      );

      rowValues.push(encodedValue);

      // Update previous values
      previousValues[field.name] = currentValue;
    }

    lines.push(rowValues.join('|'));
    previousTimestamp = currentTime;
  }

  const tslnString = lines.join('\n');

  // Calculate statistics
  const originalSize = JSON.stringify(dataPoints).length;
  const tslnSize = tslnString.length;
  const compressionRatio = (originalSize - tslnSize) / originalSize;
  const estimatedTokens = Math.ceil(tslnSize / 4);
  const originalTokens = Math.ceil(originalSize / 4);
  const estimatedTokenSavings = originalTokens - estimatedTokens;

  return {
    tsln: tslnString,
    schema,
    analysis,
    statistics: {
      originalSize,
      tslnSize,
      compressionRatio,
      estimatedTokens,
      estimatedTokenSavings,
    },
  };
}

// Interface for optimization result - to be implemented based on specific optimization strategy
interface OptimizationResult {
  data: BufferedDataPoint[];
  strategy: string;
  originalCount: number;
  optimizedCount: number;
  reductionPercent: number;
  statistics?: {
    fields: Record<string, {
      min: number;
      max: number;
      avg: number;
      trend?: string;
    }>;
  };
}

/**
 * Convert optimized result to TSLN with metadata
 */
export function convertOptimizedToTSLN(
  optimizationResult: OptimizationResult,
  feedName: string,
  options: TSLNOptions = {}
): string {
  if (optimizationResult.data.length === 0) {
    return `# TSLN: No data for ${feedName}\n`;
  }

  const result = convertToTSLN(optimizationResult.data, options);

  const lines: string[] = [];

  // Enhanced metadata header
  lines.push('# TSLN/1.0 (Time-Series Lean Notation)');
  lines.push(`# Feed: ${feedName}`);
  lines.push(`# Optimization: ${optimizationResult.strategy}`);
  lines.push(`# Original: ${optimizationResult.originalCount} points`);
  lines.push(`# Optimized: ${optimizationResult.optimizedCount} points (${optimizationResult.reductionPercent}% reduction)`);
  lines.push(`# Time Range: ${optimizationResult.data[0]?.timestamp} to ${optimizationResult.data[optimizationResult.data.length - 1]?.timestamp}`);
  lines.push(`# Compression: ${Math.round(result.statistics.compressionRatio * 100)}% (${result.statistics.estimatedTokens} tokens vs ${Math.ceil(result.statistics.originalSize / 4)} original)`);

  // Add field statistics if available
  if (optimizationResult.statistics) {
    lines.push('# Field Statistics:');
    for (const [field, stats] of Object.entries(optimizationResult.statistics.fields)) {
      const fieldStats = stats as any;
      lines.push(`#   ${field}: min=${fieldStats.min} max=${fieldStats.max} avg=${fieldStats.avg.toFixed(2)} trend=${fieldStats.trend || 'stable'}`);
    }
  }

  lines.push('');

  // TSLN data
  lines.push(result.tsln);

  return lines.join('\n');
}

/**
 * Encode timestamp based on mode
 */
function encodeTimestamp(
  currentTime: number,
  baseTime: number,
  _previousTime: number,
  mode: 'delta' | 'interval' | 'absolute',
  expectedInterval?: number,
  index?: number
): string {
  switch (mode) {
    case 'interval':
      // Just use index if regular interval
      if (expectedInterval && index !== undefined) {
        const expectedTime = baseTime + (index * expectedInterval);
        const actualTime = currentTime;
        const deviation = actualTime - expectedTime;

        // If within 5% of expected, just use index
        if (Math.abs(deviation) < expectedInterval * 0.05) {
          return String(index);
        }

        // Otherwise, show deviation: index+deviation or index-deviation
        if (deviation > 0) {
          return `${index}+${deviation}`;
        } else {
          return `${index}${deviation}`;
        }
      }
      return String(index || 0);

    case 'delta':
      // Time since base (in ms)
      const delta = currentTime - baseTime;
      return String(delta);

    case 'absolute':
      // Full ISO timestamp
      return new Date(currentTime).toISOString();

    default:
      return String(currentTime - baseTime);
  }
}

/**
 * Encode a field value based on type and previous value
 */
function encodeValue(
  currentValue: any,
  previousValue: any,
  field: any,
  options: {
    precision?: number;
    maxStringLength?: number;
    enableDifferential?: boolean;
    enableRepeatMarkers?: boolean;
  }
): string {
  const { precision = 2, maxStringLength, enableDifferential, enableRepeatMarkers } = options;

  // Null/undefined
  if (currentValue === null || currentValue === undefined) {
    return '∅';
  }

  // Repeat marker (if enabled and value unchanged)
  if (enableRepeatMarkers && currentValue === previousValue && previousValue !== undefined) {
    return '=';
  }

  // Boolean
  if (typeof currentValue === 'boolean') {
    return currentValue ? '1' : '0';
  }

  // Number
  if (typeof currentValue === 'number') {
    // Differential encoding for numeric values
    if (
      enableDifferential &&
      field.useDifferential &&
      typeof previousValue === 'number'
    ) {
      const diff = currentValue - previousValue;

      // If difference is small, use differential
      if (Math.abs(diff) < Math.abs(currentValue) * 0.5) {
        if (diff === 0) {
          return '=';
        } else if (diff > 0) {
          return `+${formatNumber(diff, precision)}`;
        } else {
          return formatNumber(diff, precision); // Negative sign already included
        }
      }
    }

    // Otherwise, full value
    return formatNumber(currentValue, precision);
  }

  // String
  if (typeof currentValue === 'string') {
    let str = currentValue;
    if (maxStringLength && str.length > maxStringLength) {
      str = str.substring(0, maxStringLength) + '…';
    }
    // Escape pipe character
    return str.replace(/\|/g, '¦');
  }

  // Array
  if (Array.isArray(currentValue)) {
    return '[' + currentValue.map(v => encodeSimpleValue(v, precision)).join(',') + ']';
  }

  // Object
  if (typeof currentValue === 'object') {
    return JSON.stringify(currentValue).replace(/\|/g, '¦');
  }

  return String(currentValue);
}

/**
 * Format number with appropriate precision
 */
function formatNumber(value: number, precision: number): string {
  if (Number.isInteger(value)) {
    return value.toString();
  }
  return value.toFixed(precision);
}

/**
 * Encode simple value for arrays
 */
function encodeSimpleValue(value: any, precision: number): string {
  if (value === null || value === undefined) return '∅';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return formatNumber(value, precision);
  if (typeof value === 'string') return value.replace(/[,\[\]]/g, '');
  return String(value);
}

/**
 * Flatten nested objects
 */
function flattenObject(obj: any, prefix: string = ''): Record<string, any> {
  const flattened: Record<string, any> = {};

  for (const key in obj) {
    if (!obj.hasOwnProperty(key)) continue;

    const value = obj[key];
    const newKey = prefix ? `${prefix}.${key}` : key;

    if (value === null || value === undefined) {
      flattened[newKey] = value;
    } else if (Array.isArray(value)) {
      flattened[newKey] = value;
    } else if (typeof value === 'object' && !(value instanceof Date)) {
      Object.assign(flattened, flattenObject(value, newKey));
    } else {
      flattened[newKey] = value;
    }
  }

  return flattened;
}

/**
 * Estimate token count for TSLN format
 */
export function estimateTSLNTokens(tslnString: string): number {
  // Rough estimation: 1 token ≈ 4 characters
  return Math.ceil(tslnString.length / 4);
}

/**
 * Compare formats: JSON vs CSV vs TOON vs TSLN
 */
export function compareFormats(dataPoints: BufferedDataPoint[]): {
  json: { size: number; tokens: number };
  csv: { size: number; tokens: number };
  toon: { size: number; tokens: number };
  tsln: { size: number; tokens: number };
  bestFormat: 'json' | 'csv' | 'toon' | 'tsln';
  savings: number;
} {
  const jsonString = JSON.stringify(dataPoints);
  const jsonTokens = Math.ceil(jsonString.length / 4);

  // Import converters for comparison
  const { convertToCSV } = require('./csv-converter.util');
  const { convertToTOON } = require('./toon-converter.util');

  const csvString = convertToCSV(dataPoints);
  const csvTokens = Math.ceil(csvString.length / 4);

  const toonString = convertToTOON(dataPoints);
  const toonTokens = Math.ceil(toonString.length / 4);

  const tslnResult = convertToTSLN(dataPoints);
  const tslnTokens = tslnResult.statistics.estimatedTokens;

  // Determine best format
  const formats = [
    { name: 'json' as const, tokens: jsonTokens },
    { name: 'csv' as const, tokens: csvTokens },
    { name: 'toon' as const, tokens: toonTokens },
    { name: 'tsln' as const, tokens: tslnTokens },
  ];
  formats.sort((a, b) => a.tokens - b.tokens);
  const best = formats[0];
  const worst = formats[3];
  const savings = Math.round(((worst.tokens - best.tokens) / worst.tokens) * 100);

  return {
    json: { size: jsonString.length, tokens: jsonTokens },
    csv: { size: csvString.length, tokens: csvTokens },
    toon: { size: toonString.length, tokens: toonTokens },
    tsln: { size: tslnResult.statistics.tslnSize, tokens: tslnTokens },
    bestFormat: best.name,
    savings,
  };
}

/**
 * Get TSLN format explanation for AI (using schema)
 */
export function getTSLNExplanationFromResult(result: TSLNResult): string {
  return getTSLNExplanation(result.schema);
}

/**
 * Decode TSLN back to data points (for testing/validation)
 */
export function decodeTSLN(tslnString: string): BufferedDataPoint[] {
  const lines = tslnString.split('\n');
  const headerLines: string[] = [];
  const dataLines: string[] = [];
  let inData = false;

  for (const line of lines) {
    if (line === '---') {
      inData = true;
      continue;
    }
    if (!inData && line.startsWith('#')) {
      headerLines.push(line);
    } else if (inData && line.trim() && !line.startsWith('#')) {
      dataLines.push(line);
    }
  }

  // Parse schema from header
  const { parseSchemaHeader } = require('./tsln-schema.util');
  const schema = parseSchemaHeader(headerLines);

  // Decode data
  const dataPoints: BufferedDataPoint[] = [];
  const baseTime = schema.baseTimestamp ? new Date(schema.baseTimestamp).getTime() : Date.now();
  let previousValues: Record<string, any> = {};

  for (let i = 0; i < dataLines.length; i++) {
    const line = dataLines[i];
    const values = line.split('|');

    // Decode timestamp
    const timestampValue = values[0];
    let timestamp: number;

    if (schema.timestampMode === 'interval') {
      const match = timestampValue.match(/^(\d+)([+-]\d+)?$/);
      if (match) {
        const index = parseInt(match[1]);
        const deviation = match[2] ? parseInt(match[2]) : 0;
        timestamp = baseTime + (index * (schema.expectedInterval || 0)) + deviation;
      } else {
        timestamp = baseTime;
      }
    } else if (schema.timestampMode === 'delta') {
      timestamp = baseTime + parseInt(timestampValue);
    } else {
      timestamp = new Date(timestampValue).getTime();
    }

    // Decode field values
    const data: any = {};
    for (let j = 0; j < schema.fields.length; j++) {
      const field = schema.fields[j];
      const encodedValue = values[j + 1]; // +1 because timestamp is at index 0

      const decodedValue = decodeValue(encodedValue, previousValues[field.name], field.type);
      data[field.name] = decodedValue;
      previousValues[field.name] = decodedValue;
    }

    dataPoints.push({
      timestamp: new Date(timestamp).toISOString(),
      data,
    });
  }

  return dataPoints;
}

/**
 * Decode a single value
 */
function decodeValue(encodedValue: string, previousValue: any, type: string): any {
  // Null
  if (encodedValue === '∅') {
    return null;
  }

  // Repeat marker
  if (encodedValue === '=') {
    return previousValue;
  }

  // Boolean
  if (type === 'b:bool') {
    return encodedValue === '1';
  }

  // Number (with differential)
  if (type === 'f:float' || type === 'd:int') {
    if (encodedValue.startsWith('+') || encodedValue.startsWith('-')) {
      // Differential value
      const diff = parseFloat(encodedValue);
      return (previousValue || 0) + diff;
    }
    return parseFloat(encodedValue);
  }

  // String
  if (type === 'i:string' || type === 's:symbol') {
    return encodedValue.replace(/¦/g, '|');
  }

  // Array
  if (type === 'a:array') {
    return JSON.parse(encodedValue.replace(/¦/g, '|'));
  }

  // Object
  if (type === 'o:object') {
    return JSON.parse(encodedValue.replace(/¦/g, '|'));
  }

  return encodedValue;
}
