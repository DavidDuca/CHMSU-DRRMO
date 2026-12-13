/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from 'mongoose';
import '../models'; // registers every model

const fmt = (v: unknown): string => (typeof v === 'function' ? '(computed)' : v instanceof Date ? 'date' : JSON.stringify(v));

function describe(path: string, st: any): { type: string; notes: string[] } {
  const o = st.options ?? {};
  const notes: string[] = [];
  let type = st.instance === 'ObjectID' ? 'ObjectId' : st.instance;
  if (st.instance === 'Array') {
    const inner = st.caster?.instance === 'ObjectID' ? 'ObjectId' : st.caster?.instance;
    type = st.schema ? 'Array<object>' : `Array<${inner ?? 'Mixed'}>`;
  }
  if (o.required) notes.push('required');
  if (o.unique) notes.push('unique');
  if (o.ref) notes.push(`ref → ${typeof o.ref === 'string' ? o.ref : 'model'}`);
  const en = st.enumValues?.length ? st.enumValues : st.caster?.enumValues;
  if (en?.length) notes.push(`one of: ${en.filter((x: unknown) => x !== null).join(', ')}`);
  if (o.default !== undefined) notes.push(`default: ${fmt(o.default)}`);
  if (o.maxlength) notes.push(`max ${o.maxlength} chars`);
  if (o.lowercase) notes.push('lowercase');
  if (o.uppercase) notes.push('uppercase');
  void path;
  return { type, notes };
}

function rows(schema: mongoose.Schema, prefix = ''): string[] {
  const out: string[] = [];
  const hasTimestamps = !!schema.get('timestamps');
  for (const [name, st] of Object.entries(schema.paths) as [string, any][]) {
    if (name === '__v') continue;
    const isAutoId = name === '_id' && st.instance !== 'String'; // Counter uses a custom string _id, which is worth showing
    if (isAutoId) continue;
    // Only hide createdAt/updatedAt when Mongoose manages them; AuditLog declares its own createdAt
    if (!prefix && hasTimestamps && (name === 'createdAt' || name === 'updatedAt')) continue;
    const d = describe(name, st);
    out.push(`| \`${prefix}${name}\` | ${d.type} | ${d.notes.join('; ') || ''} |`);
    if (st.schema) out.push(...rows(st.schema, `${prefix}${name}${st.$isMongooseDocumentArray ? '[]' : ''}.`));
  }
  return out;
}

function indexes(schema: mongoose.Schema): string[] {
  return schema.indexes().map(([fields, opts]) => {
    const f = Object.entries(fields as Record<string, number | string>).map(([k, v]) => `${k}: ${v}`).join(', ');
    const flags = [opts?.unique && 'unique', opts?.partialFilterExpression && 'partial', opts?.sparse && 'sparse'].filter(Boolean);
    return `- \`{ ${f} }\`${flags.length ? ` (${flags.join(', ')})` : ''}`;
  });
}

export function renderSchemaDocs(): string {
  const names = Object.keys(mongoose.models).sort();
  const parts: string[] = [];
  for (const name of names) {
    const m = mongoose.models[name];
    const schema = m.schema;
    const timestamps = schema.get('timestamps') ? ' · timestamps: `createdAt`, `updatedAt`' : '';
    parts.push(`### ${name}\n\nCollection: \`${m.collection.name}\`${timestamps}\n`);
    parts.push('| Field | Type | Details |\n|---|---|---|');
    parts.push(...rows(schema));
    const idx = indexes(schema);
    parts.push(`\n**Indexes**\n\n${idx.length ? idx.join('\n') : '- (only `_id`)'}\n`);
  }
  return parts.join('\n');
}
