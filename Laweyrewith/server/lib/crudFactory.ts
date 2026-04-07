import { Router, Request, Response } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete } from "./neonDb.js";

interface CrudFactoryOptions {
  table: string;
  ownerColumn?: string;
  orderBy?: string;
  selectColumns?: string;
  filterColumns?: string[];
}

export function createCrudRouter(opts: CrudFactoryOptions): Router {
  const router = Router();
  const {
    table,
    ownerColumn = "user_id",
    orderBy = "created_at DESC",
    selectColumns = "*",
    filterColumns = [],
  } = opts;

  const routeName = table.replace(/_/g, "-");

  router.get(`/${routeName}`, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const conditions = [`${ownerColumn} = $1`];
      const params: any[] = [userId];
      let idx = 2;
      for (const col of filterColumns) {
        const val = req.query[col];
        if (val !== undefined) {
          conditions.push(`${col} = $${idx}`);
          params.push(val);
          idx++;
        }
      }
      const rows = await dbSelect(
        `SELECT ${selectColumns} FROM ${table} WHERE ${conditions.join(" AND ")} ORDER BY ${orderBy}`,
        params
      );
      res.json({ data: rows });
    } catch (err: any) {
      console.error(`[crud/${routeName} GET]`, err.message);
      res.status(500).json({ error: "Internal error" });
    }
  });

  router.get(`/${routeName}/:id`, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const row = await dbSelectOne(
        `SELECT ${selectColumns} FROM ${table} WHERE id = $1 AND ${ownerColumn} = $2`,
        [req.params.id, userId]
      );
      if (!row) return res.status(404).json({ error: "Not found" });
      res.json({ data: row });
    } catch (err: any) {
      res.status(500).json({ error: "Internal error" });
    }
  });

  router.post(`/${routeName}`, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const data = { ...req.body, [ownerColumn]: userId };
      delete data.id;
      const row = await dbInsert(table, data);
      res.json({ data: row });
    } catch (err: any) {
      console.error(`[crud/${routeName} POST]`, err.message);
      res.status(500).json({ error: "Internal error" });
    }
  });

  router.put(`/${routeName}/:id`, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const data = { ...req.body };
      delete data.id;
      delete data[ownerColumn];
      const rows = await dbUpdate(table, { id: req.params.id, [ownerColumn]: userId }, data);
      if (rows.length === 0) return res.status(404).json({ error: "Not found" });
      res.json({ data: rows[0] });
    } catch (err: any) {
      res.status(500).json({ error: "Internal error" });
    }
  });

  router.delete(`/${routeName}/:id`, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const count = await dbDelete(table, { id: req.params.id, [ownerColumn]: userId });
      if (count === 0) return res.status(404).json({ error: "Not found" });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: "Internal error" });
    }
  });

  return router;
}
