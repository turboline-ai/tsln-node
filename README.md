# @turboline/tsln

**TSLN (Time-Series Lean Notation)** - Ultra-compact serialization format for AI-optimized time-series data

[![npm version](https://badge.fury.io/js/%40turboline%2Ftsln.svg)](https://www.npmjs.com/package/@turboline/tsln-node)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

## Overview

TSLN achieves **74% token reduction** compared to JSON through intelligent compression strategies optimized for time-series data sent to Large Language Models (LLMs).

**[Read our whitepaper](https://github.com/turboline-ai/tsln/blob/main/TSLN_Whitepaper.pdf)**

### Key Benefits

- **74% token reduction** vs JSON
- **40% improvement** over TOON format
- **100% lossless** compression
- **<50ms encoding** for 500 data points
- **LLM-compatible** text-based format

## Installation

```bash
npm install @turboline/tsln
```

## Quick Start

```typescript
import { convertToTSLN, decodeTSLN } from '@turboline/tsln';

// Your time-series data
const data = [
  { timestamp: '2025-12-27T10:00:00Z', data: { symbol: 'BTC', price: 50000, volume: 1234567 } },
  { timestamp: '2025-12-27T10:00:01Z', data: { symbol: 'BTC', price: 50125.50, volume: 1246907 } }
];

// Convert to TSLN
const result = convertToTSLN(data);
console.log(result.tsln);
// Output:
// # TSLN/1.0
// # Schema: t:timestamp s:symbol f:price d:volume
// # Base: 2025-12-27T10:00:00Z
// # Interval: 1000ms
// # Encoding: differential, repeat=
// ---
// 0|BTC|50000.00|1234567
// 1|=|+125.50|+12340

// Check compression stats
console.log(`Compression: ${result.statistics.compressionRatio * 100}%`);
console.log(`Original tokens: ${Math.ceil(result.statistics.originalSize / 4)}`);
console.log(`TSLN tokens: ${result.statistics.estimatedTokens}`);
console.log(`Token savings: ${result.statistics.estimatedTokenSavings}`);

// Decode back to original format
const decoded = decodeTSLN(result.tsln);
console.log(decoded); // Original data restored
```

## Performance

### Compression Results

| Dataset Type | Data Points | Compression | Token Savings |
|--------------|-------------|-------------|---------------|
| Crypto (volatile) | 500 | 74% | 14,832 tokens |
| Stocks (stable) | 400 | 76% | 11,880 tokens |
| News (text) | 50 | 67% | 2,093 tokens |
| IoT Sensors | 1,000 | 75% | 18,500 tokens |

### Cost Analysis (GPT-4)

**Per-Analysis Cost (500 data points):**

| Format | Tokens | Cost | Annual (1K/day) |
|--------|--------|------|-----------------|
| JSON | 20,029 | $0.0401 | $14,616 |
| CSV | 10,416 | $0.0208 | $7,592 |
| TOON | 9,708 | $0.0194 | $7,081 |
| **TSLN** | **5,197** | **$0.0104** | **$3,796** |

**Annual Savings: $10,820 (74% reduction)**

## API Reference

### `convertToTSLN(dataPoints, options?)`

Converts time-series data to TSLN format.

**Parameters:**
- `dataPoints`: Array of `BufferedDataPoint` objects
- `options`: Optional `TSLNOptions` configuration

**Returns:** `TSLNResult` object containing:
- `tsln`: Encoded TSLN string
- `schema`: Generated schema information
- `statistics`: Compression statistics
- `analysis`: Dataset characteristics

**Example:**

```typescript
const result = convertToTSLN(data, {
  timestampMode: 'interval',  // 'delta' | 'interval' | 'absolute'
  enableDifferential: true,
  enableRepeatMarkers: true,
  precision: 2
});
```

### `decodeTSLN(tslnString)`

Decodes TSLN format back to original data.

**Parameters:**
- `tslnString`: TSLN formatted string

**Returns:** Array of `BufferedDataPoint` objects

**Example:**

```typescript
const originalData = decodeTSLN(result.tsln);
```

### `compareFormats(dataPoints)`

Compares TSLN with JSON, CSV, and TOON formats.

**Parameters:**
- `dataPoints`: Array of `BufferedDataPoint` objects

**Returns:** `FormatComparison` object with size and token counts

**Example:**

```typescript
const comparison = compareFormats(data);
console.log(`Best format: ${comparison.bestFormat}`);
console.log(`Savings: ${comparison.savings}%`);
```

## Configuration Options

```typescript
interface TSLNOptions {
  // Timestamp options
  timestampMode?: 'delta' | 'interval' | 'absolute';  // default: auto-detect
  baseTimestamp?: string;

  // Encoding options
  enableDifferential?: boolean;        // default: true
  enableRepeatMarkers?: boolean;       // default: true

  // Formatting options
  precision?: number;                  // default: 2
  maxStringLength?: number;            // default: unlimited

  // Schema options
  maxFields?: number;                  // default: 50
  prioritizeCompression?: boolean;     // default: true
}
```

## How It Works

TSLN uses four key strategies:

1. **Relative Timestamps**: `2025-12-27T10:00:00Z` (24 chars) → `0` (1 char)
2. **Differential Encoding**: `50000, 50125, 50250` → `50000, +125, +125`
3. **Repeat Markers**: `BTC, BTC, BTC` → `BTC, =, =`
4. **Schema-First Design**: Define structure once, not per record

## Use Cases

### Ideal For:
- Real-time cryptocurrency/stock analytics
- IoT sensor data analysis
- High-frequency time-series data
- Cost-sensitive AI applications
- Regular interval data streams

### Not Ideal For:
- Deeply nested JSON documents
- One-off single records
- Human-readable exports
- Legacy system integration (without converters)

## Documentation

- **[Full Specification](./docs/README.md)** - Complete technical specification
- **[Quick Reference](./docs/Reference.md)** - Quick start guide with common patterns
- **[GitHub Repository](https://github.com/turboline-ai/tsln-node)** - Source code and examples

## Testing

Run the test suite:

```bash
npm test
```

Run the demo:

```bash
npm run demo
```

## Contributing

Contributions are welcome! Please see our [Contributing Guide](CONTRIBUTING.md) for details.

## License

MIT License - see [LICENSE](LICENSE) file for details

## About

Developed by the Turboline team to reduce AI token costs by 74% for real-time analytics applications.

**Contact:** dev@turboline.ai

## Links

- **NPM Package**: [@turboline/tsln](https://www.npmjs.com/package/@turboline/tsln)
- **GitHub**: [turboline-ai/tsln-node](https://github.com/turboline-ai/tsln-node)
- **Issues**: [Report Issues](https://github.com/turboline-ai/tsln-node/issues)
- **Go Implementation**: [turboline-ai/tsln-go](https://github.com/turboline-ai/tsln-go)

---

**Made by Turboline**
