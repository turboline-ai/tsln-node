import { convertToTSLN, compareFormats, decodeTSLN, estimateTSLNTokens } from './tsln-converter.util';
import { BufferedDataPoint } from '../services/stream-buffer.service';

/**
 * Unit tests for TSLN (Time-Series Lean Notation) converter
 */

describe('TSLN Converter', () => {
  describe('convertToTSLN', () => {
    it('should convert simple crypto data to TSLN format', () => {
      const testData: BufferedDataPoint[] = [
        {
          timestamp: '2025-12-27T10:00:00.000Z',
          data: { symbol: 'BTC', price: 50000.00, volume: 1234567 }
        },
        {
          timestamp: '2025-12-27T10:00:01.000Z',
          data: { symbol: 'BTC', price: 50125.50, volume: 1246907 }
        },
        {
          timestamp: '2025-12-27T10:00:02.000Z',
          data: { symbol: 'BTC', price: 50214.75, volume: 1238007 }
        },
      ];

      const result = convertToTSLN(testData);

      expect(result.tsln).toBeDefined();
      expect(result.schema).toBeDefined();
      expect(result.analysis).toBeDefined();
      expect(result.statistics).toBeDefined();

      // Check schema
      expect(result.schema.version).toBe('TSLN/1.0');
      expect(result.schema.fields.length).toBeGreaterThan(0);
      expect(result.schema.timestampMode).toBeDefined();

      // Check TSLN output contains expected markers
      expect(result.tsln).toContain('# TSLN/1.0');
      expect(result.tsln).toContain('# Schema:');
      expect(result.tsln).toContain('---');

      // Check token efficiency
      expect(result.statistics.compressionRatio).toBeGreaterThan(0);
      expect(result.statistics.estimatedTokens).toBeLessThan(result.statistics.originalSize / 4);

      console.log('TSLN Output:', result.tsln);
      console.log('Compression Ratio:', Math.round(result.statistics.compressionRatio * 100) + '%');
      console.log('Token Savings:', result.statistics.estimatedTokenSavings);
    });

    it('should use differential encoding for numeric values', () => {
      const testData: BufferedDataPoint[] = [
        {
          timestamp: '2025-12-27T10:00:00.000Z',
          data: { value: 100.00 }
        },
        {
          timestamp: '2025-12-27T10:00:01.000Z',
          data: { value: 102.50 }
        },
        {
          timestamp: '2025-12-27T10:00:02.000Z',
          data: { value: 104.75 }
        },
      ];

      const result = convertToTSLN(testData, {
        enableDifferential: true,
      });

      // Should contain differential markers (+ or -)
      const hasDifferentials = result.tsln.includes('+') || result.tsln.includes('-');
      expect(hasDifferentials).toBe(true);

      console.log('Differential Encoding Example:', result.tsln);
    });

    it('should use repeat markers for categorical data', () => {
      const testData: BufferedDataPoint[] = [
        {
          timestamp: '2025-12-27T10:00:00.000Z',
          data: { symbol: 'BTC', status: 'active' }
        },
        {
          timestamp: '2025-12-27T10:00:01.000Z',
          data: { symbol: 'BTC', status: 'active' }
        },
        {
          timestamp: '2025-12-27T10:00:02.000Z',
          data: { symbol: 'BTC', status: 'active' }
        },
      ];

      const result = convertToTSLN(testData, {
        enableRepeatMarkers: true,
      });

      // Should contain repeat markers (=)
      expect(result.tsln).toContain('=');

      console.log('Repeat Markers Example:', result.tsln);
    });

    it('should handle empty data gracefully', () => {
      const testData: BufferedDataPoint[] = [];

      const result = convertToTSLN(testData);

      expect(result.tsln).toContain('No data');
      expect(result.schema.fields.length).toBe(0);
      expect(result.statistics.estimatedTokens).toBe(0);
    });

    it('should handle nested objects by flattening', () => {
      const testData: BufferedDataPoint[] = [
        {
          timestamp: '2025-12-27T10:00:00.000Z',
          data: {
            price: { usd: 50000, eur: 45000 },
            market: { cap: 1000000000, volume: 50000000 }
          }
        },
      ];

      const result = convertToTSLN(testData);

      // Should flatten nested fields
      const hasNestedFields = result.schema.fields.some(f =>
        f.name.includes('price.') || f.name.includes('market.')
      );
      expect(hasNestedFields).toBe(true);

      console.log('Nested Object Handling:', result.tsln);
    });
  });

  describe('compareFormats', () => {
    it('should show TSLN as most efficient format', () => {
      const testData: BufferedDataPoint[] = Array.from({ length: 100 }, (_, i) => ({
        timestamp: new Date(Date.now() + i * 1000).toISOString(),
        data: {
          symbol: 'BTC',
          price: 50000 + Math.random() * 1000,
          volume: 1000000 + Math.random() * 100000,
          marketCap: 1000000000000,
        }
      }));

      const comparison = compareFormats(testData);

      console.log('\n=== Format Comparison ===');
      console.log('JSON:  ', comparison.json.tokens, 'tokens');
      console.log('CSV:   ', comparison.csv.tokens, 'tokens');
      console.log('TOON:  ', comparison.toon.tokens, 'tokens');
      console.log('TSLN:  ', comparison.tsln.tokens, 'tokens');
      console.log('Best:  ', comparison.bestFormat);
      console.log('Savings:', comparison.savings + '%');

      // TSLN should be the most efficient
      expect(comparison.bestFormat).toBe('tsln');
      expect(comparison.tsln.tokens).toBeLessThan(comparison.toon.tokens);
      expect(comparison.tsln.tokens).toBeLessThan(comparison.csv.tokens);
      expect(comparison.tsln.tokens).toBeLessThan(comparison.json.tokens);
    });
  });

  describe('decodeTSLN', () => {
    it('should decode TSLN back to original data', () => {
      const originalData: BufferedDataPoint[] = [
        {
          timestamp: '2025-12-27T10:00:00.000Z',
          data: { symbol: 'BTC', price: 50000.00, volume: 1234567 }
        },
        {
          timestamp: '2025-12-27T10:00:01.000Z',
          data: { symbol: 'BTC', price: 50125.50, volume: 1246907 }
        },
      ];

      const result = convertToTSLN(originalData);
      const decoded = decodeTSLN(result.tsln);

      expect(decoded.length).toBe(originalData.length);

      // Check first data point
      expect(decoded[0].data.symbol).toBe('BTC');
      expect(decoded[0].data.price).toBeCloseTo(50000.00, 1);

      console.log('Decode Test - Original:', originalData[0]);
      console.log('Decode Test - Decoded:', decoded[0]);
    });
  });

  describe('estimateTSLNTokens', () => {
    it('should estimate token count accurately', () => {
      const testString = 'This is a test string with 10 words in total here.';
      const tokens = estimateTSLNTokens(testString);

      // Should be roughly length / 4
      const expectedTokens = Math.ceil(testString.length / 4);
      expect(tokens).toBe(expectedTokens);
    });
  });

  describe('Real-world Crypto Data Test', () => {
    it('should efficiently compress volatile crypto data', () => {
      // Simulate realistic crypto data with volatility
      const testData: BufferedDataPoint[] = Array.from({ length: 300 }, (_, i) => {
        const basePrice = 50000;
        const volatility = Math.sin(i / 10) * 500 + Math.random() * 200;

        return {
          timestamp: new Date(Date.now() + i * 1000).toISOString(),
          data: {
            symbol: 'BTC',
            price: basePrice + volatility,
            volume: 1000000 + Math.random() * 500000,
            marketCap: 980000000000 + Math.random() * 20000000000,
            change24h: (Math.random() - 0.5) * 5,
          }
        };
      });

      const result = convertToTSLN(testData);

      console.log('\n=== Real-world Crypto Data Test ===');
      console.log('Data Points:', result.analysis.totalPoints);
      console.log('Original Size:', result.statistics.originalSize, 'bytes');
      console.log('TSLN Size:', result.statistics.tslnSize, 'bytes');
      console.log('Compression:', Math.round(result.statistics.compressionRatio * 100) + '%');
      console.log('Original Tokens:', Math.ceil(result.statistics.originalSize / 4));
      console.log('TSLN Tokens:', result.statistics.estimatedTokens);
      console.log('Token Savings:', result.statistics.estimatedTokenSavings);
      console.log('Dataset Volatility:', result.analysis.datasetVolatility.toFixed(3));
      console.log('Compression Potential:', result.analysis.compressionPotential.toFixed(3));

      // Verify significant compression
      expect(result.statistics.compressionRatio).toBeGreaterThan(0.5);
      expect(result.statistics.estimatedTokenSavings).toBeGreaterThan(1000);
    });
  });

  describe('Real-world Stock Data Test', () => {
    it('should efficiently compress stable stock data', () => {
      // Simulate realistic stock data with lower volatility
      const testData: BufferedDataPoint[] = Array.from({ length: 400 }, (_, i) => {
        const basePrice = 150;
        const drift = i * 0.01; // Slow upward trend
        const noise = Math.random() * 2;

        return {
          timestamp: new Date(Date.now() + i * 60000).toISOString(), // 1 min intervals
          data: {
            symbol: 'AAPL',
            price: basePrice + drift + noise,
            volume: 50000000 + Math.random() * 5000000,
            pe_ratio: 28.5,
            dividend: 0.92,
          }
        };
      });

      const result = convertToTSLN(testData);

      console.log('\n=== Real-world Stock Data Test ===');
      console.log('Data Points:', result.analysis.totalPoints);
      console.log('Compression:', Math.round(result.statistics.compressionRatio * 100) + '%');
      console.log('Token Savings:', result.statistics.estimatedTokenSavings);
      console.log('Dataset Volatility:', result.analysis.datasetVolatility.toFixed(3));

      // Stock data should compress well due to stability
      expect(result.statistics.compressionRatio).toBeGreaterThan(0.6);
      expect(result.analysis.datasetVolatility).toBeLessThan(0.1);
    });
  });

  describe('Real-world News Data Test', () => {
    it('should handle text-heavy news data', () => {
      // Simulate news data with text fields
      const testData: BufferedDataPoint[] = Array.from({ length: 50 }, (_, i) => {
        return {
          timestamp: new Date(Date.now() + i * 300000).toISOString(), // 5 min intervals
          data: {
            headline: `Breaking news headline number ${i}`,
            source: i % 3 === 0 ? 'Reuters' : i % 3 === 1 ? 'Bloomberg' : 'CNN',
            sentiment: Math.random() > 0.5 ? 'positive' : 'negative',
            relevance: Math.round(Math.random() * 100),
          }
        };
      });

      const result = convertToTSLN(testData);

      console.log('\n=== Real-world News Data Test ===');
      console.log('Data Points:', result.analysis.totalPoints);
      console.log('Compression:', Math.round(result.statistics.compressionRatio * 100) + '%');
      console.log('Token Savings:', result.statistics.estimatedTokenSavings);

      // News data has high categorical repeat rate (sources, sentiment)
      const categoricalFields = Array.from(result.analysis.fieldAnalyses.values())
        .filter(f => !f.isNumeric);
      const avgRepeatRate = categoricalFields.reduce((sum, f) => sum + f.repeatRate, 0) / categoricalFields.length;

      console.log('Avg Categorical Repeat Rate:', avgRepeatRate.toFixed(3));

      expect(result.statistics.compressionRatio).toBeGreaterThan(0.3);
    });
  });
});
