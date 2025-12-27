/**
 * TSLN (Time-Series Lean Notation)
 * Ultra-compact serialization format for AI-optimized time-series data
 *
 * @packageDocumentation
 */

// Core functionality
export {
  convertToTSLN,
  decodeTSLN,
  estimateTSLNTokens,
  compareFormats,
  convertOptimizedToTSLN,
  getTSLNExplanationFromResult,
} from './core/converter';

export {
  analyzeDataset,
  recommendEncodingStrategy,
} from './core/type-analyzer';

export {
  generateSchema,
  generateSchemaHeader,
  parseSchemaHeader,
  getTSLNExplanation,
  optimizeSchema,
} from './core/schema';

// Type definitions
export type {
  BufferedDataPoint,
  TSLNFieldType,
  TSLNOptions,
  TSLNSchema,
  TSLNSchemaField,
  TSLNResult,
  DatasetAnalysis,
  FieldTypeAnalysis,
  FormatComparison,
} from './types';

// Version
export const VERSION = '1.0.0';
