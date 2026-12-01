import { Request, Response } from 'express';
import { z } from 'zod';
import { ok, parse } from '../utils/http';
import * as a from '../services/analytics';

const dateParam = (isEnd: boolean) =>
  z.preprocess((v) => {
    if (v === '' || v === undefined) return undefined;
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T${isEnd ? '23:59:59.999' : '00:00:00.000'}Z`);
    return typeof v === 'string' ? new Date(v) : v;
  }, z.date().optional());

const query = z.object({
  from: dateParam(false),
  to: dateParam(true),
  months: z.preprocess((v) => (v === '' || v === undefined ? undefined : Number(v)), z.number().int().min(1).max(36).default(12)),
});
const parseQ = (req: Request) => parse(query, req.query);

export const getOverview = async (req: Request, res: Response) => { const q = parseQ(req); return ok(res, await a.overview(q, q.months)); };
export const getSummary = async (req: Request, res: Response) => ok(res, await a.summary(parseQ(req)));
export const getSeverity = async (req: Request, res: Response) => ok(res, await a.severityDistribution(parseQ(req)));
export const getCategory = async (req: Request, res: Response) => ok(res, await a.categoryDistribution(parseQ(req)));
export const getBuilding = async (req: Request, res: Response) => ok(res, await a.buildingDistribution(parseQ(req)));
export const getStatus = async (req: Request, res: Response) => ok(res, await a.statusDistribution(parseQ(req)));
export const getMonthly = async (req: Request, res: Response) => ok(res, await a.monthly(parseQ(req).months));
export const getResolution = async (req: Request, res: Response) => ok(res, await a.resolution(parseQ(req)));
