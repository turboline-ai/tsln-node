import { BufferedDataPoint } from '../services/stream-buffer.service';

/**
 * TSLN Type Analyzer
 * Analyzes data patterns to determine optimal encoding strategies
 */

export type TSLNFieldType =
  | 't:delta'      // Timestamp with delta encoding
  | 't:interval'   // Timestamp with interval encoding (regular spacing)
  | 't:absolute'   // Timestamp absolute (fallback)
  | 'i:string'     // String identifier (categorical)
  | 's:symbol'     // Symbol/ticker (high repeat rate)
  | 'f:float'      // Float number (supports differential)
  | 'd:int'        // Integer (supports differential)
  | 'b:bool'       // Boolean (0/1)
  | 'e:enum'       // Enum (index into predefined values)
  | 'a:array'      // Array (JSON notation)
  | 'o:object';    // Object (JSON notation)

export interface FieldTypeAnalysis {
  fieldName: string;
  type: TSLNFieldType;

  // Statistical properties
  uniqueValueCount: number;
  totalCount: number;
  repeatRate: number; // 0-1, higher = more repetition

  // For numeric types
  isNumeric: boolean;
  isInteger?: boolean;
  volatility?: number; // Coefficient of variation
  trend?: 'increasing' | 'decreasing' | 'stable';

  // For categorical types
  topValues?: Array<{ value: any; count: number }>;

  // Encoding recommendations
  useDifferential?: boolean; // For numeric fields
  useRepeatMarkers?: boolean; // For high-repeat fields
  useRunLength?: boolean; // For stable sequences
}

export interface DatasetAnalysis {
  totalPoints: number;
  fieldAnalyses: Map<string, FieldTypeAnalysis>;

  // Timestamp analysis
  hasTimestamp: boolean;
  timestampField?: string;
  timestampInterval?: number; // Average ms between points
  isRegularInterval?: boolean; // Whether timestamps are evenly spaced
  baseTimestamp?: string;

  // Overall characteristics
  datasetVolatility: number; // Average volatility across numeric fields
  compressionPotential: number; // 0-1, higher = more compressible
}

/**
 * Analyze dataset and recommend optimal TSLN encoding strategies
 */
export function analyzeDataset(dataPoints: BufferedDataPoint[]): DatasetAnalysis {
  if (dataPoints.length === 0) {
    return {
      totalPoints: 0,
      fieldAnalyses: new Map(),
      hasTimestamp: false,
      datasetVolatility: 0,
      compressionPotential: 0,
    };
  }

  // Extract and analyze all fields
  const fieldData = extractFieldData(dataPoints);
  const fieldAnalyses = new Map<string, FieldTypeAnalysis>();

  for (const [fieldName, values] of fieldData.entries()) {
    fieldAnalyses.set(fieldName, analyzeField(fieldName, values));
  }

  // Analyze timestamps
  const timestampAnalysis = analyzeTimestamps(dataPoints);

  // Calculate overall metrics
  const numericFields = Array.from(fieldAnalyses.values()).filter(f => f.isNumeric);
  const datasetVolatility = numericFields.length > 0
    ? numericFields.reduce((sum, f) => sum + (f.volatility || 0), 0) / numericFields.length
    : 0;

  // Compression potential based on repeat rates and volatility
  const allFields = Array.from(fieldAnalyses.values());
  const avgRepeatRate = allFields.reduce((sum, f) => sum + f.repeatRate, 0) / allFields.length;
  const compressionPotential = (avgRepeatRate + (1 - Math.min(datasetVolatility, 1))) / 2;

  return {
    totalPoints: dataPoints.length,
    fieldAnalyses,
    ...timestampAnalysis,
    datasetVolatility,
    compressionPotential,
  };
}

/**
 * Extract all field values from dataset
 */
function extractFieldData(dataPoints: BufferedDataPoint[]): Map<string, any[]> {
  const fieldData = new Map<string, any[]>();

  for (const point of dataPoints) {
    const flattened = flattenObject(point.data);

    for (const [key, value] of Object.entries(flattened)) {
      if (!fieldData.has(key)) {
        fieldData.set(key, []);
      }
      fieldData.get(key)!.push(value);
    }
  }

  return fieldData;
}

/**
 * Analyze a single field to determine optimal type and encoding
 */
function analyzeField(fieldName: string, values: any[]): FieldTypeAnalysis {
  const totalCount = values.length;
  const nonNullValues = values.filter(v => v !== null && v !== undefined);

  // Count unique values
  const uniqueValues = new Set(nonNullValues);
  const uniqueValueCount = uniqueValues.size;
  const repeatRate = 1 - (uniqueValueCount / totalCount);

  // Determine base type
  const sampleValue = nonNullValues[0];
  let type: TSLNFieldType;
  let isNumeric = false;
  let isInteger: boolean | undefined;
  let volatility: number | undefined;
  let trend: 'increasing' | 'decreasing' | 'stable' | undefined;

  // Type detection
  if (typeof sampleValue === 'boolean') {
    type = 'b:bool';
  } else if (typeof sampleValue === 'number') {
    isNumeric = true;
    isInteger = nonNullValues.every(v => Number.isInteger(v));
    type = isInteger ? 'd:int' : 'f:float';

    // Calculate volatility (coefficient of variation)
    const numericValues = nonNullValues.filter(v => typeof v === 'number') as number[];
    volatility = calculateVolatility(numericValues);
    trend = detectTrend(numericValues);
  } else if (typeof sampleValue === 'string') {
    // Distinguish between symbols (short, high repeat) and general strings
    const avgLength = nonNullValues.reduce((sum, v) => sum + String(v).length, 0) / nonNullValues.length;
    const isSymbolLike = avgLength < 15 && repeatRate > 0.3;
    type = isSymbolLike ? 's:symbol' : 'i:string';
  } else if (Array.isArray(sampleValue)) {
    type = 'a:array';
  } else if (typeof sampleValue === 'object') {
    type = 'o:object';
  } else {
    type = 'i:string'; // Fallback
  }

  // Get top values for categorical data
  let topValues: Array<{ value: any; count: number }> | undefined;
  if (uniqueValueCount < 20 && !isNumeric) {
    const valueCounts = new Map<any, number>();
    for (const value of nonNullValues) {
      valueCounts.set(value, (valueCounts.get(value) || 0) + 1);
    }
    topValues = Array.from(valueCounts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }

  // Encoding recommendations
  const useDifferential = isNumeric && volatility !== undefined && volatility < 0.5;
  const useRepeatMarkers = repeatRate > 0.4;
  const useRunLength = detectRunLength(values) > 3;

  return {
    fieldName,
    type,
    uniqueValueCount,
    totalCount,
    repeatRate,
    isNumeric,
    isInteger,
    volatility,
    trend,
    topValues,
    useDifferential,
    useRepeatMarkers,
    useRunLength,
  };
}

/**
 * Analyze timestamp patterns
 */
function analyzeTimestamps(dataPoints: BufferedDataPoint[]): {
  hasTimestamp: boolean;
  timestampField?: string;
  timestampInterval?: number;
  isRegularInterval?: boolean;
  baseTimestamp?: string;
} {
  if (dataPoints.length === 0) {
    return { hasTimestamp: false };
  }

  // Check if points have timestamp field
  const hasTimestamp = dataPoints.every(p => p.timestamp);
  if (!hasTimestamp) {
    return { hasTimestamp: false };
  }

  const timestamps = dataPoints.map(p => new Date(p.timestamp).getTime());
  const baseTimestamp = dataPoints[0].timestamp;

  // Calculate intervals
  const intervals: number[] = [];
  for (let i = 1; i < timestamps.length; i++) {
    intervals.push(timestamps[i] - timestamps[i - 1]);
  }

  if (intervals.length === 0) {
    return {
      hasTimestamp: true,
      timestampField: 'timestamp',
      baseTimestamp,
      isRegularInterval: true,
      timestampInterval: 0,
    };
  }

  const avgInterval = intervals.reduce((sum, val) => sum + val, 0) / intervals.length;

  // Check if intervals are regular (within 10% variance)
  const intervalVariance = intervals.reduce((sum, val) => sum + Math.abs(val - avgInterval), 0) / intervals.length;
  const isRegularInterval = intervalVariance < avgInterval * 0.1;

  return {
    hasTimestamp: true,
    timestampField: 'timestamp',
    timestampInterval: Math.round(avgInterval),
    isRegularInterval,
    baseTimestamp,
  };
}

/**
 * Calculate coefficient of variation for numeric data
 */
function calculateVolatility(values: number[]): number {
  if (values.length === 0) return 0;

  const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
  if (mean === 0) return 0;

  const variance = values.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / values.length;
  const stdDev = Math.sqrt(variance);

  return stdDev / Math.abs(mean); // Coefficient of variation
}

/**
 * Detect trend in numeric sequence
 */
function detectTrend(values: number[]): 'increasing' | 'decreasing' | 'stable' {
  if (values.length < 2) return 'stable';

  let increases = 0;
  let decreases = 0;

  for (let i = 1; i < values.length; i++) {
    if (values[i] > values[i - 1]) increases++;
    else if (values[i] < values[i - 1]) decreases++;
  }

  const increaseRate = increases / (values.length - 1);
  const decreaseRate = decreases / (values.length - 1);

  if (increaseRate > 0.6) return 'increasing';
  if (decreaseRate > 0.6) return 'decreasing';
  return 'stable';
}

/**
 * Detect longest run of identical values
 */
function detectRunLength(values: any[]): number {
  if (values.length === 0) return 0;

  let maxRun = 1;
  let currentRun = 1;

  for (let i = 1; i < values.length; i++) {
    if (values[i] === values[i - 1]) {
      currentRun++;
      maxRun = Math.max(maxRun, currentRun);
    } else {
      currentRun = 1;
    }
  }

  return maxRun;
}

/**
 * Flatten nested objects with dot notation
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
      flattened[newKey] = value; // Keep arrays intact
    } else if (typeof value === 'object' && !(value instanceof Date)) {
      Object.assign(flattened, flattenObject(value, newKey));
    } else {
      flattened[newKey] = value;
    }
  }

  return flattened;
}

/**
 * Recommend best encoding strategy for a field
 */
export function recommendEncodingStrategy(analysis: FieldTypeAnalysis): {
  primaryStrategy: string;
  secondaryStrategies: string[];
  estimatedCompression: number; // 0-1, higher = more compression
} {
  const strategies: string[] = [];
  let compression = 0;

  if (analysis.useDifferential) {
    strategies.push('differential');
    compression += 0.4;
  }

  if (analysis.useRepeatMarkers) {
    strategies.push('repeat-markers');
    compression += analysis.repeatRate * 0.5;
  }

  if (analysis.useRunLength) {
    strategies.push('run-length');
    compression += 0.3;
  }

  const primaryStrategy = strategies[0] || 'none';
  const secondaryStrategies = strategies.slice(1);

  return {
    primaryStrategy,
    secondaryStrategies,
    estimatedCompression: Math.min(compression, 0.9),
  };
}
