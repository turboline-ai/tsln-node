import { DatasetAnalysis, FieldTypeAnalysis, TSLNFieldType } from './tsln-type-analyzer.util';

/**
 * TSLN Schema Management
 * Generates and optimizes schemas for TSLN encoding
 */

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

/**
 * Generate optimal TSLN schema from dataset analysis
 */
export function generateSchema(
  analysis: DatasetAnalysis,
  options: {
    maxFields?: number;
    prioritizeCompression?: boolean;
  } = {}
): TSLNSchema {
  const { maxFields = 50, prioritizeCompression = true } = options;

  // Convert field analyses to schema fields
  let schemaFields: TSLNSchemaField[] = [];
  let position = 0;

  // Always put timestamp first if available
  if (analysis.hasTimestamp && analysis.timestampField) {
    // Timestamp is handled separately, not in schema fields
    // It appears at the start of each row automatically
  }

  // Sort fields for optimal ordering
  const sortedFields = sortFieldsForSchema(
    Array.from(analysis.fieldAnalyses.values()),
    prioritizeCompression
  );

  // Limit fields if necessary
  const fieldsToInclude = sortedFields.slice(0, maxFields);

  for (const fieldAnalysis of fieldsToInclude) {
    schemaFields.push({
      name: fieldAnalysis.fieldName,
      type: fieldAnalysis.type,
      position: position++,
      useDifferential: fieldAnalysis.useDifferential,
      useRepeatMarkers: fieldAnalysis.useRepeatMarkers,
      repeatRate: fieldAnalysis.repeatRate,
      volatility: fieldAnalysis.volatility,
      enumValues: fieldAnalysis.topValues?.slice(0, 10).map(tv => tv.value),
    });
  }

  // Determine timestamp mode
  let timestampMode: 'delta' | 'interval' | 'absolute' = 'delta';
  if (analysis.isRegularInterval && analysis.timestampInterval) {
    timestampMode = 'interval';
  }

  // Calculate overall compression estimate
  const compressionEstimates = schemaFields.map(f => {
    let estimate = 0;
    if (f.useDifferential) estimate += 0.3;
    if (f.useRepeatMarkers && f.repeatRate) estimate += f.repeatRate * 0.4;
    return estimate;
  });
  const estimatedCompression = compressionEstimates.length > 0
    ? compressionEstimates.reduce((sum, val) => sum + val, 0) / compressionEstimates.length
    : 0;

  return {
    version: 'TSLN/1.0',
    fields: schemaFields,
    timestampMode,
    baseTimestamp: analysis.baseTimestamp,
    expectedInterval: analysis.timestampInterval,
    enableDifferential: schemaFields.some(f => f.useDifferential),
    enableRepeatMarkers: schemaFields.some(f => f.useRepeatMarkers),
    enableRunLength: false, // Can be enabled in future iterations
    totalFields: schemaFields.length,
    estimatedCompression,
  };
}

/**
 * Sort fields for optimal schema ordering
 * Strategy: High-repeat fields first (better for compression)
 */
function sortFieldsForSchema(
  fields: FieldTypeAnalysis[],
  prioritizeCompression: boolean
): FieldTypeAnalysis[] {
  if (!prioritizeCompression) {
    return fields.sort((a, b) => a.fieldName.localeCompare(b.fieldName));
  }

  // Sort by compression potential (repeat rate + differential potential)
  return fields.sort((a, b) => {
    const scoreA = calculateCompressionScore(a);
    const scoreB = calculateCompressionScore(b);
    return scoreB - scoreA; // Higher score first
  });
}

/**
 * Calculate compression score for field ordering
 */
function calculateCompressionScore(field: FieldTypeAnalysis): number {
  let score = 0;

  // High repeat rate = better compression
  score += field.repeatRate * 50;

  // Differential encoding potential
  if (field.useDifferential) {
    score += 30;
  }

  // Low volatility = better differential compression
  if (field.volatility !== undefined) {
    score += (1 - Math.min(field.volatility, 1)) * 20;
  }

  return score;
}

/**
 * Generate schema header string for TSLN output
 */
export function generateSchemaHeader(schema: TSLNSchema): string {
  const lines: string[] = [];

  lines.push(`# ${schema.version}`);

  // Schema definition
  const schemaLine = schema.fields
    .map(f => {
      // Format: fieldName:type
      const typeCode = f.type.split(':')[0]; // 't', 'i', 's', 'f', 'd', 'b', 'e', 'a', 'o'
      return `${typeCode}:${f.name}`;
    })
    .join(' ');

  lines.push(`# Schema: t:timestamp ${schemaLine}`);

  // Timestamp configuration
  if (schema.baseTimestamp) {
    lines.push(`# Base: ${schema.baseTimestamp}`);
  }
  if (schema.timestampMode === 'interval' && schema.expectedInterval) {
    lines.push(`# Interval: ${schema.expectedInterval}ms`);
  }

  // Encoding strategies
  const strategies: string[] = [];
  if (schema.enableDifferential) strategies.push('differential');
  if (schema.enableRepeatMarkers) strategies.push('repeat=');
  if (schema.enableRunLength) strategies.push('run-length');

  if (strategies.length > 0) {
    lines.push(`# Encoding: ${strategies.join(', ')}`);
  }

  return lines.join('\n');
}

/**
 * Parse TSLN schema from header (for decoding)
 */
export function parseSchemaHeader(headerLines: string[]): TSLNSchema {
  const schema: Partial<TSLNSchema> = {
    version: 'TSLN/1.0',
    fields: [],
    timestampMode: 'delta',
    enableDifferential: false,
    enableRepeatMarkers: false,
    enableRunLength: false,
    totalFields: 0,
    estimatedCompression: 0,
  };

  for (const line of headerLines) {
    if (!line.startsWith('#')) continue;

    const content = line.substring(1).trim();

    if (content.startsWith('TSLN/')) {
      schema.version = content;
    } else if (content.startsWith('Schema:')) {
      const schemaStr = content.substring('Schema:'.length).trim();
      const fieldDefs = schemaStr.split(/\s+/);

      let position = 0;
      for (const fieldDef of fieldDefs) {
        if (!fieldDef.includes(':')) continue;

        const [typeCode, name] = fieldDef.split(':');

        // Skip timestamp (handled separately)
        if (name === 'timestamp') continue;

        // Map type code to full type
        const typeMap: Record<string, TSLNFieldType> = {
          't': 't:delta',
          'i': 'i:string',
          's': 's:symbol',
          'f': 'f:float',
          'd': 'd:int',
          'b': 'b:bool',
          'e': 'e:enum',
          'a': 'a:array',
          'o': 'o:object',
        };

        schema.fields!.push({
          name,
          type: typeMap[typeCode] || 'i:string',
          position: position++,
        });
      }
    } else if (content.startsWith('Base:')) {
      schema.baseTimestamp = content.substring('Base:'.length).trim();
    } else if (content.startsWith('Interval:')) {
      const intervalStr = content.substring('Interval:'.length).trim();
      schema.expectedInterval = parseInt(intervalStr);
      schema.timestampMode = 'interval';
    } else if (content.startsWith('Encoding:')) {
      const encodingStr = content.substring('Encoding:'.length).trim();
      schema.enableDifferential = encodingStr.includes('differential');
      schema.enableRepeatMarkers = encodingStr.includes('repeat=');
      schema.enableRunLength = encodingStr.includes('run-length');
    }
  }

  schema.totalFields = schema.fields!.length;

  return schema as TSLNSchema;
}

/**
 * Get TSLN format explanation for AI
 */
export function getTSLNExplanation(schema: TSLNSchema): string {
  const strategies: string[] = [];
  if (schema.enableDifferential) strategies.push('differential encoding (±values)');
  if (schema.enableRepeatMarkers) strategies.push('repeat markers (=)');
  if (schema.enableRunLength) strategies.push('run-length (*N)');

  return `Data Format: TSLN (Time-Series Lean Notation)
Version: ${schema.version}
Structure: Schema-first, pipe-delimited positional values
Timestamp Mode: ${schema.timestampMode} (base: ${schema.baseTimestamp || 'N/A'})
Fields: ${schema.fields.length} columns
Encoding: ${strategies.join(', ') || 'standard'}
Symbols: ∅=null, 1/0=boolean, +=increase, -=decrease, ==repeat
Benefits: ~75% more compact than JSON, ~40% more compact than TOON
Estimated Compression: ${Math.round(schema.estimatedCompression * 100)}%`;
}

/**
 * Optimize schema by reordering fields
 */
export function optimizeSchema(schema: TSLNSchema): TSLNSchema {
  // Sort fields by compression score
  const sortedFields = [...schema.fields].sort((a, b) => {
    const scoreA = (a.repeatRate || 0) * 50 + (a.useDifferential ? 30 : 0);
    const scoreB = (b.repeatRate || 0) * 50 + (b.useDifferential ? 30 : 0);
    return scoreB - scoreA;
  });

  // Update positions
  sortedFields.forEach((field, index) => {
    field.position = index;
  });

  return {
    ...schema,
    fields: sortedFields,
  };
}
