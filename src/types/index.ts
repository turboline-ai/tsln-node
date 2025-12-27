/**
 * TSLN Type Definitions
 */

export interface BufferedDataPoint {
  timestamp: string;  // ISO-8601 format
  data: any;          // Arbitrary data structure
}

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

export interface TSLNOptions {
  // Timestamp options
  timestampMode?: 'delta' | 'interval' | 'absolute';
  baseTimestamp?: string;

  // Encoding options
  enableDifferential?: boolean;        // default: true
  enableRepeatMarkers?: boolean;       // default: true
  enableRunLength?: boolean;           // default: false

  // Formatting options
  precision?: number;                  // default: 2
  maxStringLength?: number;            // default: unlimited

  // Schema options
  maxFields?: number;                  // default: 50
  prioritizeCompression?: boolean;     // default: true

  // Performance options
  minRepeatForRLE?: number;           // default: 3
}

export interface TSLNSchema {
  version: string;
  fields: TSLNSchemaField[];

  // Timestamp configuration
  timestampMode: 'delta' | 'interval' | 'absolute';
  baseTimestamp?: string;
  expectedInterval?: number; // ms between points

  // Encoding configuration
  enableDifferential: boolean;
  enableRepeatMarkers: boolean;
  enableRunLength: boolean;

  // Metadata
  totalFields: number;
  estimatedCompression: number; // 0-1
}

export interface TSLNSchemaField {
  name: string;
  type: TSLNFieldType;
  position: number; // Position in output (0-based)

  // Encoding strategies for this field
  useDifferential?: boolean;
  useRepeatMarkers?: boolean;

  // For enum types
  enumValues?: any[];

  // Statistics (for metadata)
  repeatRate?: number;
  volatility?: number;
}

export interface TSLNResult {
  tsln: string;                       // Encoded TSLN string
  schema: TSLNSchema;                 // Generated schema
  analysis: DatasetAnalysis;          // Dataset characteristics
  statistics: {
    originalSize: number;             // Bytes
    tslnSize: number;                 // Bytes
    compressionRatio: number;         // 0-1
    estimatedTokens: number;
    estimatedTokenSavings: number;    // vs JSON
  };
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

export interface FormatComparison {
  json: { size: number; tokens: number };
  csv: { size: number; tokens: number };
  toon: { size: number; tokens: number };
  tsln: { size: number; tokens: number };
  bestFormat: 'json' | 'csv' | 'toon' | 'tsln';
  savings: number; // percentage
}
