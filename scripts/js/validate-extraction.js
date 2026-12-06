#!/usr/bin/env node
/**
 * Validate the recursive structure emitted by extract-structure-v2.js.
 *
 * Usage: node scripts/js/validate-extraction.js <file.json>
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Return errors and warnings without printing, so callers can test the contract. */
export function validateExtraction(data) {
  const errors = [];
  const warnings = [];

  function visit(node, location) {
    if (!isRecord(node)) {
      errors.push(location + ': expected an object');
      return;
    }

    if (typeof node.tag !== 'string' || node.tag.length === 0) {
      errors.push(location + '.tag: expected a non-empty string');
    }

    if (!isRecord(node.rect)) {
      errors.push(location + '.rect: expected an object with finite x, y, width and height');
    } else {
      for (const key of ['x', 'y', 'width', 'height']) {
        if (typeof node.rect[key] !== 'number' || !Number.isFinite(node.rect[key])) {
          errors.push(location + '.rect.' + key + ': expected a finite number');
        }
      }
      for (const key of ['width', 'height']) {
        if (typeof node.rect[key] === 'number' && node.rect[key] < 0) {
          errors.push(location + '.rect.' + key + ': must not be negative');
        }
      }
      if (node.rect.width === 0 || node.rect.height === 0) {
        warnings.push(location + ': zero-size rectangle');
      }
    }

    if (!Array.isArray(node.children)) {
      errors.push(location + '.children: expected an array');
    } else {
      node.children.forEach((child, index) => visit(child, location + '.children[' + index + ']'));
    }

    if (node.text !== undefined && typeof node.text !== 'string') {
      errors.push(location + '.text: expected a string when present');
    }
    if (node.id !== undefined && node.id !== null && typeof node.id !== 'string') {
      errors.push(location + '.id: expected a string or null when present');
    }
    if (node.classes !== undefined && typeof node.classes !== 'string') {
      errors.push(location + '.classes: expected a string when present');
    }
    if (node.attrs !== undefined && !isRecord(node.attrs)) {
      errors.push(location + '.attrs: expected an object when present');
    }
  }

  if (!isRecord(data)) {
    errors.push('root: expected a structure node object');
  } else {
    visit(data, 'root');
  }

  return { valid: errors.length === 0, errors, warnings };
}

function main() {
  const file = process.argv[2];
  if (!file) {
    process.stderr.write('Usage: node scripts/js/validate-extraction.js <file.json>\n');
    return 2;
  }

  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    process.stderr.write('Cannot read valid JSON from ' + file + ': ' + error.message + '\n');
    return 2;
  }

  const report = validateExtraction(data);
  process.stdout.write('\nValidation Report for ' + file + '\n');
  process.stdout.write('  Errors:   ' + report.errors.length + '\n');
  process.stdout.write('  Warnings: ' + report.warnings.length + '\n');
  for (const error of report.errors) process.stdout.write('  ✗ ' + error + '\n');
  for (const warning of report.warnings) process.stdout.write('  ⚠ ' + warning + '\n');
  process.stdout.write(report.valid ? '\n  ✓ Extraction PASSED\n' : '\n  ✗ Extraction FAILED\n');
  return report.valid ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main();
}
