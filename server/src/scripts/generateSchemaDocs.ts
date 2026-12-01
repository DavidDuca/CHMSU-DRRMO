import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderSchemaDocs } from './schemaDocs';

/** Rewrites the generated section of docs/DATABASE_SCHEMA.md from the real Mongoose models. */
const file = join(__dirname, '../../../docs/DATABASE_SCHEMA.md');
const BEGIN = '<!-- BEGIN GENERATED -->';
const END = '<!-- END GENERATED -->';
const doc = readFileSync(file, 'utf8');
const i = doc.indexOf(BEGIN);
const j = doc.indexOf(END);
if (i < 0 || j < 0) throw new Error('Markers not found in DATABASE_SCHEMA.md');
writeFileSync(file, `${doc.slice(0, i + BEGIN.length)}\n\n${renderSchemaDocs()}\n${doc.slice(j)}`);
 
console.log('docs/DATABASE_SCHEMA.md updated');
